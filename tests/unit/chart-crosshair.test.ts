import { describe, expect, it } from "vitest";
import {
  EVENT_STEP_KEYS,
  STEP_KEYS,
  crosshairAnnouncement,
  crosshairAnnouncementParts,
  crosshairEventLines,
  crosshairGapLines,
  crosshairLabel,
  crosshairLabelLines,
  isEventStepKey,
  isStepKey,
  nearestIndex,
  stepIndex,
} from "../../src/components/charts/crosshair";
import type { Rate } from "../../src/lib/data/schemas";

const d = (date: string) => ({ date });
const usd = (date: string, value: number, source: Rate["source"] = "TCMB_EVDS"): Rate => ({ pair: "USD/TRY", date, value, source, method: "direct" });

/** Weekdays from `start` to `end` inclusive (UTC). */
function weekdays(start: string, end: string): string[] {
  const out: string[] = [];
  for (let ms = Date.parse(`${start}T00:00:00Z`); ms <= Date.parse(`${end}T00:00:00Z`); ms += 86_400_000) {
    const day = new Date(ms).getUTCDay();
    if (day !== 0 && day !== 6) out.push(new Date(ms).toISOString().slice(0, 10));
  }
  return out;
}

describe("nearestIndex", () => {
  // Thu 20, Fri 21, Mon 24 Nov 2025.
  const week = [d("2025-11-20"), d("2025-11-21"), d("2025-11-24")];

  it("snaps a weekend to the nearest weekday (Sat → Fri, Sun → Mon)", () => {
    expect(nearestIndex(week, "2025-11-22")).toBe(1);
    expect(nearestIndex(week, "2025-11-23")).toBe(2);
  });

  it("returns an exact match", () => {
    expect(nearestIndex(week, "2025-11-20")).toBe(0);
    expect(nearestIndex(week, "2025-11-24")).toBe(2);
  });

  it("inside a multi-day holiday or outage gap picks either side, a tie the earlier record", () => {
    // Outage like the fixture's 2015-03-02 … 13: Fri 27 Feb, then Mon 16 Mar.
    const gap = [d("2015-02-26"), d("2015-02-27"), d("2015-03-16"), d("2015-03-17")];
    expect(nearestIndex(gap, "2015-03-02")).toBe(1);
    expect(nearestIndex(gap, "2015-03-13")).toBe(2);
    // 7 March is 8 days after 27 Feb and 9 days before 16 Mar; 8 March is 9 after and 8 before.
    expect(nearestIndex(gap, "2015-03-07")).toBe(1);
    expect(nearestIndex(gap, "2015-03-08")).toBe(2);
  });

  it("a tie goes to the earlier record", () => {
    // Fri 20 Nov and Tue 24 Nov 2026 (Monday a holiday): Sunday 22 Nov is 2 days from each.
    const holiday = [d("2026-11-20"), d("2026-11-24")];
    expect(nearestIndex(holiday, "2026-11-22")).toBe(0);
    expect(nearestIndex(holiday, "2026-11-23")).toBe(1);
  });

  it("clamps to the ends outside the records", () => {
    expect(nearestIndex(week, "2020-01-01")).toBe(0);
    expect(nearestIndex(week, "2030-01-01")).toBe(2);
  });

  it("a single record always wins; no records throws", () => {
    expect(nearestIndex([d("2026-11-27")], "2005-01-03")).toBe(0);
    expect(() => nearestIndex([], "2026-11-27")).toThrow(RangeError);
  });
});

