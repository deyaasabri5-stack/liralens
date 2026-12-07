import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import FixedText from "../../src/components/FixedText.astro";
import TranslationNotice from "../../src/components/TranslationNotice.astro";
import type { ResolvedFixedText } from "../../src/lib/content/fixed";

// Render tests for the fixed-text components (Story 1.11) with the Astro Container API.

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const text = (shownLang: "tr" | "en", fallback: boolean): ResolvedFixedText => ({
  value: { publishable: true, lang: shownLang, html: `<p>${shownLang} body</p>` },
  shownLang,
  fallback,
});

/** The parsed attributes of the first element in `html` matching `tagPattern` (e.g. `div class="fixed-text"`). */
function attrsOf(html: string, tagPattern: RegExp): Record<string, string> {
  const tag = tagPattern.exec(html)?.[0];
  if (!tag) throw new Error(`no ${tagPattern} in ${html}`);
  return Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
}

describe("FixedText", () => {
  it("fallback: the notice comes first, then the body in the language shown", async () => {
    const html = await container.renderToString(FixedText, {
      props: { lang: "en", pagePath: "/en/currency/jod/", text: text("tr", true) },
    });
    const notice = html.indexOf("data-translation-notice");
    const body = html.indexOf('class="fixed-text"');
    expect(notice).toBeGreaterThanOrEqual(0);
    expect(body).toBeGreaterThan(notice);
    expect(attrsOf(html, /<div[^>]*class="fixed-text"[^>]*>/)).toMatchObject({ lang: "tr", dir: "ltr" });
    expect(html).toContain("<p>tr body</p>");
  });

  it("no fallback: no notice, body in the requested language", async () => {
    const html = await container.renderToString(FixedText, {
      props: { lang: "en", pagePath: "/en/", text: text("en", false) },
    });
    expect(html).not.toContain("data-translation-notice");
    expect(attrsOf(html, /<div[^>]*class="fixed-text"[^>]*>/)).toMatchObject({ lang: "en", dir: "ltr" });
    expect(html).toContain("<p>en body</p>");
  });
});

describe("TranslationNotice", () => {
  it("is a non-dismissible status in the Interface Language, linking to the shown language", async () => {
    const html = await container.renderToString(TranslationNotice, {
      props: { lang: "tr", shownLang: "en", pagePath: "/tr/currency/jod/" },
    });
    expect(attrsOf(html, /<p[^>]*data-translation-notice[^>]*>/)).toMatchObject({ role: "status" });
    expect(html).toContain("Henüz Türkçe değil.");
    expect(html).toContain("İngilizce gösteriliyor.");
    expect(html).toMatch(/Henüz Türkçe değil\.\s+İngilizce gösteriliyor\./);
    expect(attrsOf(html, /<a[^>]*>/)).toMatchObject({
      href: "/en/currency/jod/",
      hreflang: "en",
      lang: "en",
      class: "translation-notice__link",
    });
    expect(html).not.toMatch(/<button|dismiss/i);
  });

  it("reads in English on an English page", async () => {
    const html = await container.renderToString(TranslationNotice, {
      props: { lang: "en", shownLang: "tr", pagePath: "/en/" },
    });
    expect(html).toContain("Not yet available in English.");
    expect(html).toContain("Showing Turkish.");
    expect(html).toMatch(/Not yet available in English\.\s+Showing Turkish\./);
    expect(attrsOf(html, /<a[^>]*>/)).toMatchObject({ href: "/tr/", hreflang: "tr", lang: "tr" });
    expect(html).toContain("Türkçe</a>");
  });

  it.each(["ar", "ru"] as const)("on a %s page showing English, links to Turkish (Story 7.4)", async (lang) => {
    const html = await container.renderToString(TranslationNotice, {
      props: { lang: lang as never, shownLang: "en", pagePath: `/${lang}/events/x/` },
    });
    expect(attrsOf(html, /<p[^>]*data-translation-notice[^>]*>/)).toMatchObject({ role: "status" });
    // AR/RU are disabled in unit tests, so routes.ts maps the path to Turkish Home; the e2e fixture
    // build (tests/e2e/translation-fallback.spec.ts) checks the full /tr/events/{id}/ address.
    expect(attrsOf(html, /<a[^>]*>/)).toMatchObject({ hreflang: "tr", lang: "tr", dir: "ltr" });
    expect(attrsOf(html, /<a[^>]*>/).href).toMatch(/^\/tr\//);
    expect(html).toContain("Türkçe</a>");
  });
});
