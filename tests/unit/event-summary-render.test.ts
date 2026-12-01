import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import type { Correction } from "../../src/lib/content/corrections";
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
  corrections: [],
  sources: [
    { id: "off-a", kind: "official", title: "Official A", outlet: "Bank", url: "https://example.org/a", accessed: "2026-12-01" },
    { id: "data", kind: "data", title: "Data", url: "https://example.org/d", accessed: "2026-12-01" },
    { id: "news", kind: "news", title: "News", outlet: "Paper", url: "https://example.org/n", accessed: "2026-12-01" },
    { id: "off-b", kind: "official", title: "Official B", url: "https://example.org/b", accessed: "2026-12-01" },
  ],
});

const event = (
  causeUnclear: boolean,
  shownLang: "tr" | "en" = "en",
  fallback = false,
  corrections: readonly Correction[] = [],
): ResolvedEvent => ({
  id: "fixture-event",
  meta: meta(causeUnclear),
  resolved: {
    shownLang,
    fallback,
    value: { publishable: true, lang: shownLang, title: "Fixture title", html: '<p>Body <a href="#src-news">cite</a>.</p>', corrections },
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

  it("corrections (Story 3.8): notes directly after the title, newest first; none, no element", async () => {
    expect(await render("en", event(false))).not.toContain("data-correction-notes");
    const corrections = [
      { id: "b", date: "2026-11-20", note: "Second fix." },
      { id: "a", date: "2026-10-12", note: "First fix." },
    ];
    const html = await render("en", event(false, "en", false, corrections));
    expect(html).toMatch(/<\/h1>\s*<ul class="correction-notes" lang="en" dir="ltr" data-correction-notes>/);
    expect(text(html)).toContain("Fixture title Corrected on 20 Nov 2026: Second fix. Corrected on 12 Oct 2026: First fix. Body");
    // Fallback: the notes come in the shown language, with its label and date.
    const fb = await render("en", event(false, "tr", true, [{ id: "a", date: "2026-12-03", note: "Düzeltme." }]));
    expect(fb).toMatch(/<ul class="correction-notes" lang="tr" dir="ltr" data-correction-notes>/);
    expect(text(fb)).toContain("3 Aralık 2026 tarihinde düzeltildi: Düzeltme.");
  });

  it("global.css: correction notes are secondary-colour caption text, never a warning colour", () => {
    const css = readFileSync(new URL("../../src/styles/global.css", import.meta.url), "utf8");
    const rule = /\.correction-notes \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/color: var\(--color-text-secondary\)/);
    expect(rule).toMatch(/font-size: var\(--type-caption-size\)/);
    expect(css.match(/\.correction-notes[^{]*\{[^}]*\}/g)!.join("\n")).not.toMatch(/warning|danger|error|event/);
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
