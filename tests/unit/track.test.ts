import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { siteConfig } from "../../site.config";
import { TRACK_EVENTS, track, trackChartInView, type TrackEvent } from "../../src/lib/track";

// Story 8.2: src/lib/track.ts, the one analytics helper. The node test environment has no DOM, so
// `document`, `location`, `window.umami` and IntersectionObserver are stubbed per test.

const PROD_HOST = new URL(siteConfig.siteUrl).hostname;

/** A `document` whose beacon tag names `domains` (none: no beacon on the page). */
function stubDocument(domains: string | null, lang = "tr"): void {
  const beacon = domains === null ? null : { getAttribute: (name: string) => (name === "data-domains" ? domains : null) };
  vi.stubGlobal("document", {
    documentElement: { lang },
    querySelector: (selector: string) => (selector === "script[data-website-id][data-domains]" ? beacon : null),
  });
}

function stubUmami() {
  const calls: unknown[][] = [];
  vi.stubGlobal("umami", { track: (...args: unknown[]) => calls.push(args) });
  return calls;
}

beforeEach(() => {
  stubDocument(PROD_HOST);
  vi.stubGlobal("location", { hostname: PROD_HOST });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TRACK_EVENTS", () => {
  it("is exactly the four anonymous events", () => {
    expect(TRACK_EVENTS).toEqual(["chart_view", "event_open", "outlook_view", "language_switch"]);
  });

  it("other names are a type error", () => {
    const ok: TrackEvent = "chart_view";
    // @ts-expect-error: not one of the four events
    const bad: TrackEvent = "scroll";
    expect([ok, bad]).toHaveLength(2);
    // @ts-expect-error: not one of the four events
    expect(() => track("scroll", { lang: "tr" })).not.toThrow();
  });
});

describe("track()", () => {
  it("sends the event with { pair, lang } on the production host", () => {
    const calls = stubUmami();
    track("chart_view", { pair: "USD/TRY", lang: "tr" });
    track("event_open", { lang: "en" });
    expect(calls).toEqual([
      ["chart_view", { pair: "USD/TRY", lang: "tr" }],
      ["event_open", { lang: "en" }],
    ]);
  });

  it("drops unknown prop keys and an empty pair", () => {
    const calls = stubUmami();
    track("chart_view", { lang: "tr", foo: "bar" } as unknown as { lang: string });
    track("outlook_view", { pair: "", lang: "en" });
    expect(calls).toEqual([
      ["chart_view", { lang: "tr" }],
      ["outlook_view", { lang: "en" }],
    ]);
  });

  it("ignores an unknown event name at run time", () => {
    const calls = stubUmami();
    track("scroll" as TrackEvent, { lang: "tr" });
    expect(calls).toEqual([]);
  });

  it("does nothing and throws nothing when the beacon is blocked (no window.umami)", () => {
    expect(() => track("chart_view", { lang: "tr" })).not.toThrow();
    vi.stubGlobal("umami", { track: "not a function" });
    expect(() => track("chart_view", { lang: "tr" })).not.toThrow();
  });

  it("does not call umami.track off the production host (localhost, previews)", () => {
    const calls = stubUmami();
    vi.stubGlobal("location", { hostname: "localhost" });
    track("chart_view", { lang: "tr" });
    vi.stubGlobal("location", { hostname: "pr-7-site.test" });
    track("chart_view", { lang: "tr" });
    expect(calls).toEqual([]);
  });

  it("does not call umami.track when the page has no beacon tag (analytics off)", () => {
    const calls = stubUmami();
    stubDocument(null);
    track("chart_view", { lang: "tr" });
    expect(calls).toEqual([]);
  });

  it("reads a comma list in data-domains, case-insensitively", () => {
    const calls = stubUmami();
    stubDocument(`other.test, ${PROD_HOST.toUpperCase()}`);
    track("language_switch", { lang: "en" });
    expect(calls).toEqual([["language_switch", { lang: "en" }]]);
  });

  it("never throws, even when umami.track or the DOM throws", () => {
    vi.stubGlobal("umami", {
      track: () => {
        throw new Error("boom");
      },
    });
    expect(() => track("chart_view", { lang: "tr" })).not.toThrow();
    vi.stubGlobal("document", {
      querySelector: () => {
        throw new Error("boom");
      },
    });
    expect(() => track("chart_view", { lang: "tr" })).not.toThrow();
  });
});

describe("trackChartInView()", () => {
  type Callback = (entries: { isIntersecting: boolean }[]) => void;
  let observers: { callback: Callback; observed: unknown[]; disconnected: boolean }[];

  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        record: (typeof observers)[number];
        constructor(callback: Callback) {
          this.record = { callback, observed: [], disconnected: false };
          observers.push(this.record);
        }
        observe(el: unknown) {
          this.record.observed.push(el);
        }
        disconnect() {
          this.record.disconnected = true;
        }
      },
    );
  });

  const chartRoot = (lang = "tr") => ({ ownerDocument: { documentElement: { lang } } }) as unknown as Element;

  it("sends chart_view with the pair once the root intersects, then stops observing", () => {
    const calls = stubUmami();
    const root = chartRoot("en");
    trackChartInView(root, "EUR/TRY");
    expect(calls).toEqual([]);
    observers[0]!.callback([{ isIntersecting: false }]);
    expect(calls).toEqual([]);
    observers[0]!.callback([{ isIntersecting: true }]);
    expect(calls).toEqual([["chart_view", { pair: "EUR/TRY", lang: "en" }]]);
    expect(observers[0]!.disconnected).toBe(true);
  });

  it("fires at most once per root: later draws (range change, resize) do nothing", () => {
    const calls = stubUmami();
    const root = chartRoot();
    trackChartInView(root, "USD/TRY");
    trackChartInView(root, "USD/TRY");
    expect(observers).toHaveLength(1);
    observers[0]!.callback([{ isIntersecting: true }]);
    trackChartInView(root, "USD/TRY");
    expect(calls).toEqual([["chart_view", { pair: "USD/TRY", lang: "tr" }]]);
  });

  it("sends no pair for a Learn chart, and each root counts once", () => {
    const calls = stubUmami();
    trackChartInView(chartRoot());
    trackChartInView(chartRoot());
    for (const o of observers) o.callback([{ isIntersecting: true }]);
    expect(calls).toEqual([
      ["chart_view", { lang: "tr" }],
      ["chart_view", { lang: "tr" }],
    ]);
  });

  it("does nothing without IntersectionObserver", () => {
    const calls = stubUmami();
    vi.stubGlobal("IntersectionObserver", undefined);
    expect(() => trackChartInView(chartRoot(), "USD/TRY")).not.toThrow();
    expect(calls).toEqual([]);
  });
});
