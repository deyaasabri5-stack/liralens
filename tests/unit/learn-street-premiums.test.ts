import { describe, expect, it } from "vitest";
import { legalRequirementError } from "../../src/lib/content/learn-checks";
import { learnMetaSchema, type LearnSource, type StreetPremium } from "../../src/lib/content/learn-schemas";
import { renderStreetPremiums } from "../../src/lib/learn-street-premiums";

// Story 6.8: the legal gate's id rule, the `streetPremiums` schema and the "Street-rate premiums" list.
// Every premium here is a synthetic value.

const OFFICIAL = { id: "off", kind: "official", title: "Official", url: "https://example.org/a", accessed: "2026-11-01" };
const NEWS = { id: "news", kind: "news", title: "News & report", outlet: "Example", url: "https://example.org/n?a=1&b=2", accessed: "2026-11-03" };
const PREMIUM = { currency: "EGP", premium: 12.5, date: "2026-11-01", sourceId: "news", checkedOn: "2026-11-05" };
const meta = (premium: Record<string, unknown>) => ({ order: 1, requiresLegal: true, sources: [OFFICIAL, NEWS], streetPremiums: [premium] });
const issues = (v: unknown): string[] => {
  const r = learnMetaSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};

describe("legalRequirementError", () => {
  it("requires requiresLegal: true for official-vs-street-rates only", () => {
    expect(legalRequirementError("official-vs-street-rates", { requiresLegal: false })).toMatch(
      /^Article "official-vs-street-rates" must set requiresLegal: true/,
    );
    expect(legalRequirementError("official-vs-street-rates", {})).not.toBeNull();
    expect(legalRequirementError("official-vs-street-rates", { requiresLegal: true })).toBeNull();
    expect(legalRequirementError("what-moves-a-currency", { requiresLegal: false })).toBeNull();
  });
});

describe("streetPremiums (learnMetaSchema)", () => {
  it("accepts a valid premium and an Article without any", () => {
    expect(issues(meta(PREMIUM))).toEqual([]);
    expect(learnMetaSchema.parse({ order: 1, sources: [OFFICIAL] }).streetPremiums).toBeUndefined();
    // checkedOn on the source's accessed day is fine.
    expect(issues(meta({ ...PREMIUM, checkedOn: "2026-11-03" }))).toEqual([]);
  });

  it.each([
    ["SYP", { ...PREMIUM, currency: "SYP" }, "streetPremiums.0.currency: SYP: Lira Lens never shows a street figure"],
    ["IRR", { ...PREMIUM, currency: "IRR" }, "streetPremiums.0.currency: IRR: Lira Lens never shows a street figure"],
    ["an unknown code", { ...PREMIUM, currency: "XYZ" }, "streetPremiums.0.currency: Expected an upper-case currency code"],
    ["a lower-case code", { ...PREMIUM, currency: "egp" }, "streetPremiums.0.currency: Expected an upper-case currency code"],
    ["the base currency (TRY)", { ...PREMIUM, currency: "TRY" }, "streetPremiums.0.currency: TRY: the base currency has no street premium"],
    ["premium 0", { ...PREMIUM, premium: 0 }, "streetPremiums.0.premium: Expected a premium of at least 0.1 percent"],
    ["premium 0.01 (would show as 0.0%)", { ...PREMIUM, premium: 0.01 }, "streetPremiums.0.premium: Expected a premium of at least 0.1 percent"],
    [
      "a date after checkedOn",
      { ...PREMIUM, date: "2026-11-10", checkedOn: "2026-11-05" },
      "streetPremiums.0.date: street premium EGP 2026-11-10: date 2026-11-10 is after checkedOn 2026-11-05",
    ],
    ["a negative premium", { ...PREMIUM, premium: -3 }, "streetPremiums.0.premium:"],
    ["an infinite premium", { ...PREMIUM, premium: Infinity }, "streetPremiums.0.premium:"],
    ["a string premium", { ...PREMIUM, premium: "12" }, "streetPremiums.0.premium:"],
    ["a bad date", { ...PREMIUM, date: "2026-02-30" }, "streetPremiums.0.date:"],
    ["a bad checkedOn", { ...PREMIUM, checkedOn: "yesterday" }, "streetPremiums.0.checkedOn:"],
    ["no checkedOn", { currency: "EGP", premium: 12.5, date: "2026-11-01", sourceId: "news" }, "streetPremiums.0.checkedOn:"],
    ["an extra key", { ...PREMIUM, rate: 50 }, 'streetPremiums.0: Unrecognized key: "rate"'],
    ["an unknown source", { ...PREMIUM, sourceId: "nope" }, 'streetPremiums.0.sourceId: street premium EGP 2026-11-01: "nope" is not a listed source id'],
    [
      "a non-news source",
      { ...PREMIUM, sourceId: "off" },
      'streetPremiums.0.sourceId: street premium EGP 2026-11-01: source "off" has kind "official"; a street premium needs a news source',
    ],
    [
      "a stale checkedOn",
      { ...PREMIUM, checkedOn: "2026-11-02" },
      'streetPremiums.0.checkedOn: street premium EGP 2026-11-01: checkedOn 2026-11-02 is older than source "news" accessed 2026-11-03',
    ],
  ])("rejects %s", (_name, premium, message) => {
    expect(issues(meta(premium)).join("\n")).toContain(message);
  });

  it("accepts premium 0.1, and rejects streetPremiums on an Article without requiresLegal: true", () => {
    expect(issues(meta({ ...PREMIUM, premium: 0.1 }))).toEqual([]);
    for (const requiresLegal of [false, undefined]) {
      expect(issues({ ...meta(PREMIUM), requiresLegal }).join("\n")).toContain(
        "streetPremiums: an Article with streetPremiums must set requiresLegal: true",
      );
    }
    // An empty list needs no legal gate.
    expect(issues({ order: 1, sources: [OFFICIAL, NEWS], streetPremiums: [] })).toEqual([]);
  });
});

