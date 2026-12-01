import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import type { EventMeta } from "../../src/lib/content/event-schemas";
import type { ResolvedEvent } from "../../src/lib/content/events";

// Render tests for EventSummary.astro (Story 2.6): date, title, body, sources in order with the
// new-tab text, the cause-unclear sentence instead of the body, and the fallback language marks.

const { default: EventSummary } = await import("../../src/components/events/EventSummary.astro");

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const meta = (causeUnclear: boolean): EventMeta => ({
  type: "tcmb-decision",
  scope: "lira-wide",
  date: "2023-06-22",
  rateDate: "2023-06-22",
  causeUnclear,
  sources: [
    { id: "off-a", kind: "official", title: "Official A", outlet: "Bank", url: "https://example.org/a", accessed: "2026-12-01" },
    { id: "data", kind: "data", title: "Data", url: "https://example.org/d", accessed: "2026-12-01" },
    { id: "news", kind: "news", title: "News", outlet: "Paper", url: "https://example.org/n", accessed: "2026-12-01" },
    { id: "off-b", kind: "official", title: "Official B", url: "https://example.org/b", accessed: "2026-12-01" },
  ],
});

const event = (causeUnclear: boolean, shownLang: "tr" | "en" = "en", fallback = false): ResolvedEvent => ({
  id: "fixture-event",
  meta: meta(causeUnclear),
  resolved: {
    shownLang,
    fallback,
    value: { publishable: true, lang: shownLang, title: "Fixture title", html: '<p>Body <a href="#src-news">cite</a>.</p>' },
  },
});

const render = (lang: "tr" | "en", ev: ResolvedEvent, headingLevel: 1 | 2 = 1) =>
  container.renderToString(EventSummary, { props: { lang, event: ev, headingLevel }, request: new Request(`http://localhost/${lang}/`) });

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("EventSummary.astro", () => {
  it("normal: date, h1 title, body with its citation, sources official → news → data", async () => {
    const html = await render("en", event(false));
    expect(html).toMatch(/<time datetime="2023-06-22">22 Jun 2023<\/time>/);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1 class="event-summary__title" id="event-fixture-event-title"[^>]*>Fixture title<\/h1>/);
    expect(html).toMatch(/<h2 [^>]*>Sources<\/h2>/);
    expect(html).toContain('<a href="#src-news">cite</a>');
    expect([...html.matchAll(/<li [^>]*id="src-([^"]+)"/g)].map((m) => m[1])).toEqual(["off-a", "off-b", "news", "data"]);
    const links = [...html.matchAll(/<a class="event-sources__link" ([^>]*)>/g)].map((m) => m[1]!);
    expect(links).toHaveLength(4);
    for (const attrs of links) {
      expect(attrs).toContain('target="_blank"');
      expect(attrs).toContain('rel="noopener"');
    }
    expect(html.match(/<span class="visually-hidden"> \(opens in a new tab\)<\/span>/g)).toHaveLength(4);
    expect(html.match(/<svg class="icon icon--external event-sources__icon"[^>]*aria-hidden="true"/g)).toHaveLength(4);
    expect(text(html)).toContain("Official A Bank");
    expect(html).not.toContain("data-cause-unclear");
    expect(html).not.toMatch(/\slang="/);
  });

  it("cause unclear: no body, the sentence above the sources (TR)", async () => {
    const html = await render("tr", event(true, "tr"));
    expect(html).not.toContain("data-event-body");
    expect(html).not.toContain("Body");
    expect(text(html)).toContain("Bu hareketin nedeni belirsiz. O sırada yaşananlar şunlar: Kaynaklar");
    expect(html.indexOf("data-cause-unclear")).toBeLessThan(html.indexOf("data-event-sources"));
    expect(html).toContain("yeni sekmede açılır");
    expect(html).toContain("22 Haziran 2023");
  });

  it("heading level 2 puts the sources under an h3", async () => {
    const html = await render("en", event(false), 2);
    expect(html).not.toContain("<h1");
    expect(html).toMatch(/<h2 class="event-summary__title"/);
    expect(html).toMatch(/<h3 [^>]*>Sources<\/h3>/);
  });

  it("fallback: the title and body carry the shown language", async () => {
    const html = await render("en", event(false, "tr", true));
    expect(html).toMatch(/<h1 [^>]*lang="tr"[^>]*>/);
    expect(html).toMatch(/<div class="event-summary__body" lang="tr"/);
  });

  it("global.css: the event colour only on the summary's top border", () => {
    const css = readFileSync(new URL("../../src/styles/global.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
    // Story 2.7: the Event Markers and the "Events in this range" dot use the event colour by design.
    // Story 2.10: the phone Event sheet's 4px top accent (it drops the summary's own rule inside it).
    // Story 2.11: the Events list row dot.
    const exempt = (selector: string) => /^\.rate-chart__marker\b|^\.events-in-range__dot$|^\.events-list__dot$/.test(selector);
    const sheet = rules.filter((r) => r.selector === ".event-sheet" && r.body.includes("--color-event"));
    expect(sheet).toHaveLength(1);
    expect(sheet[0]!.body).toMatch(/border-block-start:\s*4px solid var\(--color-event\)/);
    const amber = rules.filter(
      (r) => /event|share|toast/.test(r.selector) && !exempt(r.selector) && r.selector !== ".event-sheet" && r.body.includes("--color-event"),
    );
    expect(amber.map((r) => r.selector)).toEqual([".event-summary"]);
    expect(amber[0]!.body).toMatch(/border-block-start:\s*4px solid var\(--color-event\)/);
  });
});
