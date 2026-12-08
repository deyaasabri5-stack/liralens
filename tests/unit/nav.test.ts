import { describe, expect, it } from "vitest";
import en from "../../src/i18n/en.json";
import tr from "../../src/i18n/tr.json";
import ar from "../../src/i18n/ar.json";
import ru from "../../src/i18n/ru.json";
import { NAV_ITEMS, navItems, normalizePath } from "../../src/lib/nav";
import { aheadPath, currenciesPath, currencyPath, eventPath, eventsPath, homePath, learnIndexPath, learnPath } from "../../src/lib/routes";

describe("navItems", () => {
  it("has Home then Charts, with addresses from routes.ts", () => {
    expect(NAV_ITEMS.map((i) => i.id)).toEqual(["home", "charts", "events", "ahead", "learn"]);
    expect(navItems("tr").map((i) => i.href)).toEqual([homePath("tr"), currenciesPath("tr")]);
    expect(navItems("en").map((i) => i.href)).toEqual([homePath("en"), currenciesPath("en")]);
    expect(navItems("en").map((i) => [i.labelKey, i.icon])).toEqual([
      ["Nav.home", "home"],
      ["Nav.charts", "chart"],
    ]);
  });

  it("shows Ahead after Charts only while its page is built (Story 4.3, D1)", () => {
    expect(navItems("en", undefined, { ahead: false }).map((i) => i.id)).toEqual(["home", "charts"]);
    expect(navItems("en", undefined, {}).map((i) => i.id)).toEqual(["home", "charts"]);
    const items = navItems("tr", undefined, { ahead: true });
    expect(items.map((i) => i.id)).toEqual(["home", "charts", "ahead"]);
    expect(items[2]).toMatchObject({ href: aheadPath("tr"), labelKey: "Nav.ahead", icon: "calendar", current: false });
    expect(navItems("en", undefined, { ahead: true })[2]!.href).toBe("/en/ahead/");
  });

  it("Ahead is current on the What's Ahead page only, in its own language", () => {
    const current = (lang: "tr" | "en", path: string) =>
      navItems(lang, path, { ahead: true }).filter((i) => i.current).map((i) => i.id);
    expect(current("en", aheadPath("en"))).toEqual(["ahead"]);
    expect(current("en", "/en/ahead")).toEqual(["ahead"]);
    expect(current("tr", "/tr/ahead/index.html")).toEqual(["ahead"]);
    expect(current("en", aheadPath("tr"))).toEqual([]);
    expect(current("en", "/en/")).toEqual(["home"]);
    expect(current("en", currencyPath("en", "USD", { range: "all", type: "tcmb-decision" }))).toEqual(["charts"]);
  });

  it("shows Learn last (after Ahead) only while its index lists an Article (Story 6.2)", () => {
    expect(navItems("en").map((i) => i.id)).toEqual(["home", "charts"]);
    expect(navItems("en", undefined, { learn: false }).map((i) => i.id)).toEqual(["home", "charts"]);
    expect(navItems("en", undefined, { learn: true }).map((i) => i.id)).toEqual(["home", "charts", "learn"]);
    const items = navItems("tr", undefined, { ahead: true, learn: true });
    expect(items.map((i) => i.id)).toEqual(["home", "charts", "ahead", "learn"]);
    expect(items[3]).toMatchObject({ href: learnIndexPath("tr"), labelKey: "Nav.learn", icon: "book", current: false });
  });

  it("Learn is current on the Learn index and on every Article, in its own language only", () => {
    const current = (lang: "tr" | "en", path: string) =>
      navItems(lang, path, { ahead: true, learn: true }).filter((i) => i.current).map((i) => i.id);
    expect(current("en", learnIndexPath("en"))).toEqual(["learn"]);
    expect(current("en", "/en/learn")).toEqual(["learn"]);
    expect(current("tr", "/tr/learn/index.html")).toEqual(["learn"]);
    expect(current("en", learnPath("en", "what-moves-a-currency"))).toEqual(["learn"]);
    expect(current("tr", "/tr/learn/x/index.html")).toEqual(["learn"]);
    expect(current("en", learnIndexPath("tr"))).toEqual([]);
    expect(current("en", learnPath("tr", "x"))).toEqual([]);
    expect(current("en", "/en/learnx/")).toEqual([]);
    expect(current("en", "/en/")).toEqual(["home"]);
    expect(current("en", aheadPath("en"))).toEqual(["ahead"]);
    expect(current("en", currenciesPath("en"))).toEqual(["charts"]);
  });

  it("shows Events after Charts and before Ahead only while its list shows an Event", () => {
    expect(navItems("en", undefined, { events: false }).map((i) => i.id)).toEqual(["home", "charts"]);
    const items = navItems("tr", undefined, { events: true, ahead: true, learn: true });
    expect(items.map((i) => i.id)).toEqual(["home", "charts", "events", "ahead", "learn"]);
    expect(items[2]).toMatchObject({ href: eventsPath("tr"), labelKey: "Nav.events", icon: "history", current: false });
    expect(navItems("en", undefined, { events: true })[2]!.href).toBe("/en/events/");
  });

  it("Events is current on the Events list and on every Event page, in its own language only", () => {
    const current = (lang: "tr" | "en", path: string) =>
      navItems(lang, path, { events: true, ahead: true, learn: true }).filter((i) => i.current).map((i) => i.id);
    expect(current("en", eventsPath("en"))).toEqual(["events"]);
    expect(current("en", "/en/events")).toEqual(["events"]);
    expect(current("tr", "/tr/events/index.html")).toEqual(["events"]);
    expect(current("en", "/en/events/?type=tcmb-decision&pair=usd")).toEqual(["events"]);
    expect(current("en", eventPath("en", "tcmb-hike-2023-06"))).toEqual(["events"]);
    expect(current("tr", "/tr/events/x/index.html")).toEqual(["events"]);
    expect(current("en", eventsPath("tr"))).toEqual([]);
    expect(current("en", eventPath("tr", "x"))).toEqual([]);
    expect(current("en", "/en/eventsx/")).toEqual([]);
    expect(current("en", currencyPath("en", "USD", { event: "x" }))).toEqual(["charts"]);
    expect(current("en", aheadPath("en"))).toEqual(["ahead"]);
  });

  it("Charts is current on the Currencies list and on every Currency page, never with Home", () => {
    const current = (lang: "tr" | "en", path: string) => navItems(lang, path).filter((i) => i.current).map((i) => i.id);
    expect(current("en", currenciesPath("en"))).toEqual(["charts"]);
    expect(current("en", "/en/currencies")).toEqual(["charts"]);
    expect(current("en", currencyPath("en", "USD"))).toEqual(["charts"]);
    expect(current("tr", currencyPath("tr", "JOD"))).toEqual(["charts"]);
    expect(current("tr", "/tr/currency/jod/index.html")).toEqual(["charts"]);
    expect(current("en", "/en/")).toEqual(["home"]);
  });

  it("Charts is not current in another language or on look-alike paths", () => {
    const charts = (lang: "tr" | "en", path: string) => navItems(lang, path).find((i) => i.id === "charts")!.current;
    expect(charts("en", currencyPath("tr", "USD"))).toBe(false);
    expect(charts("en", "/en/currency/")).toBe(false);
    expect(charts("en", "/en/currencyx/usd/")).toBe(false);
    expect(charts("en", "/en/404.html")).toBe(false);
  });

  it("marks the item whose path is the current path, with or without a trailing slash", () => {
    expect(navItems("en", "/en/")[0]!.current).toBe(true);
    expect(navItems("en", "/en")[0]!.current).toBe(true);
    expect(navItems("en", "/en/index.html")[0]!.current).toBe(true);
    expect(navItems("tr", "/tr")[0]!.current).toBe(true);
  });

  it("marks nothing on other pages, other languages or without a current path", () => {
    expect(navItems("en", "/tr/")[0]!.current).toBe(false);
    expect(navItems("tr", "/")[0]!.current).toBe(false);
    expect(navItems("tr", "/404.html")[0]!.current).toBe(false);
    expect(navItems("en", "/en/currencies/")[0]!.current).toBe(false);
    expect(navItems("en", "/en/currency/usd/")[0]!.current).toBe(false);
    expect(navItems("en")[0]!.current).toBe(false);
  });

  it.each(NAV_ITEMS.map((i) => [i.id, i.labelKey] as const))("item %s has label key %s in every dictionary", (_id, key) => {
    expect(Object.hasOwn(en, key)).toBe(true);
    expect(Object.hasOwn(tr, key)).toBe(true);
    expect(Object.hasOwn(ar, key)).toBe(true);
    expect(Object.hasOwn(ru, key)).toBe(true);
  });

  it("has unique ids", () => {
    expect(new Set(NAV_ITEMS.map((i) => i.id)).size).toBe(NAV_ITEMS.length);
  });
});

describe("normalizePath", () => {
  it("adds one trailing slash and drops index.html, query and hash", () => {
    expect(normalizePath("/en")).toBe("/en/");
    expect(normalizePath("/en/")).toBe("/en/");
    expect(normalizePath("/en/index.html")).toBe("/en/");
    expect(normalizePath("/en/?x=1#y")).toBe("/en/");
    expect(normalizePath("/")).toBe("/");
  });
});
