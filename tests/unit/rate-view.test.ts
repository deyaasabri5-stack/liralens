import { describe, expect, it } from "vitest";
import type { Rate } from "../../src/lib/data/schemas";
import { basketCaption, changeBadgeView, derivedCaption, inputLabel, rateCaption, rateCaptionParts, rateValueText } from "../../src/lib/rate-view";

const MINUS = "−";
const rate = (over: Partial<Rate> & Pick<Rate, "date" | "value">): Rate => ({
  pair: "USD/TRY",
  source: "TCMB_EVDS",
  method: "direct",
  ...over,
});

const usdPrev = rate({ date: "2026-11-26", value: 34.0 });
const usdLatest = rate({ date: "2026-11-27", value: 34.714 });

describe("changeBadgeView", () => {
  it("USD up: arrow, signed percent, vs date and the accessible name (en)", () => {
    expect(changeBadgeView("en", usdLatest, usdPrev)).toEqual({
      direction: "up",
      arrow: "▲",
      percent: "+2.1%",
      vs: "vs 26 Nov 2026",
      label: "USD/TRY rose 2.1% since 26 Nov 2026",
    });
  });

  it("USD up in Turkish", () => {
    const v = changeBadgeView("tr", usdLatest, usdPrev)!;
    expect(v.percent).toBe("+%2,1");
    expect(v.vs).toBe("26 Kasım 2026 kuruna göre");
    expect(v.label).toBe("USD/TRY, 26 Kasım 2026 tarihinden bu yana %2,1 yükseldi");
  });

  it("down: ▼, U+2212 in the visible text, unsigned in the name", () => {
    const v = changeBadgeView("en", rate({ date: "2026-11-27", value: 33 }), usdPrev)!;
    expect(v.direction).toBe("down");
    expect(v.arrow).toBe("▼");
    expect(v.percent).toBe(`${MINUS}2.9%`);
    expect(v.label).toBe("USD/TRY fell 2.9% since 26 Nov 2026");
  });

  it("flat for equal values: no arrow, 0.0%, 'unchanged'", () => {
    const v = changeBadgeView("en", rate({ date: "2026-11-27", value: 34 }), usdPrev)!;
    expect(v).toEqual({
      direction: "flat",
      arrow: null,
      percent: "0.0%",
      vs: "vs 26 Nov 2026",
      label: "USD/TRY unchanged since 26 Nov 2026",
    });
  });

  it("flat for a change that rounds to 0.0%, either way", () => {
    for (const value of [34.0169, 33.9831]) {
      const v = changeBadgeView("en", rate({ date: "2026-11-27", value }), usdPrev)!;
      expect(v.direction).toBe("flat");
      expect(v.percent).toBe("0.0%");
    }
    expect(changeBadgeView("en", rate({ date: "2026-11-27", value: 34.02 }), usdPrev)!.direction).toBe("up");
  });

  it("is null when the previous Rate comes from another Data Source", () => {
    expect(changeBadgeView("en", { ...usdLatest, source: "ECB", method: "derived", inputs: ["ECB:EUR/TRY", "ECB:EUR/USD"] }, usdPrev)).toBeNull();
    expect(changeBadgeView("en", usdLatest, { ...usdPrev, source: "ECB", method: "derived", inputs: ["ECB:EUR/TRY", "ECB:EUR/USD"] })).toBeNull();
  });

  it("is null without a previous Rate, or with one not dated before latest", () => {
    expect(changeBadgeView("en", usdLatest, null)).toBeNull();
    expect(changeBadgeView("en", usdLatest, rate({ date: "2026-11-27", value: 34 }))).toBeNull();
  });
});

describe("captions", () => {
  it("value with 4 decimals and source · date", () => {
    expect(rateValueText("en", usdLatest)).toBe("34.7140");
    expect(rateValueText("tr", usdLatest)).toBe("34,7140");
    expect(rateCaption("en", usdLatest)).toBe("TCMB EVDS · 27 Nov 2026");
    expect(rateCaption("tr", { ...usdLatest, source: "ECB" })).toBe("ECB · 27 Kasım 2026");
    // Story 3.4: the parts form, so RateHeader can link the source name.
    expect(rateCaptionParts("en", usdLatest)).toEqual({ source: "TCMB EVDS", separator: " · ", date: "27 Nov 2026" });
  });

  it("direct non-peg Rate: no derived caption", () => {
    expect(derivedCaption("en", usdLatest)).toBeNull();
  });

  it("the Lira Basket (Story 5.1): no derived caption, and the weights caption from the registry", () => {
    const basket = rate({
      pair: "BASKET/TRY",
      date: "2026-11-27",
      value: 36.107,
      method: "derived",
      inputs: ["TCMB_EVDS:USD/TRY", "TCMB_EVDS:EUR/TRY"],
    });
    expect(derivedCaption("en", basket)).toBeNull();
    expect(derivedCaption("tr", { ...basket, source: "ECB", inputs: ["ECB:USD/TRY", "ECB:EUR/TRY"] })).toBeNull();
    expect(rateCaption("en", basket)).toBe("TCMB EVDS · 27 Nov 2026");
    expect(basketCaption("en")).toBe("Lira Basket = 50% USD + 50% EUR");
    expect(basketCaption("tr")).toBe("Lira Sepeti = %50 USD + %50 EUR");
  });

  it("pegged currencies always get the peg text, direct or derived", () => {
    const jod = rate({
      pair: "JOD/TRY",
      date: "2026-11-27",
      value: 48.96,
      method: "derived",
      inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"],
    });
    expect(derivedCaption("en", jod)).toEqual({ kind: "peg" });
    expect(derivedCaption("tr", { ...jod, pair: "OMR/TRY" })).toEqual({ kind: "peg" });
    expect(derivedCaption("en", { pair: "BHD/TRY", date: "2026-11-27", value: 92, source: "TCMB_EVDS", method: "direct" })).toEqual({
      kind: "peg",
    });
  });

  it("ECB-derived GBP names its inputs with the language's 'and'", () => {
    const gbp = rate({
      pair: "GBP/TRY",
      date: "2026-11-27",
      value: 43.5,
      source: "ECB",
      method: "derived",
      inputs: ["ECB:EUR/GBP", "ECB:EUR/TRY"],
    });
    expect(derivedCaption("en", gbp)).toEqual({ kind: "calculated", text: "Calculated from ECB EUR/GBP and ECB EUR/TRY." });
    expect(derivedCaption("tr", gbp)).toEqual({ kind: "calculated", text: "ECB EUR/GBP ve ECB EUR/TRY kurlarından hesaplanmıştır." });
  });

  it("inputLabel uses the source label and leaves other inputs as stored", () => {
    expect(inputLabel("ECB:EUR/USD", "en")).toBe("ECB EUR/USD");
    expect(inputLabel("TCMB_EVDS:USD/TRY", "en")).toBe("TCMB EVDS USD/TRY");
    expect(inputLabel("USD/TRY", "en")).toBe("USD/TRY");
    expect(inputLabel("peg:JOD", "en")).toBe("peg:JOD");
  });
});
