import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { siteConfig } from "../../site.config";
import {
  absoluteUrl,
  canonicalOf,
  isNoindex,
  isSitemapPage,
  OG_LOCALES,
  pageTitle,
  seoHead,
} from "../../src/lib/seo";
import { enabledLocales } from "../../src/i18n/locales";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

const URL_ = siteConfig.siteUrl;
const ALL = enabledLocales().map((l) => l.code);

describe("pageTitle()", () => {
  it("joins page, pair and site name with ' · '", () => {
    expect(pageTitle("en", "Rate", "USD/TRY")).toBe("Rate · USD/TRY · Lira Lens");
    expect(pageTitle("en", "Home")).toBe("Home · Lira Lens");
    expect(pageTitle("tr", "Ana sayfa")).toBe("Ana sayfa · Lira Lens");
  });

  it("drops empty parts; a null page gives the site name", () => {
    expect(pageTitle("tr", null)).toBe("Lira Lens");
    expect(pageTitle("en", "", "USD/TRY")).toBe("USD/TRY · Lira Lens");
    expect(pageTitle("en", "Rate", "  ")).toBe("Rate · Lira Lens");
  });
});

describe("absoluteUrl()", () => {
  it("prefixes siteConfig.siteUrl", () => {
    expect(absoluteUrl("/en/")).toBe(`${URL_}/en/`);
    expect(absoluteUrl("/", "https://x.test/")).toBe("https://x.test/");
    expect(() => absoluteUrl("en/")).toThrow(/root-relative/);
  });
});

describe("seoHead()", () => {
  it("Home EN: self canonical, hreflang tr, en and x-default, OG locales", () => {
    expect(seoHead({ path: "/en/", lang: "en", natives: ALL })).toEqual({
      canonical: `${URL_}/en/`,
      alternates: [
        { hreflang: "tr", href: `${URL_}/tr/` },
        { hreflang: "en", href: `${URL_}/en/` },
        { hreflang: "x-default", href: `${URL_}/` },
      ],
      ogUrl: `${URL_}/en/`,
      ogLocale: "en_GB",
      ogLocaleAlternates: ["tr_TR"],
    });
  });

  it("/: canonical /, hreflang to each Home and x-default", () => {
    const head = seoHead({ path: "/", lang: "tr", natives: ALL });
    expect(head.canonical).toBe(`${URL_}/`);
    expect(head.alternates).toEqual([
      { hreflang: "tr", href: `${URL_}/tr/` },
      { hreflang: "en", href: `${URL_}/en/` },
      { hreflang: "x-default", href: `${URL_}/` },
    ]);
    expect(head.ogLocale).toBe("tr_TR");
  });

  it("fallback page: canonical is the shown language's URL, no hreflang", () => {
    expect(seoHead({ path: "/en/x/", lang: "en", natives: ["tr"], shownLang: "tr" })).toEqual({
      canonical: `${URL_}/tr/x/`,
      alternates: [],
      ogUrl: `${URL_}/tr/x/`,
      ogLocale: "tr_TR",
      ogLocaleAlternates: [],
    });
  });

  it("shownLang equal to lang is a normal page", () => {
    expect(seoHead({ path: "/en/x/", lang: "en", natives: ALL, shownLang: "en" }).alternates).toHaveLength(3);
  });

  it("partial natives: hreflang only for those, plus x-default", () => {
    const head = seoHead({ path: "/tr/x/", lang: "tr", natives: ["tr"] });
    expect(head.canonical).toBe(`${URL_}/tr/x/`);
    expect(head.alternates).toEqual([
      { hreflang: "tr", href: `${URL_}/tr/x/` },
      { hreflang: "x-default", href: `${URL_}/` },
    ]);
    expect(head.ogLocaleAlternates).toEqual([]);
  });

  it("ignores disabled or duplicate natives (no /ar/ or /ru/ alternates)", () => {
    const head = seoHead({ path: "/tr/x/", lang: "tr", natives: ["tr", "ar", "ru", "tr"] });
    expect(head.alternates.map((a) => a.hreflang)).toEqual(["tr", "x-default"]);
  });

  it("throws for an indexable page whose own language is not in natives", () => {
    expect(() => seoHead({ path: "/en/x/", lang: "en", natives: ["tr"] })).toThrow(/natives \[tr\] leave it out/);
    expect(() => seoHead({ path: "/en/x/", lang: "en", natives: ["tr"], shownLang: "tr" })).not.toThrow();
    expect(() => seoHead({ path: "/en/x/", lang: "en", natives: ["tr"], noindex: true })).not.toThrow();
  });

  it("noindex: no canonical, hreflang or og:url", () => {
    expect(seoHead({ path: "/tr/404/", lang: "tr", natives: ALL, noindex: true })).toEqual({
      canonical: null,
      alternates: [],
      ogUrl: null,
      ogLocale: "tr_TR",
      ogLocaleAlternates: [],
    });
  });

  it("has an OG locale for every enabled language", () => {
    for (const code of ALL) expect(OG_LOCALES[code]).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
  });
});