describe("stepIndex", () => {
  const year = weekdays("2025-11-27", "2026-11-27").map(d);
  const last = year.length - 1;
  const at = (date: string) => year.findIndex((r) => r.date === date);

  it("with no crosshair yet, every step key places it on the last point", () => {
    for (const key of STEP_KEYS) expect(stepIndex(year, null, key, "1Y")).toBe(last);
  });

  it("← → move one record; Home/End go to the ends; bounds hold", () => {
    expect(stepIndex(year, 5, "ArrowLeft", "1Y")).toBe(4);
    expect(stepIndex(year, 5, "ArrowRight", "1Y")).toBe(6);
    expect(stepIndex(year, 0, "ArrowLeft", "1Y")).toBe(0);
    expect(stepIndex(year, last, "ArrowRight", "1Y")).toBe(last);
    expect(stepIndex(year, 5, "Home", "1Y")).toBe(0);
    expect(stepIndex(year, 5, "End", "1Y")).toBe(last);
    expect(stepIndex(year, last, "End", "1Y")).toBe(last);
    expect(stepIndex(year, 0, "Home", "1Y")).toBe(0);
  });

  it("USD 1Y: → then End stay on 27 Nov 2026; PageUp goes to 27 Oct 2026", () => {
    const first = stepIndex(year, null, "ArrowRight", "1Y");
    expect(year[first]?.date).toBe("2026-11-27");
    const end = stepIndex(year, first, "End", "1Y");
    expect(year[end]?.date).toBe("2026-11-27");
    expect(year[stepIndex(year, end, "PageUp", "1Y")]?.date).toBe("2026-10-27");
    expect(year[stepIndex(year, at("2026-10-27"), "PageDown", "1Y")]?.date).toBe("2026-11-27");
  });

  it("PageUp lands on the latest record on or before one month back (a weekend falls back)", () => {
    // From Mon 2 Nov → Fri 2 Oct 2026.
    expect(year[stepIndex(year, at("2026-11-02"), "PageUp", "1Y")]?.date).toBe("2026-10-02");
    // 4 Oct 2026 is a Sunday: from Wed 4 Nov → Fri 2 Oct.
    expect(year[stepIndex(year, at("2026-11-04"), "PageUp", "1Y")]?.date).toBe("2026-10-02");
    // PageDown: earliest on or after one month later (Sun 4 Oct → Mon 5 Oct from Fri 4 Sep).
    expect(year[stepIndex(year, at("2026-09-04"), "PageDown", "1Y")]?.date).toBe("2026-10-05");
  });

  it("PageUp clamps the day to the month end (31 Mar → 28/29 Feb)", () => {
    const leap = [d("2024-02-28"), d("2024-02-29"), d("2024-03-01"), d("2024-03-29"), d("2024-03-31")];
    expect(stepIndex(leap, 4, "PageUp", "1Y")).toBe(1);
    const common = [d("2023-02-27"), d("2023-02-28"), d("2023-03-01"), d("2023-03-31")];
    expect(stepIndex(common, 3, "PageUp", "1Y")).toBe(1);
    // 31 Jan → 28 Feb 2023 on PageDown.
    const jan = [d("2023-01-31"), d("2023-02-27"), d("2023-02-28"), d("2023-03-01")];
    expect(stepIndex(jan, 0, "PageDown", "1Y")).toBe(2);
  });

  it("PageUp/PageDown past the ends stop at the first/last record", () => {
    expect(stepIndex(year, 3, "PageUp", "1Y")).toBe(0);
    expect(stepIndex(year, last - 3, "PageDown", "1Y")).toBe(last);
  });

  it("on 1M, PageUp/PageDown move max(1, round(10% of n)) points", () => {
    const month = weekdays("2026-10-27", "2026-11-27").map(d);
    expect(month.length).toBe(24);
    const n = month.length - 1;
    expect(stepIndex(month, n, "PageUp", "1M")).toBe(n - 2);
    expect(stepIndex(month, 5, "PageDown", "1M")).toBe(7);
    expect(stepIndex(month, 1, "PageUp", "1M")).toBe(0);
    const tiny = weekdays("2026-11-23", "2026-11-27").map(d);
    expect(stepIndex(tiny, 4, "PageUp", "1M")).toBe(3);
  });

  it("a single record: every key stays on it", () => {
    const one = [d("2026-11-27")];
    for (const key of STEP_KEYS) {
      expect(stepIndex(one, null, key, "1Y")).toBe(0);
      expect(stepIndex(one, 0, key, "1Y")).toBe(0);
      expect(stepIndex(one, 0, key, "1M")).toBe(0);
    }
  });
});

