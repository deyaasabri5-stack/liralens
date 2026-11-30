import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import stylelint from "stylelint";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));
const configFile = join(root, "stylelint.config.mjs");

/** Lints `code` as if it were the file at `path` (relative to the repo), with the repo config. */
async function lint(code: string, path: string) {
  const { results } = await stylelint.lint({ code, codeFilename: join(root, path), configFile });
  const result = results[0]!;
  return result.warnings.map((w) => `${w.rule}: ${w.text}`);
}

const css = (decl: string) => `.x { ${decl}; }\n`;
const astroStyle = (decl: string) => `---\nconst a = 1;\n---\n<p class="x">{a}</p>\n<style>\n  .x { ${decl}; }\n</style>\n`;
const astroAttr = (decl: string) => `---\nconst a = 1;\n---\n<p style="${decl}">{a}</p>\n`;

// [declaration, rule that must reject it]
const REJECTED: [string, string][] = [
  ["color: #fff", "color-no-hex"],
  ["background-color: #00796B", "color-no-hex"],
  ["color: red", "color-named"],
  ["border-color: rgb(0 0 0)", "function-disallowed-list"],
  ["color: rgba(0, 0, 0, 0.5)", "function-disallowed-list"],
  ["color: hsl(0 0% 0%)", "function-disallowed-list"],
  ["color: oklch(0.5 0.1 180)", "function-disallowed-list"],
  ["padding-block: 8px", "declaration-property-unit-disallowed-list"],
  ["margin-inline: 4px", "declaration-property-unit-disallowed-list"],
  ["gap: 4px", "declaration-property-unit-disallowed-list"],
  ["inset-inline-start: 2px", "declaration-property-unit-disallowed-list"],
  ["inline-size: 320px", "declaration-property-unit-disallowed-list"],
  ["min-block-size: 44px", "declaration-property-unit-disallowed-list"],
  ["font-size: 12px", "declaration-property-unit-disallowed-list"],
  ["border-radius: 6px", "declaration-property-unit-disallowed-list"],
  ["margin-left: var(--space-2)", "property-disallowed-list"],
  ["padding-right: var(--space-2)", "property-disallowed-list"],
  ["border-top: 1px solid currentColor", "property-disallowed-list"],
  ["border-left-color: currentColor", "property-disallowed-list"],
  ["scroll-margin-top: var(--space-2)", "property-disallowed-list"],
  ["scroll-padding-bottom: var(--space-2)", "property-disallowed-list"],
  ["top: 0", "property-disallowed-list"],
  ["right: 0", "property-disallowed-list"],
  ["bottom: 0", "property-disallowed-list"],
  ["left: 0", "property-disallowed-list"],
  ["width: 100%", "property-disallowed-list"],
  ["height: 100%", "property-disallowed-list"],
  ["min-width: 0", "property-disallowed-list"],
  ["max-height: none", "property-disallowed-list"],
  ["border-top-left-radius: var(--radius-md)", "property-disallowed-list"],
  ["border-bottom-right-radius: var(--radius-md)", "property-disallowed-list"],
  ["overflow-x: auto", "property-disallowed-list"],
  ["overflow-y: hidden", "property-disallowed-list"],
  ["text-align: left", "declaration-property-value-disallowed-list"],
  ["text-align: right", "declaration-property-value-disallowed-list"],
  ["float: left", "declaration-property-value-disallowed-list"],
  ["clear: right", "declaration-property-value-disallowed-list"],
  ["margin: var(--space-2) var(--space-4)", "declaration-property-value-disallowed-list"],
  ["padding: 0 var(--space-4)", "declaration-property-value-disallowed-list"],
  ["inset: 0 auto", "declaration-property-value-disallowed-list"],
  ["text-transform: uppercase", "declaration-property-value-disallowed-list"],
  ["scroll-margin: 0 var(--space-2)", "declaration-property-value-disallowed-list"],
  ["scroll-padding: var(--space-2) 0", "declaration-property-value-disallowed-list"],
  ["border-width: 1px 0", "declaration-property-value-disallowed-list"],
  ["border-style: solid none", "declaration-property-value-disallowed-list"],
  ["border-color: currentColor transparent", "declaration-property-value-disallowed-list"],
  ["border-radius: var(--radius-md) 0", "declaration-property-value-disallowed-list"],
  ["background-position: left top", "declaration-property-value-disallowed-list"],
  ["transform-origin: right center", "declaration-property-value-disallowed-list"],
  ["object-position: left", "declaration-property-value-disallowed-list"],
  ["text-align-last: right", "declaration-property-value-disallowed-list"],
  ["justify-content: left", "declaration-property-value-disallowed-list"],
  ["justify-items: right", "declaration-property-value-disallowed-list"],
  ["justify-self: left", "declaration-property-value-disallowed-list"],
  ["overscroll-behavior-x: contain", "property-disallowed-list"],
  ["overscroll-behavior-y: none", "property-disallowed-list"],
  ["contain-intrinsic-width: auto", "property-disallowed-list"],
  ["contain-intrinsic-height: auto", "property-disallowed-list"],
  ["background-position-x: 0", "property-disallowed-list"],
  ["background-position-y: 0", "property-disallowed-list"],
  ["font: 16px/1.5 sans-serif", "declaration-property-unit-disallowed-list"],
  ["line-height: 24px", "declaration-property-unit-disallowed-list"],
  ["letter-spacing: 1px", "declaration-property-unit-disallowed-list"],
  ["flex: 1 1 100px", "declaration-property-unit-disallowed-list"],
  ["flex-basis: 100px", "declaration-property-unit-disallowed-list"],
  ["text-indent: 8px", "declaration-property-unit-disallowed-list"],
  ["grid-template-columns: 100px 1fr", "declaration-property-unit-disallowed-list"],
  ["grid-template-rows: 48px auto", "declaration-property-unit-disallowed-list"],
  // Reflow and elevation guards (Story 1.9)
  ["overflow: hidden", "declaration-property-value-disallowed-list"],
  ["overflow: clip", "declaration-property-value-disallowed-list"],
  ["overflow: auto hidden", "declaration-property-value-disallowed-list"],
  ["overflow-inline: hidden", "declaration-property-value-disallowed-list"],
  ["overflow-block: clip", "declaration-property-value-disallowed-list"],
  ["text-overflow: ellipsis", "property-disallowed-list"],
  ["text-overflow: clip", "property-disallowed-list"],
  ["box-shadow: 0 1px 2px var(--color-border)", "declaration-property-value-disallowed-list"],
  ["box-shadow: inset 0 0 0 2px currentColor", "declaration-property-value-disallowed-list"],
  ["box-shadow: var(--shadow-overlay), 0 0 0 2px currentColor", "declaration-property-value-disallowed-list"],
  ["box-shadow: var(--shadow-other)", "declaration-property-value-disallowed-list"],
  ["line-clamp: 2", "property-disallowed-list"],
  ["-webkit-line-clamp: 2", "property-disallowed-list"],
  ["filter: drop-shadow(0 1px 2px currentColor)", "declaration-property-value-disallowed-list"],
  ["filter: blur(2px) drop-shadow(0 0 2px currentColor)", "declaration-property-value-disallowed-list"],
  ["text-shadow: 0 1px 2px currentColor", "declaration-property-value-disallowed-list"],
];

