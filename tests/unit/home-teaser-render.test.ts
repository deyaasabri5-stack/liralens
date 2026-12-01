import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import type { HomeTeaserData } from "../../src/lib/home";

// Render tests for HomeTeaser.astro (Story 1.17): one link per card, the event accent only on "latest".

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

const render = (lang: "tr" | "en", data: HomeTeaserData) =>
  container.renderToString(HomeTeaser, { props: { lang, teaser: data }, request: new Request(`http://localhost/${lang}/`) });

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("HomeTeaser.astro", () => {
  it("latest: the whole card is one link, with label, title, date · source and a chevron", async () => {
    const html = await render("en", teaser("latest"));
    expect(html.match(/<a\b/g)).toHaveLength(1);
    expect(html).toMatch(/^\s*<a class="home-teaser home-teaser--latest" href="\/en\/currencies\/" data-teaser="latest"/);
    expect(html.trim()).toMatch(/<\/a>$/);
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

  it("global.css gives the event accent to the latest variant only", () => {
    const css = readFileSync(new URL("../../src/styles/global.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
    const teaserRules = rules.filter((r) => r.selector.includes("home-teaser"));
    const accented = teaserRules.filter((r) => r.body.includes("--color-event"));
    expect(accented.map((r) => r.selector)).toEqual([".home-teaser--latest"]);
    expect(accented[0]!.body).toMatch(/border-inline-start:[^;]*var\(--color-event\)/);
  });
});
