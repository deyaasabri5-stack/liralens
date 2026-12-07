import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { HomeTeaserData } from "../../src/lib/home";

// Render tests for HomeTeaser.astro (Story 1.17): one link per card, the event accent only on "latest".

// Arabic is not enabled outside the fixture build: aheadPath("ar") is stubbed for the Story 7.6 case.
vi.mock("../../src/lib/routes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/lib/routes")>();
  return { ...actual, aheadPath: (lang: string) => (lang === "ar" ? "/ar/ahead/" : actual.aheadPath(lang as "tr" | "en")) };
});

const { default: HomeTeaser } = await import("../../src/components/HomeTeaser.astro");

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const teaser = (variant: HomeTeaserData["variant"]): HomeTeaserData => ({
  variant,
  title: "Policy rate decision",
  href: "/en/currencies/",
  date: "2026-11-27",
  sourceLabel: "TCMB",
});

const render = (lang: "tr" | "en" | "ar", data: HomeTeaserData) =>
  container.renderToString(HomeTeaser, { props: { lang, teaser: data }, request: new Request(`http://localhost/${lang}/`) });

const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("HomeTeaser.astro", () => {
  it("latest: the whole card is one link, with label, title, date · source and a chevron", async () => {
    const html = await render("en", teaser("latest"));
    expect(html.match(/<a\b/g)).toHaveLength(1);
    expect(html).toMatch(/^\s*<a class="home-teaser home-teaser--latest" href="\/en\/currencies\/" data-teaser="latest"/);
    // The card, then only the (deduplicated, deferred) Story 4.6 script.
    expect(html.trim()).toMatch(/<\/a><script type="module" src="[^"]*HomeTeaser\.astro\?astro&type=script[^"]*"><\/script>$/);
    expect(text(html)).toBe("Latest event Policy rate decision 27 Nov 2026 · TCMB");
    expect(html).toMatch(/<svg class="icon icon--chevron home-teaser__chevron"[^>]*aria-hidden="true"/);
  });

  it("upcoming: no event accent class, Turkish label", async () => {
    const html = await render("tr", teaser("upcoming"));
    expect(html).toContain("home-teaser--upcoming");
    expect(html).not.toContain("home-teaser--latest");
    expect(text(html)).toBe("Sıradaki olay Policy rate decision 27 Kasım 2026 · TCMB");
    expect(html.match(/<a\b/g)).toHaveLength(1);
  });

  it("Story 7.6 upcoming in Arabic: the accessible name isolates the date and source", async () => {
    const html = await render("ar", { variant: "upcoming", title: "x", href: "/ar/ahead/", date: "2026-12-03", sourceLabel: "TÜİK", upcomingId: "id" });
    const name = /aria-label="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(name).toContain("\u20683 ديسمبر 2026\u2069 · \u2068TÜİK\u2069");
  });

  it("Story 4.6 upcoming: one accessible name starting with the label, <time> date, data hooks for the re-pick", async () => {
    const html = await render("en", {
      variant: "upcoming",
      title: "Synthetic CPI release",
      href: "/en/ahead/#upcoming-cpi-release-2026-12-03",
      date: "2026-12-03",
      sourceLabel: "TÜİK",
      upcomingId: "cpi-release-2026-12-03",
    });
    expect(html.match(/<a\b/g)).toHaveLength(1);
    expect(html).toContain('href="/en/ahead/#upcoming-cpi-release-2026-12-03"');
    expect(html).toContain('aria-label="Coming up: Synthetic CPI release, 3 Dec 2026 · TÜİK"');
    expect(html).toMatch(/<time datetime="2026-12-03"><bdi>3 Dec 2026<\/bdi><\/time>/);
    expect(html).toContain('data-upcoming-id="cpi-release-2026-12-03"');
    expect(html).toContain('data-label="Coming up"');
    expect(html).toContain('data-ahead-href="/en/ahead/"');
    expect(html).toContain('data-lang="en"');
    expect(html).toContain('data-source-name-tcmb-decision="TCMB"');
    expect(html).toContain('data-source-name-cpi-release="TÜİK"');
    expect(text(html)).toBe("Coming up Synthetic CPI release 3 Dec 2026 · TÜİK");
  });

  it("Story 4.6 upcoming empty state: the empty text, no caption, the link without a fragment", async () => {
    const html = await render("tr", { variant: "upcoming", title: "Sonraki tarihler henüz duyurulmadı", href: "/tr/ahead/" });
    expect(html).toContain('href="/tr/ahead/"');
    expect(html).not.toContain("home-teaser__caption");
    expect(html).toMatch(/ data-upcoming-id[ >]/);
    expect(html).toContain('aria-label="Sıradaki olay: Sonraki tarihler henüz duyurulmadı"');
  });

  it("latest: no aria-label (its visible text is its name)", async () => {
    expect(await render("en", teaser("latest"))).not.toContain("aria-label");
  });

  it("global.css gives the event accent to the latest variant only", () => {
    const css = readFileSync(new URL("../../src/styles/global.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
    const teaserRules = rules.filter((r) => r.selector.includes("home-teaser"));
    const accented = teaserRules.filter((r) => r.body.includes("--color-event"));
    expect(accented.map((r) => r.selector)).toEqual([".home-teaser--latest"]);
    expect(accented[0]!.body).toMatch(/border-inline-start:[^;]*var\(--color-event\)/);
  });
});
