import { describe, expect, it } from "vitest";
import { REPORT_ERROR_SELECTOR, extractEventContent, nextFocusTarget, rangeForDate, relevelHeadings, type ParsedPage } from "../../src/lib/event-sheet";

// Story 2.10: the pure helpers of the Event sheet and side panel.

describe("relevelHeadings", () => {
  it("moves every heading one level down, opening and closing tags alike", () => {
    expect(relevelHeadings('<article><h1 class="t" id="x">A</h1><section><h2>S</h2></section></article>')).toBe(
      '<article><h2 class="t" id="x">A</h2><section><h3>S</h3></section></article>',
    );
    expect(relevelHeadings("<H1>A</H1><h3>b</h3><h5/>")).toBe("<h2>A</h2><h4>b</h4><h6/>");
  });

  it("leaves h6, text and other tags alone", () => {
    expect(relevelHeadings("<h6>x</h6><hr><header>h1</header><p>&lt;h1&gt;</p>")).toBe("<h6>x</h6><hr><header>h1</header><p>&lt;h1&gt;</p>");
  });
});

/** A parsed page holding the given elements by selector. */
const page = (els: Record<string, { outerHTML?: string; textContent?: string | null }>): ParsedPage => ({
  querySelector: (sel: string) => {
    const el = els[sel];
    return el ? { outerHTML: el.outerHTML ?? "", textContent: el.textContent ?? null } : null;
  },
});

describe("extractEventContent", () => {
  const summary = '<article data-event-summary data-event-id="a"><h1 id="event-a-title">A</h1><h2>Sources</h2></article>';
  const share = '<div class="share" data-share data-share-path="/en/events/a/"></div>';
  const reportError =
    '<p class="report-error"><a class="report-error__link" href="mailto:x@example.org?subject=Error%20report&amp;body=Page%3A%20https%3A%2F%2Fx%2Fen%2Fevents%2Fa%2F" data-report-error>Report an error</a></p>';

  it("takes the summary (re-levelled), the Share block, the Report an error paragraph and the title", () => {
    const parsed = page({
      '[data-event-summary][data-event-id="a"]': { outerHTML: summary },
      "[data-share]": { outerHTML: share },
      [REPORT_ERROR_SELECTOR]: { outerHTML: reportError },
      title: { textContent: "  A · Lira Lens \n" },
    });
    expect(extractEventContent("<html>", "a", () => parsed)).toEqual({
      summary: '<article data-event-summary data-event-id="a"><h2 id="event-a-title">A</h2><h3>Sources</h3></article>',
      share,
      reportError,
      title: "A · Lira Lens",
    });
  });

  it("without an id, any summary block; a page without Share gives share null", () => {
    const parsed = page({ "[data-event-summary]": { outerHTML: summary }, title: { textContent: "A" } });
    expect(extractEventContent("", undefined, () => parsed)).toEqual({ summary: expect.stringContaining("<h2"), share: null, reportError: null, title: "A" });
  });

  it("null with no summary, another Event's summary, no or an empty title, or a parse error", () => {
    expect(extractEventContent("", "a", () => page({ title: { textContent: "A" } }))).toBeNull();
    expect(extractEventContent("", "b", () => page({ '[data-event-summary][data-event-id="a"]': { outerHTML: summary }, title: { textContent: "A" } }))).toBeNull();
    expect(extractEventContent("", "a", () => page({ '[data-event-summary][data-event-id="a"]': { outerHTML: summary } }))).toBeNull();
    expect(extractEventContent("", "a", () => page({ '[data-event-summary][data-event-id="a"]': { outerHTML: summary }, title: { textContent: " " } }))).toBeNull();
    expect(
      extractEventContent("", "a", () => {
        throw new Error("x");
      }),
    ).toBeNull();
  });
});

describe("nextFocusTarget", () => {
  const usable = (el: string) => !el.startsWith("gone");
  it("the opener when usable, else the cluster button, else the plot", () => {
    expect(nextFocusTarget("marker", usable, "cluster", "plot")).toBe("marker");
    expect(nextFocusTarget("gone-marker", usable, "cluster", "plot")).toBe("cluster");
    expect(nextFocusTarget(null, usable, "cluster", "plot")).toBe("cluster");
    expect(nextFocusTarget("gone-marker", usable, null, "plot")).toBe("plot");
    expect(nextFocusTarget("gone-marker", usable, "gone-cluster", "plot")).toBe("plot");
    expect(nextFocusTarget(null, usable, null, null)).toBeNull();
  });
});

describe("rangeForDate", () => {
  const first = "2005-01-03";
  const last = "2026-11-27";
  it("the smallest range whose window holds the date", () => {
    expect(rangeForDate("2026-11-27", first, last)).toBe("1M");
    expect(rangeForDate("2026-10-27", first, last)).toBe("1M");
    expect(rangeForDate("2026-10-26", first, last)).toBe("1Y");
    expect(rangeForDate("2025-11-27", first, last)).toBe("1Y");
    expect(rangeForDate("2025-11-26", first, last)).toBe("5Y");
    expect(rangeForDate("2023-06-22", first, last)).toBe("5Y");
    expect(rangeForDate("2021-11-27", first, last)).toBe("5Y");
    expect(rangeForDate("2021-11-26", first, last)).toBe("All");
    expect(rangeForDate("2005-01-03", first, last)).toBe("All");
  });

  it("clamps month ends and short histories", () => {
    // 31 Mar − 1 month = 28 Feb (2025 is not a leap year).
    expect(rangeForDate("2025-02-28", "2005-01-03", "2025-03-31")).toBe("1M");
    expect(rangeForDate("2025-02-27", "2005-01-03", "2025-03-31")).toBe("1Y");
    // A history shorter than a month: 1M already starts at the first record.
    expect(rangeForDate("2025-03-10", "2025-03-05", "2025-03-20")).toBe("1M");
  });

  it("null outside the records or for a non-ISO date", () => {
    expect(rangeForDate("2004-12-31", first, last)).toBeNull();
    expect(rangeForDate("2026-11-28", first, last)).toBeNull();
    expect(rangeForDate("22 Jun 2023", first, last)).toBeNull();
  });
});
