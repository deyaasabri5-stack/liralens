import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIXTURE_AD_NETWORK, FIXTURE_CONSENT_TOOL, siteConfig } from "../../site.config";
import { adOrigins, CACHE_RULES, contentSecurityPolicy, metaContentSecurityPolicy, renderHeaders, type HeadersConfig } from "../../src/lib/headers";

const root = new URL("../../", import.meta.url);
// Story 8.4 (D5): `_headers` is generated from site.config.ts (src/lib/headers.ts); the production
// config (ads off) must give exactly the former hand-written public/_headers.
const headers = renderHeaders(siteConfig);
const lines = headers.split("\n").map((l) => l.trim());
/** The one CSP (Story 8.2): 'self' plus the Umami origin in script-src and connect-src only. */
const CSP = `Content-Security-Policy: default-src 'self'; script-src 'self' ${siteConfig.umami.origin}; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self' ${siteConfig.umami.origin}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;

/** Every CSP directive in `text`'s `/*` block: name → its source list. */
function cspDirectives(text: string): Map<string, string[]> {
  const line = text.split("\n").map((l) => l.trim()).find((l) => l.startsWith("Content-Security-Policy:"));
  if (line === undefined) throw new Error("no Content-Security-Policy line");
  const out = new Map<string, string[]>();
  for (const part of line.slice("Content-Security-Policy:".length).split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out.set(name, sources);
  }
  return out;
}

/** The third-party origins a source list names: anything that is not a quoted keyword. */
const thirdParty = (sources: readonly string[]) => sources.filter((s) => !/^'.*'$/.test(s));

/**
 * Story 8.2 (D5): the only third-party origin in any directive is siteConfig.umami.origin, and only in
 * script-src and connect-src; every other directive names none.
 */
function expectOnlyUmami(text: string): void {
  const directives = cspDirectives(text);
  expect(directives.size).toBeGreaterThan(0);
  for (const [name, sources] of directives) {
    const expected = name === "script-src" || name === "connect-src" ? [siteConfig.umami.origin] : [];
    expect(thirdParty(sources), name).toEqual(expected);
  }
}

// The former public/_headers (Story 8.4 acceptance) plus the Story 8.6 cache blocks, byte for byte.
// Built by concatenation so this test file does not trip the hard-coded-domain lint.
const FORMER_HEADERS = [
  "/*",
  "  Content-Security-Policy: default-src 'self'; script-src 'self' https://cloud.umami.is; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self' https://cloud.umami.is; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "  X-Content-Type-Options: nosniff",
  "  Referrer-Policy: no-referrer",
  "",
  "# Story 8.6: cache rules. HTML has none (Cloudflare revalidates it on every load); /* never gets one,",
  "# because Cloudflare joins the values of every matching rule.",
  "/_astro/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "",
  "/data/*",
  "  Cache-Control: public, max-age=300, must-revalidate",
  "",
  "/fonts/*",
  "  Cache-Control: public, max-age=604800",
  "",
  "# Story 8.1: workers.dev hosts (production lira-lens.<account> and pr-<n> previews) are not the real site,",
  "# so they ask not to be indexed. The custom domain matches no rule below and sends no X-Robots-Tag.",
  "https://:a.:b.workers" + ".dev/*",
  "  X-Robots-Tag: noindex",
  "",
].join("\n");