const ALLOWED = [
  "padding-inline: var(--space-4)",
  "color: var(--color-brand)",
  "background-color: transparent",
  "border: 1px solid currentColor",
  "color: inherit",
  "outline: 2px solid var(--color-focus-ring)",
  "outline-offset: 2px",
  "margin: 0",
  "padding: var(--space-4)",
  "margin: calc(var(--space-1) * 2)",
  "inset: 0",
  "margin-inline: var(--space-2) var(--space-4)",
  "inline-size: 100%",
  "min-block-size: var(--target-min)",
  "border-start-start-radius: var(--radius-lg)",
  "text-align: start",
  "float: inline-end",
  "text-transform: none",
  "font-size: var(--type-body-size)",
  "box-shadow: var(--shadow-overlay)",
  "overflow: auto",
  "overflow-inline: auto",
  "overflow-block: visible",
  "text-shadow: none",
  "filter: none",
];

const FORMS: [string, (decl: string) => string, string][] = [
  ["CSS", css, "src/components/Example.css"],
  ["an .astro <style> block", astroStyle, "src/components/Example.astro"],
  ["an .astro style attribute", astroAttr, "src/pages/example.astro"],
];

describe.each(FORMS)("stylelint in %s", (_name, wrap, path) => {
  it.each(REJECTED)("rejects `%s` (%s)", async (decl, rule) => {
    const warnings = await lint(wrap(decl), path);
    expect(warnings.some((w) => w.startsWith(`${rule}:`)), warnings.join("\n")).toBe(true);
  });

  it("allows the token-based sample", async () => {
    const warnings = await lint(wrap(ALLOWED.join("; ")), path);
    expect(warnings).toEqual([]);
  });
});

describe("stylelint scope", () => {
  it("passes the real tokens.css (raw colors and px are allowed there)", async () => {
    const path = "src/styles/tokens.css";
    expect(await lint(readFileSync(join(root, path), "utf8"), path)).toEqual([]);
  });

  it("still rejects physical properties in tokens.css", async () => {
    expect(await lint(":root { margin-left: 0; }\n", "src/styles/tokens.css")).toEqual([
      expect.stringMatching(/^property-disallowed-list:/),
    ]);
  });

  it("rejects raw colors in other stylesheets, including layouts and global.css", async () => {
    expect(await lint(css("color: #fff"), "src/styles/global.css")).not.toEqual([]);
    expect(await lint(astroStyle("color: #fff"), "src/layouts/Base.astro")).not.toEqual([]);
  });

  it("reports a stylelint-disable without a description", async () => {
    const code = "/* stylelint-disable */\n.x { color: #fff; }\n";
    const { results } = await stylelint.lint({ code, codeFilename: join(root, "src/x.css"), configFile });
    expect(results[0]!.errored).toBe(true);
    expect(results[0]!.warnings.map((w) => w.rule)).toContain("--report-descriptionless-disables");
  });

  it("allows box-shadow: none", async () => {
    expect(await lint(css("box-shadow: none"), "src/x.css")).toEqual([]);
  });

  it("rejects the Story 1.9 lint-guard samples with a stylelint error", async () => {
    const code = ".x { overflow: hidden; }\n.y { text-overflow: ellipsis; }\n.z { box-shadow: 0 1px 2px var(--color-border); }\n";
    const { results } = await stylelint.lint({ code, codeFilename: join(root, "src/x.css"), configFile });
    expect(results[0]!.errored).toBe(true);
    expect(results[0]!.warnings).toHaveLength(3);
  });

  it.each([
    ["text-overflow: ellipsis", "never truncated"],
    ["overflow: hidden", "clips content"],
    ["box-shadow: 0 1px 2px var(--color-border)", "design is flat"],
    ["text-align: left", "is physical"],
  ])("explains why `%s` is rejected (%s)", async (decl, text) => {
    const warnings = await lint(css(decl), "src/x.css");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(text);
  });

  it("allows px in media queries", async () => {
    expect(await lint("@media (min-width: 768px) { .x { padding-inline: var(--space-6); } }\n", "src/x.css")).toEqual([]);
  });
});
