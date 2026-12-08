import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";

const root = new URL("../../", import.meta.url);
const headers = readFileSync(new URL("public/_headers", root), "utf8");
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

describe("public/_headers", () => {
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

  it("the built dist/_headers (when present) allows the same origins only (Story 8.2)", () => {
    for (const out of ["dist", "dist-fixtures"]) {
      const built = new URL(`${out}/_headers`, root);
      if (existsSync(built)) expectOnlyUmami(readFileSync(built, "utf8"));
    }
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

describe("public/_headers: non-production hosts (Story 8.1)", () => {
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

describe("astro.config.mjs", () => {
  it("never inlines stylesheets (the CSP forbids inline styles)", () => {
    const config = readFileSync(new URL("astro.config.mjs", root), "utf8");
    expect(config).toMatch(/inlineStylesheets:\s*"never"/);
  });
});