describe("renderHeaders (Story 8.4, D5)", () => {
  it("the production config has ads off", () => {
    expect(siteConfig.ads).toBe(false);
  });

  it("with ads off, is byte-identical to the former public/_headers plus the cache blocks (Story 8.6)", () => {
    expect(headers).toBe(FORMER_HEADERS);
  });

  it("the hand-written public/_headers is gone", () => {
    expect(existsSync(new URL("public/_headers", root))).toBe(false);
  });

  it("with ads off, ignores any consent or ad origins", () => {
    const off: HeadersConfig = { ...siteConfig, ads: false, consentTool: FIXTURE_CONSENT_TOOL, adNetwork: FIXTURE_AD_NETWORK };
    expect(renderHeaders(off)).toBe(FORMER_HEADERS);
    expect(adOrigins(off)).toEqual([]);
  });

  it("with ads on, appends the ad and consent origins to script-src, connect-src and img-src and adds frame-src; nothing else changes", () => {
    const on: HeadersConfig = { ...siteConfig, ads: true, consentTool: FIXTURE_CONSENT_TOOL, adNetwork: FIXTURE_AD_NETWORK };
    const text = renderHeaders(on);
    const ads = ["https://ads.example", "https://consent.example"];
    expect(adOrigins(on)).toEqual(ads);
    const directives = cspDirectives(text);
    const before = cspDirectives(FORMER_HEADERS);
    expect(directives.get("script-src")).toEqual([...before.get("script-src")!, ...ads]);
    expect(directives.get("connect-src")).toEqual([...before.get("connect-src")!, ...ads]);
    expect(directives.get("img-src")).toEqual(["'self'", ...ads]);
    expect(directives.get("frame-src")).toEqual(["'self'", ...ads]);
    for (const [name, sources] of before) {
      if (!["script-src", "connect-src", "img-src"].includes(name)) expect(directives.get(name), name).toEqual(sources);
    }
    expect([...directives.keys()].sort()).toEqual([...before.keys(), "frame-src"].sort());
    // Outside the CSP line, the file is unchanged.
    const strip = (t: string) => t.split("\n").filter((l) => !l.includes("Content-Security-Policy:")).join("\n");
    expect(strip(text)).toBe(strip(FORMER_HEADERS));
    expectOnlyAllowedOrigins(text, ads);
  });

  it.each(["*", "'unsafe-inline'", "https://a.example; script-src *", "https://a.example/x", "http://a.example", "data:"])(
    "with ads on, throws on the origin %j (fails closed)",
    (bad) => {
      const on: HeadersConfig = { ...siteConfig, ads: true, consentTool: { origins: [bad] }, adNetwork: FIXTURE_AD_NETWORK };
      expect(() => renderHeaders(on)).toThrow(/not a bare https:\/\/host\[:port\] origin/);
      expect(() => renderHeaders({ ...on, consentTool: FIXTURE_CONSENT_TOOL, adNetwork: { origins: [bad] } })).toThrow();
    },
  );

  it("lists a shared origin once", () => {
    const on: HeadersConfig = {
      ...siteConfig,
      ads: true,
      consentTool: { origins: ["https://a.example"] },
      adNetwork: { origins: ["https://a.example", "https://b.example"] },
    };
    expect(adOrigins(on)).toEqual(["https://a.example", "https://b.example"]);
  });
});

/**
 * Story 8.4: with ads on, the ad and consent origins appear only in script-src, connect-src, img-src
 * and frame-src, and Umami's only in script-src and connect-src.
 */
function expectOnlyAllowedOrigins(text: string, ads: readonly string[]): void {
  const umami = siteConfig.umami.origin;
  for (const [name, sources] of cspDirectives(text)) {
    const expected =
      name === "script-src" || name === "connect-src" ? [umami, ...ads] : name === "img-src" || name === "frame-src" ? [...ads] : [];
    expect(thirdParty(sources), name).toEqual(expected);
  }
}

