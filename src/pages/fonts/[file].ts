// The self-hosted Arabic font (Story 7.5, D2): prerendered static endpoints for the `@font-face`
// stylesheet, the two vendored woff2 files and their OFL license text (src/lib/arabic-font.ts). getStaticPaths returns
// nothing unless Arabic is enabled, so the real TR/EN build ships none of it (scripts/check-dist.mjs
// fails if it does). Served from the site origin: the CSP allows font-src/style-src 'self'.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { APIRoute, GetStaticPaths } from "astro";
import { siteConfig } from "../../../site.config";
import {
  ARABIC_FONT_CSS_PATH,
  ARABIC_FONT_FILES,
  ARABIC_FONT_LICENSE_FILE,
  ARABIC_FONT_SOURCE_DIR,
  arabicFontCss,
} from "../../lib/arabic-font";

export const prerender = true;

type FontRoute = { params: { file: string }; props: { kind: "css" } | { kind: "font" | "license"; file: string } };

/** The routes for the enabled languages: the stylesheet, the font files and the license when `ar` is enabled, else none. */
export function arabicFontRoutes(enabled: readonly string[]): FontRoute[] {
  if (!enabled.includes("ar")) return [];
  return [
    { params: { file: ARABIC_FONT_CSS_PATH.split("/").pop()! }, props: { kind: "css" } },
    ...ARABIC_FONT_FILES.map(({ file }): FontRoute => ({ params: { file }, props: { kind: "font", file } })),
    { params: { file: ARABIC_FONT_LICENSE_FILE }, props: { kind: "license", file: ARABIC_FONT_LICENSE_FILE } },
  ];
}

export const getStaticPaths = (() => arabicFontRoutes(siteConfig.locales.enabled)) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const route = props as FontRoute["props"];
  if (route.kind === "css") {
    return new Response(arabicFontCss(), { headers: { "Content-Type": "text/css; charset=utf-8" } });
  }
  // The build runs from the project root (astro build / astro preview), where the vendored files live.
  const bytes = readFileSync(resolve(process.cwd(), ARABIC_FONT_SOURCE_DIR, route.file));
  const type = route.kind === "license" ? "text/plain; charset=utf-8" : "font/woff2";
  return new Response(bytes, { headers: { "Content-Type": type } });
};
