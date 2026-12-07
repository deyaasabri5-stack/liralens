import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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

describe("astro.config.mjs", () => {
  it("never inlines stylesheets (the CSP forbids inline styles)", () => {
    const config = readFileSync(new URL("astro.config.mjs", root), "utf8");
    expect(config).toMatch(/inlineStylesheets:\s*"never"/);
  });
});