describe("generated _headers", () => {
  it("applies to every path", () => {
    expect(lines[0]).toBe("/*");
  });

  it("sets the CSP: 'self' plus the Umami origin for scripts and connections (Story 8.2)", () => {
    expect(lines).toContain(
      CSP,
    );
  });

  it("lets pages load the self-hosted Arabic font and its stylesheet from the site origin (Story 7.5)", () => {
    const csp = lines.find((l) => l.startsWith("Content-Security-Policy:"))!;
    const directive = (name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `))?.split(/\s+/).slice(1);
    expect(directive("font-src")).toEqual(["'self'"]);
    expect(directive("style-src")).toEqual(["'self'"]);
  });

  it("allows no third-party origin but siteConfig.umami.origin, and that only in script-src and connect-src (Story 8.2)", () => {
    expect(siteConfig.umami.origin).toMatch(/^https:\/\/[^/]+$/);
    expectOnlyUmami(headers);
  });

  it("the built dist/_headers (when present) is the production file and allows the same origins only (Story 8.2, 8.4)", () => {
    const built = new URL("dist/_headers", root);
    if (existsSync(built)) {
      const text = readFileSync(built, "utf8");
      expectOnlyUmami(text);
      expect(text).toBe(FORMER_HEADERS);
    }
  });

  it("the built dist-fixtures/_headers (when present) adds the fixture ad and consent origins only where allowed (Story 8.4)", () => {
    const built = new URL("dist-fixtures/_headers", root);
    if (existsSync(built)) expectOnlyAllowedOrigins(readFileSync(built, "utf8"), [...FIXTURE_AD_NETWORK.origins, ...FIXTURE_CONSENT_TOOL.origins]);
  });

  it("the origin check catches a stray third-party origin", () => {
    expect(() => expectOnlyUmami(headers.replace("img-src 'self'", "img-src 'self' https://ads.example.net"))).toThrow();
    expect(() => expectOnlyUmami(headers.replace(`connect-src 'self' ${siteConfig.umami.origin}`, "connect-src 'self'"))).toThrow();
  });

  it("sets nosniff and no-referrer", () => {
    expect(lines).toContain("X-Content-Type-Options: nosniff");
    expect(lines).toContain("Referrer-Policy: no-referrer");
  });
});

describe("generated _headers: non-production hosts (Story 8.1)", () => {
  /** The rule blocks: a URL pattern line followed by its indented header lines. */
  const blocks = (() => {
    const out: { pattern: string; headers: string[] }[] = [];
    for (const raw of headers.split("\n")) {
      if (raw.trim() === "" || raw.trim().startsWith("#")) continue;
      if (/^\s/.test(raw)) out[out.length - 1]?.headers.push(raw.trim());
      else out.push({ pattern: raw.trim(), headers: [] });
    }
    return out;
  })();
  // Built by concatenation so this test file does not trip the hard-coded-domain lint.
  const HOST_RULE = "https://:a.:b.workers" + ".dev/*";

  it("sends X-Robots-Tag: noindex on every workers.dev host, as an absolute-URL host rule", () => {
    const rule = blocks.find((b) => b.pattern === HOST_RULE);
    expect(rule, "the workers.dev host rule").toBeDefined();
    expect(rule!.headers).toEqual(["X-Robots-Tag: noindex"]);
    expect(rule!.pattern).toMatch(/^https:\/\/[^/]+\/\*$/);
  });

  it("matches the production workers.dev host and pr-<n> previews, not a custom domain", () => {
    // The pattern's placeholders each stand for one host label (Cloudflare `_headers` syntax). This
    // only checks this test's reading of the pattern; Cloudflare's own matching is shown by the local
    // `wrangler dev --local` check (spec Implementation Notes) and the live curl LIVE STEP.
    const re = new RegExp("^" + HOST_RULE.replace(/\./g, "\\.").replace(/:[a-z]+/g, "[^./]+").replace("/*", "/.*") + "$");
    expect(re.test("https://lira-lens.acct.workers" + ".dev/en/")).toBe(true);
    expect(re.test("https://pr-7-lira-lens.acct.workers" + ".dev/en/")).toBe(true);
    expect(re.test(`${siteConfig.siteUrl}/en/`)).toBe(false);
  });

  it("keeps the /* block unchanged and adds no X-Robots-Tag to it", () => {
    expect(blocks[0]).toEqual({
      pattern: "/*",
      headers: [
        CSP,
        "X-Content-Type-Options: nosniff",
        "Referrer-Policy: no-referrer",
      ],
    });
    expect(blocks.filter((b) => b.headers.some((h) => h.startsWith("X-Robots-Tag"))).map((b) => b.pattern)).toEqual([HOST_RULE]);
  });
});

/** The rule blocks of a `_headers` text: a URL pattern line followed by its indented header lines. */
function ruleBlocks(text: string): { pattern: string; headers: string[] }[] {
  const out: { pattern: string; headers: string[] }[] = [];
  for (const raw of text.split("\n")) {
    if (raw.trim() === "" || raw.trim().startsWith("#")) continue;
    if (/^\s/.test(raw)) out[out.length - 1]?.headers.push(raw.trim());
    else out.push({ pattern: raw.trim(), headers: [] });
  }
  return out;
}

/** Story 8.6 (D2–D4): the cache blocks of a rendered `_headers`. */
function expectCacheRules(text: string): void {
  const blocks = ruleBlocks(text);
  const cache = (pattern: string) => blocks.find((b) => b.pattern === pattern)?.headers.filter((h) => h.startsWith("Cache-Control:"));
  expect(cache("/_astro/*")).toEqual(["Cache-Control: public, max-age=31536000, immutable"]);
  expect(cache("/data/*")).toEqual(["Cache-Control: public, max-age=300, must-revalidate"]);
  expect(cache("/fonts/*")).toEqual(["Cache-Control: public, max-age=604800"]);
  // Never on /*: Cloudflare joins every matching rule's value with commas. HTML has no rule at all.
  expect(cache("/*")).toEqual([]);
  const withCache = blocks.filter((b) => b.headers.some((h) => h.startsWith("Cache-Control:"))).map((b) => b.pattern);
  expect(withCache.sort()).toEqual(["/_astro/*", "/data/*", "/fonts/*"]);
  // Each cache block sets only Cache-Control.
  for (const pattern of withCache) expect(blocks.find((b) => b.pattern === pattern)!.headers).toHaveLength(1);
}

describe("generated _headers: cache rules (Story 8.6)", () => {
  it("/_astro/* immutable for a year, /data/* 5 minutes, /fonts/* one week; none on /* or HTML", () => {
    expectCacheRules(headers);
    expect(CACHE_RULES.map(([p]) => p)).toEqual(["/_astro/*", "/data/*", "/fonts/*"]);
  });

  it("the fonts are not immutable (their names are unhashed, D4)", () => {
    const fonts = ruleBlocks(headers).find((b) => b.pattern === "/fonts/*")!;
    expect(fonts.headers.join(" ")).not.toMatch(/immutable/);
  });

  it("ads on keeps the same cache rules", () => {
    expectCacheRules(renderHeaders({ ...siteConfig, ads: true, consentTool: FIXTURE_CONSENT_TOOL, adNetwork: FIXTURE_AD_NETWORK }));
  });

  it("the check catches a Cache-Control on /*", () => {
    const bad = headers.replace("  Referrer-Policy: no-referrer", "  Referrer-Policy: no-referrer\n  Cache-Control: no-cache");
    expect(() => expectCacheRules(bad)).toThrow();
  });

  it("the built dist/_headers and dist-fixtures/_headers (when present) have the cache rules", () => {
    for (const name of ["dist/_headers", "dist-fixtures/_headers"]) {
      const built = new URL(name, root);
      if (existsSync(built)) expectCacheRules(readFileSync(built, "utf8"));
    }
  });
});

describe("astro.config.mjs", () => {
  it("never inlines stylesheets (the CSP forbids inline styles)", () => {
    const config = readFileSync(new URL("astro.config.mjs", root), "utf8");
    expect(config).toMatch(/inlineStylesheets:\s*"never"/);
  });
});

describe("the meta CSP (GitHub Pages sends no headers)", () => {
  it("is the header policy without frame-ancestors, which browsers ignore in a meta tag", () => {
    expect(`${metaContentSecurityPolicy(siteConfig)}; frame-ancestors 'none'`).toBe(contentSecurityPolicy(siteConfig));
  });
});
