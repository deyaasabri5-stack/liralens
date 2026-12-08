/**
 * Page titles and the SEO head (Story 1.12, AD-9). Pure: no `astro:` import, no I/O. The only
 * consumer in the page tree is src/components/SeoHead.astro; astro.config.mjs uses
 * `isSitemapPage` to filter the sitemap. Paths come from src/lib/routes.ts and are made absolute
 * with `siteConfig.siteUrl`.
 */
import { siteConfig, type Locale } from "../../site.config";
import { isEnabledLocale } from "../i18n/locales";
import { t } from "../i18n/t";
import { alternatePath, pathLocale } from "./routes";

/** The separator between title parts: "Page · Pair · Lira Lens". */
export const TITLE_SEPARATOR = " · ";

/** Open Graph locale per enabled language. Enabling a language requires adding it here. */
export const OG_LOCALES: Readonly<Record<Locale, string>> = { tr: "tr_TR", en: "en_GB", ar: "ar_AR", ru: "ru_RU" };

/**
 * "Page · Pair · Lira Lens"; empty or missing parts are dropped, so a `null` page gives
 * "Lira Lens".
 */
export function pageTitle(lang: Locale, page: string | null, pair?: string): string {
  return [page, pair, t(lang, "Site.name")]
    .map((part) => (part ?? "").trim())
    .filter((part) => part !== "")
    .join(TITLE_SEPARATOR);
}

/** `path` (root-relative) on the public origin `siteConfig.siteUrl`. */
export function absoluteUrl(path: string, origin: string = siteConfig.siteUrl): string {
  if (!path.startsWith("/")) throw new Error(`absoluteUrl: ${JSON.stringify(path)} is not a root-relative path`);
  return origin.replace(/\/+$/, "") + path;
}

export interface SeoInput {
  /** The page's own root-relative path (`Astro.url.pathname`). */
  path: string;
  /** The page's language (its address and UI). */
  lang: Locale;
  /** Languages the page is published in natively; only enabled ones produce hreflang tags. */
  natives: readonly string[];
  /** The language the main content is shown in, when it falls back to another language. */
  shownLang?: Locale | undefined;
  /** Kept out of search: no canonical, no hreflang, no `og:url`. */
  noindex?: boolean | undefined;
}

export interface SeoAlternate {
  hreflang: string;
  href: string;
}

export interface SeoHeadData {
  canonical: string | null;
  alternates: SeoAlternate[];
  ogUrl: string | null;
  ogLocale: string;
  ogLocaleAlternates: string[];
}

/**
 * The canonical URL, hreflang alternates and Open Graph address/locales for a page.
 * - Normal page: canonical is itself; one hreflang per enabled native language plus `x-default` → `/`.
 * - Fallback page (`shownLang !== lang`): canonical is the shown language's address, no hreflang.
 * - Throws for an indexable non-fallback page whose `lang` is not in `natives`.
 * - noindex page: no canonical, no hreflang, no `og:url`.
 */
export function seoHead({ path, lang, natives, shownLang, noindex = false }: SeoInput): SeoHeadData {
  const shown = shownLang ?? lang;
  const ogLocale = OG_LOCALES[shown];
  if (noindex) return { canonical: null, alternates: [], ogUrl: null, ogLocale, ogLocaleAlternates: [] };

  if (shown !== lang) {
    const canonical = absoluteUrl(alternatePath(path, shown));
    return { canonical, alternates: [], ogUrl: canonical, ogLocale, ogLocaleAlternates: [] };
  }

  const canonical = absoluteUrl(path);
  const langs = natives.filter((code, i): code is Locale => isEnabledLocale(code) && natives.indexOf(code) === i);
  if (!langs.includes(lang)) {
    throw new Error(
      `seoHead: ${path} is indexable in ${JSON.stringify(lang)} but natives [${natives.join(", ")}] leave it out; ` +
        `pass shownLang for a fallback page or add ${JSON.stringify(lang)} to natives`,
    );
  }
  const alternates: SeoAlternate[] = [
    ...langs.map((code) => ({ hreflang: code, href: absoluteUrl(alternatePath(path, code)) })),
    { hreflang: "x-default", href: absoluteUrl("/") },
  ];
  const ogLocaleAlternates = langs.filter((code) => code !== shown).map((code) => OG_LOCALES[code]);
  return { canonical, alternates, ogUrl: canonical, ogLocale, ogLocaleAlternates };
}

/** The `href` of `<link rel="canonical">` in `html`, or `null`. */
export function canonicalOf(html: string): string | null {
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (/\brel\s*=\s*["']?canonical["'\s>/]/i.test(tag)) return /\bhref\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? null;
  }
  return null;
}

/** True when `html` carries `<meta name="robots">` with `noindex`. */
export function isNoindex(html: string): boolean {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (/\bname\s*=\s*["']?robots["'\s>/]/i.test(tag) && /\bcontent\s*=\s*["'][^"']*noindex/i.test(tag)) return true;
  }
  return false;
}

/**
 * Whether the built page at absolute `url` (with its built `html`, or `null` when there is no file)
 * belongs in the sitemap: a Content Page under `/{enabled}/`, not a not-found page, not noindex,
 * and its own canonical. Excludes `/`, the not-found pages (`/404.html`, `/{lang}/404.html` and
 * `/{lang}/404/`; deeper `…/404/` paths are ordinary pages), and fallback pages.
 */
export function isSitemapPage(url: string, html: string | null): boolean {
  const { pathname } = new URL(url);
  if (pathLocale(pathname) === null) return false;
  if (pathname === "/404.html" || /^\/[^/]+\/404(?:\.html|\/)$/.test(pathname)) return false;
  if (html === null || isNoindex(html)) return false;
  return canonicalOf(html) === url;
}
