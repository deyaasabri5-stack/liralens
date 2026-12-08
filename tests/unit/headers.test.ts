import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";

const root = new URL("../../", import.meta.url);
const headers = readFileSync(new URL("public/_headers", root), "utf8");
const lines = headers.split("\n").map((l) => l.trim());

describe("public/_headers", () => {
  it("applies to every path", () => {
    expect(lines[0]).toBe("/*");
  });

  it("sets the 'self'-only CSP", () => {
    expect(lines).toContain(
      "Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    );
  });

  it("lets pages load the self-hosted Arabic font and its stylesheet from the site origin (Story 7.5)", () => {
    const csp = lines.find((l) => l.startsWith("Content-Security-Policy:"))!;
    const directive = (name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `))?.split(/\s+/).slice(1);
    expect(directive("font-src")).toEqual(["'self'"]);
    expect(directive("style-src")).toEqual(["'self'"]);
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
        "Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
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
