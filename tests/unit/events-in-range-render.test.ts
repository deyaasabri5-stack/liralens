import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import type { EventSliceEntry } from "../../src/lib/content/event-slice";

// Render tests for EventsInRange.astro (Story 2.7): rows in order, the fallback title's language, nothing without Events.

const { default: EventsInRange } = await import("../../src/components/charts/EventsInRange.astro");

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const entry = (id: string, rateDate: string, titleLang?: string): EventSliceEntry => ({
  id,
  rateDate,
  type: "other",
  causeUnclear: false,
  title: `Title ${id}`,
  ...(titleLang ? { titleLang } : {}),
  href: `/en/events/${id}/`,
  name: `Event: Other event, ${rateDate}`,
});

const render = (events: readonly EventSliceEntry[]) =>
  container.renderToString(EventsInRange, {
    props: { lang: "en", code: "EUR", pair: "EUR/TRY", events },
    request: new Request("http://localhost/en/"),
  });

describe("EventsInRange.astro", () => {
  it("one link row per Event, with the heading and a hidden empty message", async () => {
    const html = await render([entry("euro-move", "2022-03-15", "tr"), entry("rate-decision", "2023-06-22")]);
    expect(html).toMatch(/<h2 [^>]*>\s*Events in this range\s*<\/h2>/);
    expect([...html.matchAll(/data-event-id="([^"]+)"/g)].map((m) => m[1])).toEqual(["euro-move", "rate-decision"]);
    expect(html).toContain('href="/en/events/euro-move/"');
    expect(html).toMatch(/data-events-empty[^>]*hidden/);
  });

  it("Story 4.5: each row carries its Event type and a hidden type word", async () => {
    const html = await render([entry("euro-move", "2022-03-15"), { ...entry("rate-decision", "2023-06-22"), type: "tcmb-decision" }]);
    expect([...html.matchAll(/data-event-type="([^"]+)"/g)].map((m) => m[1])).toEqual(["other", "tcmb-decision"]);
    const words = [...html.matchAll(/<span[^>]*data-event-type-word[^>]*>([^<]*)<\/span>/g)];
    expect(words.map((m) => m[1]!.trim())).toEqual(["Other event", "TCMB rate decision"]);
    for (const m of words) expect(m[0]).toMatch(/\shidden[\s>]/);
  });

  it("a fallback title carries its language; a native one has no lang", async () => {
    const html = await render([entry("euro-move", "2022-03-15", "tr"), entry("rate-decision", "2023-06-22")]);
    const names = [...html.matchAll(/<span class="events-in-range__name"([^>]*)>/g)].map((m) => m[1]!);
    expect(names).toHaveLength(2);
    expect(names[0]).toContain('lang="tr"');
    expect(names[1]).not.toContain("lang=");
  });

  it("renders nothing without Events", async () => {
    expect((await render([])).trim()).toBe("");
  });
});