describe("crosshairAnnouncement and crosshairLabel", () => {
  const series = [usd("2026-11-24", 34.0), usd("2026-11-25", 34.5), usd("2026-11-26", 34.5), usd("2026-11-27", 34.0)];

  it("up, down and unchanged (EN)", () => {
    expect(crosshairAnnouncement(series, 1, "en")).toBe("25 Nov 2026, 34.5000 lira per USD, up 1.5%, source TCMB EVDS");
    expect(crosshairAnnouncement(series, 2, "en")).toBe("26 Nov 2026, 34.5000 lira per USD, unchanged, source TCMB EVDS");
    expect(crosshairAnnouncement(series, 3, "en")).toBe("27 Nov 2026, 34.0000 lira per USD, down 1.4%, source TCMB EVDS");
  });

  it("up, down and unchanged (TR)", () => {
    expect(crosshairAnnouncement(series, 1, "tr")).toBe("25 Kasım 2026, USD başına 34,5000 lira, %1,5 yükseliş, kaynak TCMB EVDS");
    expect(crosshairAnnouncement(series, 2, "tr")).toBe("26 Kasım 2026, USD başına 34,5000 lira, değişmedi, kaynak TCMB EVDS");
    expect(crosshairAnnouncement(series, 3, "tr")).toBe("27 Kasım 2026, USD başına 34,0000 lira, %1,4 düşüş, kaynak TCMB EVDS");
  });

  it("a change that formats as 0.0% is unchanged", () => {
    const tiny = [usd("2026-11-26", 34.5), usd("2026-11-27", 34.5001)];
    expect(crosshairAnnouncement(tiny, 1, "en")).toContain(", unchanged, ");
  });

  it("no previous record: no change part (EN, TR)", () => {
    expect(crosshairAnnouncement(series, 0, "en")).toBe("24 Nov 2026, 34.0000 lira per USD, source TCMB EVDS");
    expect(crosshairAnnouncement(series, 0, "tr")).toBe("24 Kasım 2026, USD başına 34,0000 lira, kaynak TCMB EVDS");
  });

  const calc = ["ECB:EUR/GBP", "ECB:EUR/TRY"];
  const gbp: Rate[] = [
    { pair: "GBP/TRY", date: "2026-11-25", value: 45.0, source: "TCMB_EVDS", method: "direct" },
    { pair: "GBP/TRY", date: "2026-11-26", value: 44.0, source: "ECB", method: "derived", inputs: calc },
    { pair: "GBP/TRY", date: "2026-11-27", value: 43.0, source: "ECB", method: "derived", inputs: calc },
  ];

  it("GBP: a source switch drops the change; ECB → ECB is a change; derived appends its line", () => {
    expect(crosshairAnnouncement(gbp, 1, "en")).toBe(
      "26 Nov 2026, 44.0000 lira per GBP, source ECB. Calculated from ECB EUR/GBP and ECB EUR/TRY.",
    );
    expect(crosshairAnnouncement(gbp, 2, "en")).toBe(
      "27 Nov 2026, 43.0000 lira per GBP, down 2.3%, source ECB. Calculated from ECB EUR/GBP and ECB EUR/TRY.",
    );
    expect(crosshairAnnouncement(gbp, 2, "tr")).toBe(
      "27 Kasım 2026, GBP başına 43,0000 lira, %2,3 düşüş, kaynak ECB. ECB EUR/GBP ve ECB EUR/TRY kurlarından hesaplanmıştır.",
    );
    expect(crosshairAnnouncement(gbp, 0, "en")).toBe("25 Nov 2026, 45.0000 lira per GBP, source TCMB EVDS");
  });

  it("GBP label: date, rate, ECB and the calculated line; a direct record has three lines", () => {
    expect(crosshairLabel(gbp[2]!, "en")).toEqual(["27 Nov 2026", "43.0000", "ECB", "Calculated from ECB EUR/GBP and ECB EUR/TRY."]);
    expect(crosshairLabel(gbp[0]!, "tr")).toEqual(["25 Kasım 2026", "45,0000", "TCMB EVDS"]);
  });

  it("JOD (pegged, derived): the derived-peg fixed text, in the label and the announcement", () => {
    const peg = "Calculated from USD/TRY and the official USD peg.";
    const jod: Rate[] = [
      { pair: "JOD/TRY", date: "2026-11-26", value: 48, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
      { pair: "JOD/TRY", date: "2026-11-27", value: 48.96, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
    ];
    expect(crosshairLabel(jod[1]!, "en", peg)).toEqual(["27 Nov 2026", "48.9600", "TCMB EVDS", peg]);
    expect(crosshairAnnouncement(jod, 1, "en", peg)).toBe(`27 Nov 2026, 48.9600 lira per JOD, up 2.0%, source TCMB EVDS. ${peg}`);
  });

  it("throws for an index without a record", () => {
    expect(() => crosshairAnnouncement(series, 9, "en")).toThrow(RangeError);
  });
});

// Story 2.8: the Event step keys and the Event in the label and the live phrase.
describe("Event steps and Event text", () => {
  const series = [usd("2026-11-24", 34.0), usd("2026-11-25", 34.5)];
  const a = { title: "Fixture: a rate decision" };
  const b = { title: "Test verisi: Bir açıklama", titleLang: "tr" };

  it("[ and ] are Event step keys, not ordinary step keys", () => {
    expect(EVENT_STEP_KEYS).toEqual(["[", "]"]);
    expect(isEventStepKey("[")).toBe(true);
    expect(isEventStepKey("]")).toBe(true);
    expect(isEventStepKey("ArrowLeft")).toBe(false);
    expect(isStepKey("[")).toBe(false);
  });

  it("label lines: one per Event, the fallback title with its language", () => {
    expect(crosshairEventLines([a, b], "en")).toEqual([
      { text: "Event: Fixture: a rate decision" },
      { text: "Event: Test verisi: Bir açıklama", lang: "tr" },
    ]);
    expect(crosshairEventLines([b], "tr")).toEqual([{ text: "Olay: Test verisi: Bir açıklama" }]);
    expect(crosshairEventLines([], "en")).toEqual([]);
  });

  it("announcement: date, rate, change, Event(s), source (EN, TR)", () => {
    expect(crosshairAnnouncement(series, 1, "en", null, [a])).toBe(
      "25 Nov 2026, 34.5000 lira per USD, up 1.5%, Event: Fixture: a rate decision, source TCMB EVDS",
    );
    expect(crosshairAnnouncement(series, 1, "tr", null, [a, b])).toBe(
      "25 Kasım 2026, USD başına 34,5000 lira, %1,5 yükseliş, Olay: Fixture: a rate decision; Test verisi: Bir açıklama, kaynak TCMB EVDS",
    );
  });

  it("announcement without a change, with an Event; unchanged with no Event", () => {
    expect(crosshairAnnouncement(series, 0, "en", null, [a])).toBe(
      "24 Nov 2026, 34.0000 lira per USD, Event: Fixture: a rate decision, source TCMB EVDS",
    );
    expect(crosshairAnnouncement(series, 0, "tr", null, [b])).toBe(
      "24 Kasım 2026, USD başına 34,0000 lira, Olay: Test verisi: Bir açıklama, kaynak TCMB EVDS",
    );
    expect(crosshairAnnouncement(series, 1, "en", null, [])).toBe("25 Nov 2026, 34.5000 lira per USD, up 1.5%, source TCMB EVDS");
  });

  it("the derived line still follows the Event", () => {
    const peg = "Calculated from USD/TRY and the official USD peg.";
    const jod: Rate[] = [
      { pair: "JOD/TRY", date: "2026-11-26", value: 48, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
    ];
    expect(crosshairAnnouncement(jod, 0, "en", peg, [a])).toBe(
      `26 Nov 2026, 48.0000 lira per JOD, Event: Fixture: a rate decision, source TCMB EVDS. ${peg}`,
    );
  });
});

// Story 2.9: the "No explanation recorded yet" sentence on an unexplained Large Move.
describe("gap sentence", () => {
  const series = [usd("2026-11-24", 34.0), usd("2026-11-25", 34.5)];
  const EN = "No explanation recorded yet for this move.";
  const TR = "Bu hareket için henüz bir açıklama kaydedilmedi.";

  it("label: one last line when unexplained, none otherwise", () => {
    expect(crosshairGapLines(true, "en")).toEqual([EN]);
    expect(crosshairGapLines(true, "tr")).toEqual([TR]);
    expect(crosshairGapLines(false, "en")).toEqual([]);
  });

  it("announcement: the sentence last, with and without a change (EN, TR)", () => {
    expect(crosshairAnnouncement(series, 1, "en", null, [], true)).toBe(
      `25 Nov 2026, 34.5000 lira per USD, up 1.5%, source TCMB EVDS. ${EN}`,
    );
    expect(crosshairAnnouncement(series, 0, "en", null, [], true)).toBe(`24 Nov 2026, 34.0000 lira per USD, source TCMB EVDS. ${EN}`);
    expect(crosshairAnnouncement(series, 1, "tr", null, [], true)).toBe(
      `25 Kasım 2026, USD başına 34,5000 lira, %1,5 yükseliş, kaynak TCMB EVDS. ${TR}`,
    );
  });

  it("announcement: after the derived line, which already ends in a full stop", () => {
    const peg = "Calculated from USD/TRY and the official USD peg.";
    const jod: Rate[] = [
      { pair: "JOD/TRY", date: "2026-11-26", value: 48, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
    ];
    expect(crosshairAnnouncement(jod, 0, "en", peg, [], true)).toBe(`26 Nov 2026, 48.0000 lira per JOD, source TCMB EVDS. ${peg} ${EN}`);
  });

  it("announcement: absent when not unexplained", () => {
    expect(crosshairAnnouncement(series, 1, "en", null, [], false)).toBe("25 Nov 2026, 34.5000 lira per USD, up 1.5%, source TCMB EVDS");
    expect(crosshairAnnouncement(series, 1, "en")).not.toContain(EN);
  });
});

describe("crosshairLabelLines (Story 7.7, D3)", () => {
  const peg = "Calculated from USD/TRY and the official USD peg.";
  const jod: Rate = { pair: "JOD/TRY", date: "2026-11-27", value: 48.96, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] };

  it("an English peg line on an Arabic page carries lang=en dir=ltr; the other lines carry nothing", () => {
    const lines = crosshairLabelLines(jod, "ar", peg, "en");
    expect(lines).toHaveLength(4);
    expect(lines.slice(0, 3).every((l) => l.lang === undefined && l.dir === undefined)).toBe(true);
    expect(lines[3]).toEqual({ text: peg, lang: "en", dir: "ltr" });
  });

  it("on a Russian page only lang; with no fallback, nothing", () => {
    expect(crosshairLabelLines(jod, "ru", peg, "en")[3]).toEqual({ text: peg, lang: "en" });
    expect(crosshairLabelLines(jod, "en", peg, null)[3]).toEqual({ text: peg });
    expect(crosshairLabelLines(jod, "en", peg, "en")[3]).toEqual({ text: peg });
  });

  it("a direct or ECB-calculated record never gets the peg language", () => {
    const direct = usd("2026-11-27", 34.7);
    expect(crosshairLabelLines(direct, "ar", peg, "en").every((l) => l.lang === undefined)).toBe(true);
    const gbp: Rate = { pair: "GBP/TRY", date: "2026-11-27", value: 43, source: "ECB", method: "derived", inputs: ["ECB:EUR/GBP", "ECB:EUR/TRY"] };
    expect(crosshairLabelLines(gbp, "ru", peg, "en").every((l) => l.lang === undefined)).toBe(true);
  });
});

describe("crosshairAnnouncementParts (Story 7.12, D6)", () => {
  const peg = "Calculated from USD/TRY and the official USD peg.";
  const jod: Rate[] = [
    { pair: "JOD/TRY", date: "2026-11-26", value: 48, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
    { pair: "JOD/TRY", date: "2026-11-27", value: 48.96, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
  ];
  const series = [usd("2026-11-24", 34.0), usd("2026-11-25", 34.5)];
  const en = { title: "Fixture: the central bank raises its policy rate", titleLang: "en" };
  const tr = { title: "Test verisi: Bir açıklama", titleLang: "tr" };
  const joined = (parts: readonly { text: string }[]) => parts.map((p) => p.text).join("");

  it("an English peg text on an Arabic page is its own part with lang=en dir=ltr; the rest is page language", () => {
    const parts = crosshairAnnouncementParts(jod, 1, "ar", peg, [], false, "en");
    expect(parts).toHaveLength(2);
    expect(parts[0]!.lang).toBeUndefined();
    expect(parts[0]!.text).toMatch(/[\u0600-\u06FF]/);
    expect(parts[0]!.text.endsWith(". ")).toBe(true);
    expect(parts[1]).toEqual({ text: peg, lang: "en", dir: "ltr" });
    expect(joined(parts)).toBe(crosshairAnnouncement(jod, 1, "ar", peg));
  });

  it("on a Russian page the peg part has lang only; the gap sentence after it stays page language", () => {
    const parts = crosshairAnnouncementParts(jod, 1, "ru", peg, [], true, "en");
    expect(parts.map((p) => p.lang)).toEqual([undefined, "en", undefined]);
    expect(parts[1]).toEqual({ text: peg, lang: "en" });
    expect(parts[2]!.text).toBe(" Объяснение этого движения пока не записано.");
    expect(joined(parts)).toBe(crosshairAnnouncement(jod, 1, "ru", peg, [], true));
  });

  it("fallback Event titles are parts with their language; a native title is not", () => {
    const parts = crosshairAnnouncementParts(series, 1, "ar", null, [en, tr], false);
    const marked = parts.filter((p) => p.lang !== undefined);
    expect(marked).toEqual([
      { text: en.title, lang: "en", dir: "ltr" },
      { text: tr.title, lang: "tr", dir: "ltr" },
    ]);
    expect(joined(parts)).toBe(crosshairAnnouncement(series, 1, "ar", null, [en, tr]));
    expect(crosshairAnnouncementParts(series, 1, "ru", null, [en]).find((p) => p.lang === "en")).toEqual({ text: en.title, lang: "en" });
    const native = crosshairAnnouncementParts(series, 1, "en", null, [en]);
    expect(native).toEqual([{ text: crosshairAnnouncement(series, 1, "en", null, [en]) }]);
  });

  it("no fallback anywhere: a single page-language part equal to the announcement", () => {
    expect(crosshairAnnouncementParts(jod, 1, "en", peg, [], true, null)).toEqual([{ text: crosshairAnnouncement(jod, 1, "en", peg, [], true) }]);
    expect(crosshairAnnouncementParts(jod, 1, "en", peg, [], false, "en")).toEqual([{ text: crosshairAnnouncement(jod, 1, "en", peg) }]);
  });
});
