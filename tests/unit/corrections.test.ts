import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import {
  correctionErrors,
  correctionMetaSchema,
  correctionTextSchema,
  sortedCorrections,
} from "../../src/lib/content/corrections";
import { eventMetaSchema, eventTextSchema } from "../../src/lib/content/event-schemas";

// Dated corrections (Story 3.8): the schemas, the cross-file check, the order, and CorrectionNote.astro.

const META = [
  { id: "fix-decision-date", date: "2026-10-12" },
  { id: "fix-source-link", date: "2026-11-20" },
];
const TEXT = [
  { id: "fix-decision-date", note: "The decision date was wrong." },
  { id: "fix-source-link", note: "A source link was wrong." },
];
const TODAY = "2026-11-30";

describe("correction schemas", () => {
  it("default to [] when the key is absent", () => {
    expect(correctionMetaSchema.parse(undefined)).toEqual([]);
    expect(correctionTextSchema.parse(undefined)).toEqual([]);
  });

  it("accept valid lists", () => {
    expect(correctionMetaSchema.parse(META)).toEqual(META);
    expect(correctionTextSchema.parse([{ id: "a", note: "  Trimmed.  " }])).toEqual([{ id: "a", note: "Trimmed." }]);
  });

  it.each([
    ["a non-calendar date", [{ id: "a", date: "2026-02-30" }]],
    ["a compact date", [{ id: "a", date: "20261012" }]],
    ["a timestamp, not a string", [{ id: "a", date: new Date(Date.UTC(2026, 9, 12)) }]],
    ["a non-kebab id", [{ id: "Fix_1", date: "2026-10-12" }]],
    ["duplicate ids", [{ id: "a", date: "2026-10-12" }, { id: "a", date: "2026-10-13" }]],
    ["an extra key", [{ id: "a", date: "2026-10-12", note: "x" }]],
  ])("meta rejects %s", (_name, value) => {
    expect(correctionMetaSchema.safeParse(value).success).toBe(false);
  });

  it.each([
    ["an empty note", [{ id: "a", note: "   " }]],
    ["duplicate ids", [{ id: "a", note: "x" }, { id: "a", note: "y" }]],
    ["an extra key", [{ id: "a", note: "x", date: "2026-10-12" }]],
  ])("text rejects %s", (_name, value) => {
    expect(correctionTextSchema.safeParse(value).success).toBe(false);
  });

  it("are wired into the strict Event schemas (bad date fails the meta)", () => {
    const meta = {
      type: "other",
      scope: "lira-wide",
      date: "2026-11-27",
      rateDate: "2026-11-27",
      causeUnclear: false,
      sources: [{ id: "off", kind: "official", title: "O", url: "https://example.org/a", accessed: "2026-12-01" }],
    };
    expect(eventMetaSchema.parse(meta).corrections).toEqual([]);
    expect(eventMetaSchema.parse({ ...meta, corrections: META }).corrections).toEqual(META);
    expect(eventMetaSchema.safeParse({ ...meta, corrections: [{ id: "a", date: "2026-02-30" }] }).success).toBe(false);
    expect(eventMetaSchema.safeParse({ ...meta, corrections: [{ id: "a", date: "20261012" }] }).success).toBe(false);
    const text = { title: "T", factChecked: false, languageReviewed: false };
    expect(eventTextSchema.parse(text).corrections).toEqual([]);
    expect(eventTextSchema.parse({ ...text, corrections: TEXT }).corrections).toEqual(TEXT);
  });
});

describe("correctionErrors", () => {
  const check = (over: Partial<Parameters<typeof correctionErrors>[0]>) =>
    correctionErrors({ meta: META, text: TEXT, publishable: true, today: TODAY, ...over });

  it("passes two dated corrections with notes, and none at all", () => {
    expect(check({})).toEqual([]);
    expect(check({ meta: [], text: [] })).toEqual([]);
  });

  it("a date today passes; a date after today (Istanbul) fails as future", () => {
    expect(check({ today: "2026-11-20" })).toEqual([]);
    expect(check({ today: "2026-11-19" })).toEqual([
      'correction "fix-source-link": date 2026-11-20 is in the future (today is 2026-11-19)',
    ]);
  });

  it("a published file missing a note fails; an unpublished one does not", () => {
    const text = TEXT.slice(0, 1);
    expect(check({ text })).toEqual(['correction "fix-source-link": missing note in this published language file']);
    expect(check({ text, publishable: false })).toEqual([]);
    expect(check({ text: [], publishable: false })).toEqual([]);
  });

  it("a note id not in meta fails, published or not", () => {
    const text = [...TEXT, { id: "fix-nothing", note: "x" }];
    const msg = 'correction "fix-nothing": unknown correction id (not in meta.yaml)';
    expect(check({ text })).toEqual([msg]);
    expect(check({ text, publishable: false })).toEqual([msg]);
  });
});

describe("sortedCorrections", () => {
  it("newest first", () => {
    expect(sortedCorrections(META, TEXT).map((c) => c.date)).toEqual(["2026-11-20", "2026-10-12"]);
    expect(sortedCorrections(META, TEXT)[0]).toEqual({ id: "fix-source-link", date: "2026-11-20", note: "A source link was wrong." });
  });

  it("same date: the later-listed one first", () => {
    const meta = [
      { id: "a", date: "2026-11-01" },
      { id: "b", date: "2026-11-01" },
      { id: "c", date: "2026-10-01" },
    ];
    const text = meta.map((c) => ({ id: c.id, note: c.id }));
    expect(sortedCorrections(meta, text).map((c) => c.id)).toEqual(["b", "a", "c"]);
  });

  it("leaves out a correction with no note (an unpublished language)", () => {
    expect(sortedCorrections(META, TEXT.slice(0, 1)).map((c) => c.id)).toEqual(["fix-decision-date"]);
    expect(sortedCorrections([], [])).toEqual([]);
  });
});

describe("CorrectionNote.astro", () => {
  let container: AstroContainer;
  let CorrectionNote: Parameters<AstroContainer["renderToString"]>[0];
  beforeAll(async () => {
    container = await AstroContainer.create();
    CorrectionNote = (await import("../../src/components/CorrectionNote.astro")).default;
  });
  const render = (lang: "tr" | "en", corrections: unknown) =>
    container.renderToString(CorrectionNote, { props: { lang, corrections }, request: new Request(`http://localhost/${lang}/`) });
  const items = (html: string) => [...html.matchAll(/<li [^>]*>([^<]*)<\/li>/g)].map((m) => m[1]);

  it("renders nothing when there are no corrections", async () => {
    expect((await render("en", [])).trim()).toBe("");
  });

  it("EN: one item per correction, in the order given, dates through format.ts", async () => {
    const html = await render("en", sortedCorrections(META, TEXT));
    expect(html).toMatch(/<ul class="correction-notes" lang="en" dir="ltr" data-correction-notes>/);
    expect(items(html)).toEqual([
      "Corrected on 20 Nov 2026: A source link was wrong.",
      "Corrected on 12 Oct 2026: The decision date was wrong.",
    ]);
  });

  it("TR: the Turkish label and date", async () => {
    const html = await render("tr", [{ id: "a", date: "2026-12-03", note: "Kaynak düzeltildi." }]);
    expect(html).toContain('lang="tr"');
    expect(items(html)).toEqual(["3 Aralık 2026 tarihinde düzeltildi: Kaynak düzeltildi."]);
  });
});
