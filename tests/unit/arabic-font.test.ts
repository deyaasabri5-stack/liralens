import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";
import {
  ARABIC_FONT_CSS_PATH,
  ARABIC_FONT_FILES,
  ARABIC_FONT_SOURCE_DIR,
  ARABIC_UNICODE_RANGE,
  arabicFontCss,
} from "../../src/lib/arabic-font";
import { arabicFontRoutes, getStaticPaths, GET } from "../../src/pages/fonts/[file]";

// Story 7.5 (D1, D2): the vendored Noto Sans Arabic subset and the endpoints that serve it only when
// Arabic is enabled.
const root = new URL("../../", import.meta.url);

describe("vendored Noto Sans Arabic (D1)", () => {
  it("has the two woff2 weights, the OFL text and a source note", () => {
    for (const { file } of ARABIC_FONT_FILES) {
      const bytes = readFileSync(new URL(`${ARABIC_FONT_SOURCE_DIR}/${file}`, root));
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("wOF2");
    }
    expect(ARABIC_FONT_FILES.map((f) => f.weight)).toEqual([400, 700]);
    expect(readFileSync(new URL(`${ARABIC_FONT_SOURCE_DIR}/OFL.txt`, root), "utf8")).toContain("SIL Open Font License, Version 1.1");
    const readme = readFileSync(new URL(`${ARABIC_FONT_SOURCE_DIR}/README.md`, root), "utf8");
    expect(readme).toContain("@fontsource/noto-sans-arabic@5.3.1");
  });

  it("the two files stay small (~99 KB together)", () => {
    const total = ARABIC_FONT_FILES.reduce(
      (n, { file }) => n + readFileSync(new URL(`${ARABIC_FONT_SOURCE_DIR}/${file}`, root)).length,
      0,
    );
    expect(total).toBeLessThan(110 * 1024);
  });
});

describe("the @font-face stylesheet (D2)", () => {
  const css = arabicFontCss();

  it("declares one swap face per weight with the Arabic unicode-range and same-origin relative URLs", () => {
    const faces = css.match(/@font-face\{[^}]*\}/g) ?? [];
    expect(faces).toHaveLength(2);
    for (const [i, { file, weight }] of ARABIC_FONT_FILES.entries()) {
      expect(faces[i]).toContain('font-family:"Noto Sans Arabic"');
      expect(faces[i]).toContain(`font-weight:${weight}`);
      expect(faces[i]).toContain("font-display:swap");
      expect(faces[i]).toContain(`src:url(./${file}) format("woff2")`);
      expect(faces[i]).toContain(`unicode-range:${ARABIC_UNICODE_RANGE}`);
    }
    // Arabic letters and punctuation are in range; Western digits and Latin letters are not.
    expect(ARABIC_UNICODE_RANGE.startsWith("U+0600-06FF,")).toBe(true);
    expect(ARABIC_UNICODE_RANGE).not.toMatch(/U\+00[0-7]/);
  });

  it("is served at /fonts/, next to the font files", () => {
    expect(ARABIC_FONT_CSS_PATH).toBe("/fonts/noto-sans-arabic.css");
  });
});

describe("src/pages/fonts/[file].ts (D2)", () => {
  it("returns no routes unless Arabic is enabled", () => {
    expect(arabicFontRoutes(["tr", "en"])).toEqual([]);
    expect(arabicFontRoutes(["tr", "en", "ru"])).toEqual([]);
    expect(arabicFontRoutes(["tr", "en", "ar"]).map((r) => r.params.file)).toEqual([
      "noto-sans-arabic.css",
      "noto-sans-arabic-arabic-400-normal.woff2",
      "noto-sans-arabic-arabic-700-normal.woff2",
      "OFL.txt",
    ]);
  });

  it("getStaticPaths follows the effective enabled list (TR/EN in the real config: nothing)", async () => {
    const paths = await (getStaticPaths as () => unknown)();
    expect(paths).toEqual(arabicFontRoutes(siteConfig.locales.enabled));
    if (!siteConfig.locales.enabled.includes("ar")) expect(paths).toEqual([]);
  });

  it("serves the stylesheet and the vendored bytes", async () => {
    const [cssRoute, fontRoute] = arabicFontRoutes(["ar"]);
    const call = (props: unknown) => (GET as (ctx: unknown) => Response | Promise<Response>)({ props });
    const css = await call(cssRoute!.props);
    expect(css.headers.get("Content-Type")).toBe("text/css; charset=utf-8");
    expect(await css.text()).toBe(arabicFontCss());
    const font = await call(fontRoute!.props);
    expect(font.headers.get("Content-Type")).toBe("font/woff2");
    const file = `${ARABIC_FONT_SOURCE_DIR}/${ARABIC_FONT_FILES[0].file}`;
    expect(existsSync(new URL(file, root))).toBe(true);
    expect(Buffer.from(await font.arrayBuffer()).equals(readFileSync(new URL(file, root)))).toBe(true);
    // The OFL text travels with the fonts.
    const licenseRoute = arabicFontRoutes(["ar"]).at(-1)!;
    expect(licenseRoute.params.file).toBe("OFL.txt");
    const license = await call(licenseRoute.props);
    expect(license.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await license.text()).toBe(readFileSync(new URL(`${ARABIC_FONT_SOURCE_DIR}/OFL.txt`, root), "utf8"));
  });
});