describe("renderStreetPremiums", () => {
  const sources = [OFFICIAL, NEWS] as LearnSource[];
  const premiums: StreetPremium[] = [PREMIUM, { ...PREMIUM, currency: "LBP", premium: 7, date: "2026-10-15" }];

  it("renders nothing without premiums", () => {
    expect(renderStreetPremiums(undefined, sources, "en", "p")).toBe("");
    expect(renderStreetPremiums([], sources, "en", "p")).toBe("");
  });

  it("renders an h2 list, one row per premium: name, percent, date and an external citation (EN)", () => {
    const html = renderStreetPremiums(premiums, sources, "en", "learn-x-premiums");
    expect(html).toContain('<section class="learn-article__premiums" aria-labelledby="learn-x-premiums" data-learn-premiums>');
    expect(html).toContain(
      '<h2 class="learn-article__sources-title" id="learn-x-premiums">Street-rate premiums</h2>' +
        '<p class="learn-premiums__caveat">Street rates are unofficial and only an indication; reports for the same day can differ.</p>',
    );
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).toContain('<li class="learn-premiums__item" data-premium-currency="EGP">Egyptian pound: 12.5% above the official rate on 1 Nov 2026. Source: ');
    expect(html).toContain("Lebanese pound: 7.0% above the official rate on 15 Oct 2026.");
    expect(html).toContain(
      '<a href="https://example.org/n?a=1&#38;b=2" target="_blank" rel="noopener noreferrer" class="cite">News &#38; report' +
        '<span aria-hidden="true" class="cite__mark">↗</span><span class="visually-hidden"> (opens in a new tab)</span></a>',
    );
  });

  it("renders in Turkish", () => {
    const html = renderStreetPremiums([PREMIUM], sources, "tr", "p");
    expect(html).toContain(
      ">Sokak kuru primleri</h2><p class=\"learn-premiums__caveat\">Sokak kurları resmî değildir ve yalnızca bir göstergedir; aynı gün için farklı kaynaklar farklı rakamlar verebilir.</p>",
    );
    expect(html).toContain("Mısır lirası: 1 Kasım 2026 tarihinde resmî kurun %12,5 üzerinde. Kaynak: ");
    expect(html).toContain('<span class="visually-hidden"> (yeni sekmede açılır)</span>');
  });

  it("throws for a premium whose source is not listed", () => {
    expect(() => renderStreetPremiums([{ ...PREMIUM, sourceId: "nope" }], sources, "en", "p")).toThrow(/source "nope"/);
  });
});
