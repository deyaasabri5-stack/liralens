import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  canonicalOf,
  h1Errors,
  isNoindex,
  pagePathFor,
  robotsErrors,
  seoHeadErrors,
  seoHeadOf,
  sitemapErrors,
  sitemapLocs,
  titleErrors,
} from "../../scripts/check-dist.mjs";
import { siteConfig } from "../../site.config";

// Story 8.5: the build check `seo`. scripts/check-dist.mjs runs the same checks inside `npm run build`
// and the fixture build (playwright.config.ts); this file runs them on whatever dist/ and
// dist-fixtures/ were last built, and adds the AR/RU address rules (Story 7.4). Each build is
// checked only when present, so `npm test` before any build still passes; run it again after
// `npm run build` (and the e2e fixture build) for a fresh result. CI runs this file again after
// `npm run test:e2e` with LL_REQUIRE_BUILDS=1 (.github/workflows/ci.yml, deploy.yml): then a missing
// build fails instead of skipping. (Not plain `CI`: CI's first `npm test` runs before any build.)

const root = fileURLToPath(new URL("../..", import.meta.url));
const REQUIRE_BUILDS = process.env.LL_REQUIRE_BUILDS === "1";

/** The build in `name`, or `null` when it is not there (an error when LL_REQUIRE_BUILDS=1). */
function maybeBuild(name: string): Built | null {
  const dir = join(root, name);
  if (existsSync(join(dir, "index.html"))) return readBuild(dir);
  if (REQUIRE_BUILDS) throw new Error(`${name}/ is not built; LL_REQUIRE_BUILDS=1 needs it (run npm run build and npm run test:e2e first)`);
  return null;
}

interface Built {
  pages: { file: string; html: string }[];
  locs: string[];
  robots: string | null;
}

function readBuild(dir: string): Built {
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => f.split("\\").join("/"));
  const pages = files
    .filter((f) => f.endsWith(".html"))
    .sort()
    .map((file) => ({ file, html: readFileSync(join(dir, file), "utf8") }));
  const locs = files
    .filter((f) => /^sitemap-(?!index)[^/]*\.xml$/.test(f))
    .flatMap((f) => sitemapLocs(readFileSync(join(dir, f), "utf8")));
  const robots = existsSync(join(dir, "robots.txt")) ? readFileSync(join(dir, "robots.txt"), "utf8") : null;
  return { pages, locs, robots };
}

/** Every SEO error of a build, as "file: error" lines (empty when it passes). */
function seoErrors({ pages, locs, robots }: Built, origin: string, enabled: readonly string[]): string[] {
  const out: string[] = [];
  const push = (file: string, list: readonly string[]) => out.push(...list.map((e) => `${file}: ${e}`));
  for (const { file, html } of pages) push(file, h1Errors(html));
  for (const [file, list] of titleErrors(pages, origin)) push(file, list);
  for (const [file, list] of seoHeadErrors(pages, origin, enabled)) push(file, list);
  for (const [file, list] of sitemapErrors(pages, locs, origin, enabled, "sitemap")) push(file, list);
  push("robots.txt", robots === null ? ["missing"] : robotsErrors(robots, origin));
  return out;
}

const SITE = siteConfig.siteUrl.replace(/\/+$/, "");
const urlOf = (file: string) => `${SITE}${pagePathFor(file)}`;
const allHreflangs = (pages: Built["pages"]) => pages.flatMap((p) => seoHeadOf(p.html).alternates);
const isSelfCanonical = (p: { file: string; html: string }) => !isNoindex(p.html) && canonicalOf(p.html) === urlOf(p.file);

/** The Learn index rule (Story 6.2): noindex and out of the sitemap exactly when no Article page is built. */
function expectLearnIndexRule({ pages, locs }: Built, enabled: readonly string[]) {
  for (const lang of enabled) {
    const index = pages.find((p) => p.file === `${lang}/learn/index.html`);
    if (!index) continue;
    const hasArticles = pages.some((p) => new RegExp(`^${lang}/learn/[^/]+/index\\.html$`).test(p.file));
    expect(isNoindex(index.html), `${lang}/learn/ noindex`).toBe(!hasArticles);
    expect(locs.includes(urlOf(index.file)), `${lang}/learn/ in the sitemap`).toBe(hasArticles);
  }
}

describe("build check `seo`: dist/ (the real build, Story 8.5)", () => {
  const built = maybeBuild("dist");

  it.runIf(built !== null)("has no SEO, robots, h1, title or sitemap error", () => {
    expect(seoErrors(built!, siteConfig.siteUrl, siteConfig.locales.enabled)).toEqual([]);
  });

  it.runIf(built !== null)("uses only enabled locales in hreflang and the sitemap; none for AR/RU while they are off (Story 7.4)", () => {
    const enabled: readonly string[] = siteConfig.locales.enabled;
    const codes = new Set(allHreflangs(built!.pages).map(([code]) => code));
    expect([...codes].filter((code) => code !== "x-default" && !enabled.includes(code))).toEqual([]);
    expect(built!.locs.filter((loc) => !enabled.includes(new URL(loc).pathname.split("/")[1] ?? ""))).toEqual([]);
    for (const lang of ["ar", "ru"].filter((code) => !enabled.includes(code))) {
      expect(codes.has(lang), `hreflang "${lang}"`).toBe(false);
      expect(built!.locs.filter((loc) => new URL(loc).pathname.startsWith(`/${lang}/`))).toEqual([]);
    }
  });

  it.runIf(built !== null)("keeps the Learn index's noindex rule (Story 6.2)", () => {
    expectLearnIndexRule(built!, siteConfig.locales.enabled);
  });
});

describe("build check `seo`: dist-fixtures/ (the e2e fixture build, AR and RU on, Story 8.5)", () => {
  const built = maybeBuild("dist-fixtures");
  const ENABLED = ["tr", "en", "ar", "ru"] as const;

  it.runIf(built !== null)("has no SEO, robots, h1, title or sitemap error", () => {
    expect(seoErrors(built!, siteConfig.siteUrl, ENABLED)).toEqual([]);
  });

  for (const lang of ["ar", "ru"] as const) {
    it.runIf(built !== null)(`lists natively published /${lang}/ pages in hreflang and the sitemap, and leaves its fallback pages out`, () => {
      const { pages, locs } = built!;
      const hreflangHrefs = new Set(allHreflangs(pages).map(([, href]) => href));
      const ofLang = pages.filter((p) => p.file.startsWith(`${lang}/`) && !isNoindex(p.html));
      const native = ofLang.filter(isSelfCanonical).map((p) => urlOf(p.file));
      const fallback = ofLang.filter((p) => !isSelfCanonical(p)).map((p) => urlOf(p.file));
      expect(allHreflangs(pages).some(([code]) => code === lang)).toBe(true);
      expect(native.filter((url) => hreflangHrefs.has(url) && locs.includes(url)).length).toBeGreaterThan(0);
      expect(fallback.length, `a fallback /${lang}/ page`).toBeGreaterThan(0);
      expect(fallback.filter((url) => hreflangHrefs.has(url))).toEqual([]);
      expect(fallback.filter((url) => locs.includes(url))).toEqual([]);
    });
  }

  it.runIf(built !== null)("keeps the Learn index's noindex rule (Story 6.2)", () => {
    expectLearnIndexRule(built!, ENABLED);
  });
});