describe("isSitemapPage()", () => {
  const html = (head: string) => `<html><head>${head}</head><body></body></html>`;
  const self = (path: string) => html(`<link rel="canonical" href="${URL_}${path}">`);

  it("reads canonical and noindex", () => {
    expect(canonicalOf(self("/en/"))).toBe(`${URL_}/en/`);
    expect(canonicalOf(html(`<link rel="stylesheet" href="/a.css">`))).toBeNull();
    expect(isNoindex(html(`<meta name="robots" content="noindex">`))).toBe(true);
    expect(isNoindex(html(`<meta name="description" content="noindex">`))).toBe(false);
  });

  it("keeps self-canonical Content Pages under an enabled locale", () => {
    expect(isSitemapPage(`${URL_}/en/`, self("/en/"))).toBe(true);
    expect(isSitemapPage(`${URL_}/tr/x/`, self("/tr/x/"))).toBe(true);
  });

  it("drops /, 404s, fallback, noindex, unbuilt and /ar/ or /ru/ pages", () => {
    expect(isSitemapPage(`${URL_}/`, self("/"))).toBe(false);
    expect(isSitemapPage(`${URL_}/tr/404/`, self("/tr/404/"))).toBe(false);
    expect(isSitemapPage(`${URL_}/404.html`, self("/404.html"))).toBe(false);
    expect(isSitemapPage(`${URL_}/en/x/`, self("/tr/x/"))).toBe(false);
    expect(isSitemapPage(`${URL_}/en/`, html(`<meta name="robots" content="noindex">`))).toBe(false);
    expect(isSitemapPage(`${URL_}/en/`, null)).toBe(false);
    expect(isSitemapPage(`${URL_}/ar/`, self("/ar/"))).toBe(false);
    expect(isSitemapPage(`${URL_}/ru/x/`, self("/ru/x/"))).toBe(false);
  });

  it("drops only the top-level not-found pages; a deeper …/404/ page is ordinary content", () => {
    expect(isSitemapPage(`${URL_}/en/404.html`, self("/en/404.html"))).toBe(false);
    expect(isSitemapPage(`${URL_}/tr/x/404/`, self("/tr/x/404/"))).toBe(true);
    expect(isSitemapPage(`${URL_}/en/currency/404.html`, self("/en/currency/404.html"))).toBe(true);
  });
});

describe("SeoHead.astro", () => {
  let container: AstroContainer;
  let SeoHead: Parameters<AstroContainer["renderToString"]>[0];
  beforeAll(async () => {
    container = await AstroContainer.create();
    SeoHead = (await import("../../src/components/SeoHead.astro")).default;
  });
  const render = (props: Record<string, unknown>) =>
    container.renderToString(SeoHead, {
      props: { lang: "en", pageTitle: "Rate", description: "About the rate.", path: "/en/x/", natives: ALL, ...props },
    });

  it("normal page: title, description, canonical, hreflang and OG tags", async () => {
    const html = await render({ pair: "USD/TRY" });
    expect(html).toContain("<title>Rate · USD/TRY · Lira Lens</title>");
    expect(html).toContain('<meta name="description" content="About the rate.">');
    expect(html).toContain(`<link rel="canonical" href="${URL_}/en/x/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="tr" href="${URL_}/tr/x/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${URL_}/en/x/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${URL_}/">`);
    expect(html).toContain('<meta property="og:type" content="website">');
    expect(html).toContain('<meta property="og:site_name" content="Lira Lens">');
    expect(html).toContain('<meta property="og:title" content="Rate · USD/TRY · Lira Lens">');
    expect(html).toContain('<meta property="og:description" content="About the rate.">');
    expect(html).toContain(`<meta property="og:url" content="${URL_}/en/x/">`);
    expect(html).toContain('<meta property="og:locale" content="en_GB">');
    expect(html).toContain('<meta property="og:locale:alternate" content="tr_TR">');
    expect(html).not.toContain("robots");
  });

  it("Arabic head: no bidi isolates in the title, description or OG tags (Story 7.6)", async () => {
    const html = await render({
      lang: "ar",
      pageTitle: "\u2068USD/TRY\u2069 سعر",
      pair: "USD/TRY",
      description: "سعر \u2068USD/TRY\u2069 في \u206827 نوفمبر 2026\u2069",
      path: "/ar/x/",
      natives: ["en"],
      shownLang: "en",
    });
    expect(html).toContain("<title>");
    expect(html).not.toMatch(/[\u2066-\u2069]/);
  });

  it("fallback page: canonical to the shown language, no hreflang", async () => {
    const html = await render({ shownLang: "tr", natives: ["tr"] });
    expect(html).toContain(`<link rel="canonical" href="${URL_}/tr/x/">`);
    expect(html).not.toContain("hreflang");
    expect(html).toContain(`<meta property="og:url" content="${URL_}/tr/x/">`);
  });

  it("noindex page: robots noindex, no canonical, hreflang or og:url", async () => {
    const html = await render({ noindex: true, pageTitle: "Page not found" });
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain("<title>Page not found · Lira Lens</title>");
    expect(html).not.toContain("canonical");
    expect(html).not.toContain("hreflang");
    expect(html).not.toContain("og:url");
  });
});
