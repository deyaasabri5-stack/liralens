/**
 * The self-hosted Arabic font (Story 7.5, D1/D2): Noto Sans Arabic, OFL 1.1, the pre-built
 * Arabic-range subset of @fontsource/noto-sans-arabic@5.3.1 in weights 400 and 700, vendored in
 * src/fonts/noto-sans-arabic/. src/pages/fonts/[file].ts emits the files and a small `@font-face`
 * stylesheet only when Arabic is enabled; Base.astro links the stylesheet only on lang="ar" pages.
 * scripts/check-dist.mjs and scripts/check-budgets.ts read the paths below.
 *
 * No imports: plain Node scripts (check-dist) load this file directly.
 */

/** The site path of the `@font-face` stylesheet. */
export const ARABIC_FONT_CSS_PATH = "/fonts/noto-sans-arabic.css";

/** The vendored font files, served at `/fonts/{file}`. */
export const ARABIC_FONT_FILES = [
  { file: "noto-sans-arabic-arabic-400-normal.woff2", weight: 400 },
  { file: "noto-sans-arabic-arabic-700-normal.woff2", weight: 700 },
] as const;

/** Where the vendored files live, relative to the project root. */
export const ARABIC_FONT_SOURCE_DIR = "src/fonts/noto-sans-arabic";

/** The font's license (SIL OFL 1.1), vendored as OFL.txt and served next to the font files. */
export const ARABIC_FONT_LICENSE_FILE = "OFL.txt";

/** Every dist-relative file the Arabic font adds (stylesheet first, license last). */
export const ARABIC_FONT_DIST_FILES: readonly string[] = [
  ARABIC_FONT_CSS_PATH.slice(1),
  ...ARABIC_FONT_FILES.map((f) => `fonts/${f.file}`),
  `fonts/${ARABIC_FONT_LICENSE_FILE}`,
];

/** The subset's `unicode-range`, copied from the package's 400.css/700.css (identical for both weights). */
export const ARABIC_UNICODE_RANGE =
  "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC,U+102E0-102FB,U+10E60-10E7E,U+10EC2-10EC4,U+10EFC-10EFF,U+1EE00-1EE03,U+1EE05-1EE1F,U+1EE21-1EE22,U+1EE24,U+1EE27,U+1EE29-1EE32,U+1EE34-1EE37,U+1EE39,U+1EE3B,U+1EE42,U+1EE47,U+1EE49,U+1EE4B,U+1EE4D-1EE4F,U+1EE51-1EE52,U+1EE54,U+1EE57,U+1EE59,U+1EE5B,U+1EE5D,U+1EE5F,U+1EE61-1EE62,U+1EE64,U+1EE67-1EE6A,U+1EE6C-1EE72,U+1EE74-1EE77,U+1EE79-1EE7C,U+1EE7E,U+1EE80-1EE89,U+1EE8B-1EE9B,U+1EEA1-1EEA3,U+1EEA5-1EEA9,U+1EEAB-1EEBB,U+1EEF0-1EEF1";

/** The `@font-face` stylesheet. Font URLs are relative to the stylesheet, so they stay on the site origin. */
export function arabicFontCss(): string {
  return ARABIC_FONT_FILES.map(
    ({ file, weight }) =>
      `@font-face{font-family:"Noto Sans Arabic";font-style:normal;font-weight:${weight};font-display:swap;` +
      `src:url(./${file}) format("woff2");unicode-range:${ARABIC_UNICODE_RANGE}}`,
  ).join("\n") + "\n";
}
