import { describe, expect, it } from "vitest";
import {
  LINT_EXEMPTIONS,
  auditContent,
  blankQuotedSourceLinks,
  formatSummary,
  publishedEventDates,
  type Collection,
  type ContentInput,
  type RawItem,
  type RawTextFile,
} from "../../src/lib/content/content-audit";

// Story 8.9 (D2): the content and source integrity audit, on in-memory content.

const OFFICIAL = { id: "tcmb", kind: "official", title: "TCMB press release", lang: "en", url: "https://www.tcmb.gov.tr/x", accessed: "2026-12-01" };
const NEWS = { id: "aa", kind: "news", title: "Dollar will hit 40, says analyst", outlet: "Anadolu Agency", lang: "en", url: "https://aa.com.tr/x", accessed: "2026-12-01" };

const REVIEWED = { factChecked: true, languageReviewed: true };
const DRAFT = { factChecked: false, languageReviewed: false };

/** A `{lang}.md` file: frontmatter lines, then the body from line `bodyLine`. */
function file(collection: Collection, id: string, lang: string, frontmatter: Record<string, unknown>, body: string): RawTextFile {
  const fmText = Object.entries(frontmatter).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n");
  const raw = `---\n${fmText}\n---\n${body}`;
  return { lang, path: `${collection}/${id}/${lang}.md`, raw, frontmatter, body, bodyLine: fmText.split("\n").length + 3 };
}

function item(collection: Collection, id: string, meta: Record<string, unknown>, files: RawTextFile[]): RawItem {
  return { collection, id, metaPath: `${collection}/${id}/meta.yaml`, meta, files };
}

const eventMeta = (date: string, sources: unknown[] = [OFFICIAL, NEWS]) => ({
  type: "tcmb-decision",
  scope: "lira-wide",
  date,
  rateDate: date,
  causeUnclear: false,
  sources,
  corrections: [],
});

const event = (id: string, date: string, flags = REVIEWED, body = "The bank raised its rate [(1)](#src-tcmb).", sources?: unknown[]) =>
  item("events", id, eventMeta(date, sources), [file("events", id, "en", { title: "Rate decision", ...flags, corrections: [] }, body)]);

const input = (items: RawItem[], ui: ContentInput["ui"] = []): ContentInput => ({ items, ui });

describe("auditContent(): published set and review flags (a)", () => {
  it("passes reviewed published content and counts it", () => {
    const { errors, summary } = auditContent(input([event("2018-08-crisis", "2018-08-10"), event("2023-06-decision", "2023-06-22")]));
    expect(errors).toEqual([]);
    expect(summary.published.events).toEqual({ items: 2, byLang: { tr: 0, en: 2, ar: 0, ru: 0 } });
    expect(summary.markers).toEqual({ count: 2, firstYear: 2018, lastYear: 2023 });
    expect(formatSummary(summary)).toContain("  Event Markers published: 2 (2018–2023)");
  });

  it("drafts are not published and need no review flag", () => {
    const { errors, summary } = auditContent(input([event("draft", "2018-08-10", DRAFT)]));
    expect(errors).toEqual([]);
    expect(summary.markers.count).toBe(0);
  });

  it("a broken gate that publishes a file with factChecked: false is caught, naming the file and the flag", () => {
    const broken = () => true;
    const { errors } = auditContent(input([event("draft", "2018-08-10", { factChecked: false, languageReviewed: true })]), broken);
    expect(errors).toEqual(["events/draft/en.md [en]: published, but factChecked is not true"]);
  });

  it("a broken gate that publishes a requiresLegal item without legalReviewed is caught, naming meta.yaml and the flag", () => {
    const learn = item("learn", "street", { order: 1, sources: [OFFICIAL], requiresLegal: true, legalReviewed: false, corrections: [] }, [
      file("learn", "street", "en", { title: "Street rates", description: "What they are.", ...REVIEWED, corrections: [] }, "Text [(1)](#src-tcmb)."),
    ]);
    // The real gate keeps it unpublished.
    expect(auditContent(input([learn])).errors).toEqual([]);
    const { errors } = auditContent(input([learn]), (flags) => flags.factChecked && flags.languageReviewed);
    expect(errors).toEqual(["learn/street/en.md [en]: published, but learn/street/meta.yaml has requiresLegal: true without legalReviewed: true"]);
  });

  it("a broken gate that publishes an ar file of a legal fixed text without its own legalReviewed is caught", () => {
    const fixed = item("fixed", "disclaimer", { required: true, translationsRequireLegal: true }, [
      file("fixed", "disclaimer", "tr", REVIEWED, "Metin."),
      file("fixed", "disclaimer", "ar", { ...REVIEWED, requiresLegal: true, legalReviewed: false }, "نص."),
    ]);
    expect(auditContent(input([fixed])).summary.published.fixed.byLang).toMatchObject({ tr: 1, ar: 0 });
    const { errors } = auditContent(input([fixed]), (flags) => flags.factChecked && flags.languageReviewed);
    expect(errors).toEqual([
      "fixed/disclaimer/ar.md [ar]: published, but it has requiresLegal: true without legalReviewed: true",
      "fixed/disclaimer/ar.md [ar]: published, but it is a translation of a legal text (fixed/disclaimer/meta.yaml) without its own legalReviewed: true",
    ]);
  });

  it("an ar/ru-only item is never published (no publishable TR or EN base)", () => {
    const only = item("fixed", "x", { required: false }, [file("fixed", "x", "ar", REVIEWED, "نص.")]);
    expect(auditContent(input([only])).summary.published.fixed.items).toBe(0);
  });

  it("an overlaid (replaced) fixed item is linted but never counted as published", () => {
    const replaced: RawItem = { ...item("fixed", "x", { required: false }, [file("fixed", "x", "en", REVIEWED, "It will rise.")]), replaced: true };
    const { errors, summary } = auditContent(input([replaced]));
    expect(summary.published.fixed.items).toBe(0);
    expect(errors).toEqual([expect.stringContaining('fixed/x/en.md:5: [en] body: editorial lint: prediction: "will rise"')]);
  });

  it("publishedEventDates() lists the published Events' dates, sorted", () => {
    expect(publishedEventDates([event("b", "2023-06-22"), event("a", "2018-08-10"), event("d", "2021-11-18", DRAFT)])).toEqual(["2018-08-10", "2023-06-22"]);
  });
});

describe("auditContent(): Event sources (b)", () => {
  it("fails a published Event whose first source is news", () => {
    const { errors } = auditContent(input([event("e", "2018-08-10", REVIEWED, "Text.", [NEWS, OFFICIAL])]));
    expect(errors).toEqual(['events/e/meta.yaml: published Event Summary: sources: the first source must be official (it is "aa", kind news)']);
  });

  it("fails a published Event with no news source", () => {
    const { errors } = auditContent(input([event("e", "2018-08-10", REVIEWED, "Text.", [OFFICIAL])]));
    expect(errors).toEqual(["events/e/meta.yaml: published Event Summary: sources: needs at least one news source"]);
  });

  it("fails a published Event whose news source carries a summary or excerpt", () => {
    const { errors } = auditContent(input([event("e", "2018-08-10", REVIEWED, "Text.", [OFFICIAL, { ...NEWS, summary: "The lira fell." }])]));
    expect(errors).toEqual([expect.stringContaining('news source "aa" has a "summary" field; a news source carries only its title and outlet')]);
  });

  it.each([
    ["no outlet", { ...NEWS, outlet: undefined }],
    ["an empty outlet", { ...NEWS, outlet: " " }],
    ["an empty title", { ...NEWS, title: "" }],
  ])("fails a published Event whose news source has %s", (_case, news) => {
    const field = (news as { title: string }).title === "" ? "title" : "outlet";
    const { errors } = auditContent(input([event("e", "2018-08-10", REVIEWED, "Text.", [OFFICIAL, JSON.parse(JSON.stringify(news))])]));
    expect(errors).toEqual([`events/e/meta.yaml: published Event Summary: news source "aa" has no ${field}; a news source names its title and outlet`]);
  });

  it("does not apply the source rules to an unpublished Event", () => {
    expect(auditContent(input([event("e", "2018-08-10", DRAFT, "Text.", [NEWS])])).errors).toEqual([]);
  });
});

describe("auditContent(): editorial lint (c)", () => {
  it.each([
    ["learn", "en", "The lira will rise."],
    ["fixed", "tr", "Lira yükselecek."],
    ["pages", "ar", "سيرتفع الدولار."],
    ["events", "ru", "Курс вырастет."],
  ] as const)("fails a prediction in a %s body (%s), draft or not, with file, line, language and phrase", (collection, lang, body) => {
    const meta = collection === "learn" ? { order: 1, sources: [OFFICIAL] } : collection === "events" ? eventMeta("2018-08-10") : {};
    const fm = collection === "learn" ? { title: "T", description: "D", ...DRAFT } : collection === "events" ? { title: "T", ...DRAFT } : DRAFT;
    const f = file(collection, "x", lang, fm, `First line.\n\n${body}`);
    const { errors } = auditContent(input([item(collection, "x", meta, [f])]));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(new RegExp(`^${collection}/x/${lang}\\.md:${f.bodyLine + 2}: \\[${lang}\\] body: editorial lint: prediction: "`));
  });

  it("lints titles, descriptions and correction notes with their file line", () => {
    const f = file("learn", "x", "en", { title: "Will the lira crash", description: "Prices will rise.", ...DRAFT, corrections: [{ id: "fix", note: "Good news" }] }, "Body.");
    const { errors } = auditContent(input([item("learn", "x", { order: 1, sources: [OFFICIAL] }, [f])]));
    expect(errors).toEqual([
      'learn/x/en.md:2: [en] title: editorial lint: hype word: "crash"',
      'learn/x/en.md:3: [en] description: editorial lint: prediction: "will rise"',
      'learn/x/en.md:6: [en] correction "fix": editorial lint: hype word: "good news"',
    ]);
  });

  it("lints Upcoming notes with the no-prediction lint (expectation phrases too)", () => {
    const f = file("upcoming", "n", "en", { title: "Rate decision", ...DRAFT }, "The bank is expected to hold its rate.");
    const { errors } = auditContent(input([item("upcoming", "n", { sources: [OFFICIAL] }, [f])]));
    expect(errors).toEqual(['upcoming/n/en.md:6: [en] body: no-prediction lint: expectation phrase: "expected to"']);
  });

  it.each([
    ["en", "The dollar will rise."],
    ["tr", "Dolar yükselecek."],
    ["ar", "سيرتفع الدولار."],
    ["ru", "Доллар вырастет."],
  ])("fails a prediction in a UI string (%s), naming the file, key and language", (lang, value) => {
    const { errors } = auditContent(input([], [{ lang, path: `src/i18n/${lang}.json`, messages: { "Home.title": value } }]));
    expect(errors).toEqual([expect.stringMatching(new RegExp(`^src/i18n/${lang}\\.json: Home\\.title \\[${lang}\\]: editorial lint: prediction: "`))]);
  });

  it("lints the Survey Marker strings for hype and predictions, never for expectation phrases", () => {
    expect(Object.keys(LINT_EXEMPTIONS.uiKeys).sort()).toEqual(["Outlook.surveyByDate", "Outlook.surveyYearEnd"]);
    // The attributed "expect" wording passes in every locale.
    const real = [
      ["en", "Professionals surveyed by TCMB expect {value} by year-end ({statistic}, {surveyMonth} survey)."],
      ["ar", "يتوقع المختصون الذين استطلع TCMB آراءهم {value} بنهاية العام ({statistic}، استطلاع شهر {surveyMonth})."],
      ["ru", "Специалисты, опрошенные TCMB, ожидают {value} к концу года ({statistic}, опрос за {surveyMonth})."],
    ];
    for (const [lang, value] of real) {
      expect(auditContent(input([], [{ lang: lang!, path: `${lang}.json`, messages: { "Outlook.surveyYearEnd": value } }])).errors).toEqual([]);
    }
    // A prediction inserted into an AR or RU survey key fails.
    const ar = { "Outlook.surveyYearEnd": "يتوقع المختصون أن {value}، وسيرتفع الدولار." };
    const ru = { "Outlook.surveyByDate": "Специалисты ожидают {value}, доллар вырастет." };
    expect(auditContent(input([], [{ lang: "ar", path: "ar.json", messages: ar }])).errors).toEqual([
      expect.stringMatching(/^ar\.json: Outlook\.surveyYearEnd \[ar\]: editorial lint: prediction: "/),
    ]);
    expect(auditContent(input([], [{ lang: "ru", path: "ru.json", messages: ru }])).errors).toEqual([
      'ru.json: Outlook.surveyByDate [ru]: editorial lint: prediction: "вырастет"',
    ]);
    // The same words in any key fail the same way.
    const en = { "Outlook.surveyYearEnd": "It is expected to reach {value}.", "Outlook.surveyNote": "It is expected to reach {value}." };
    expect(auditContent(input([], [{ lang: "en", path: "en.json", messages: en }])).errors).toEqual([
      'en.json: Outlook.surveyYearEnd [en]: editorial lint: prediction: "expected to reach"',
      'en.json: Outlook.surveyNote [en]: editorial lint: prediction: "expected to reach"',
    ]);
  });

  describe("quoted headline of a declared source (exemption ii)", () => {
    const lintBody = (body: string) =>
      auditContent(input([item("events", "e", eventMeta("2018-08-10"), [file("events", "e", "en", { title: "T", ...DRAFT }, body)])])).errors;

    it.each([
      `As one headline put it, ["Dollar will hit 40"](${NEWS.url}).`,
      `As one headline put it, [“Dollar will hit 40”](${NEWS.url}).`,
      `As one headline put it, [«Dollar will hit 40»](${NEWS.url}).`,
      `As one headline put it, [„Dollar will hit 40“](${NEWS.url}).`,
    ])("passes %s", (body) => {
      expect(lintBody(body)).toEqual([]);
    });

    it("fails the same text linked to a URL the Event does not declare", () => {
      expect(lintBody(`As one headline put it, ["Dollar will hit 40"](https://elsewhere.example/x).`)).toEqual([
        expect.stringContaining('prediction: "will hit"'),
      ]);
    });

    it("fails the same text unquoted, even linked to a declared source", () => {
      expect(lintBody(`As one headline put it, [Dollar will hit 40](${NEWS.url}).`)).toEqual([expect.stringContaining('prediction: "will hit"')]);
    });

    it("fails a quoted text outside the link", () => {
      expect(lintBody(`They wrote "Dollar will hit 40" in [a report](${NEWS.url}).`)).toEqual([expect.stringContaining('prediction: "will hit"')]);
    });

    it("fails a quoted text that is not in the declared source's title", () => {
      expect(lintBody(`As one headline put it, ["Lira will rise"](${NEWS.url}).`)).toEqual([expect.stringContaining('prediction: "will rise"')]);
    });

    it("fails a link text with more than one quoted span", () => {
      expect(lintBody(`See ["Dollar" will rise "40"](${NEWS.url}).`)).toEqual([expect.stringContaining('prediction: "will rise"')]);
      expect(lintBody(`See [“Dollar” will rise “40”](${NEWS.url}).`)).toEqual([expect.stringContaining('prediction: "will rise"')]);
    });

    it("matches the title case-insensitively with whitespace collapsed", () => {
      expect(lintBody(`See ["dollar   WILL hit\t40"](${NEWS.url}).`)).toEqual([]);
    });

    it("blankQuotedSourceLinks keeps line breaks and the link target", () => {
      expect(blankQuotedSourceLinks(`["a"](${NEWS.url})\nnext`, new Map([[NEWS.url, "A headline"]]))).toBe(`[   ](${NEWS.url})\nnext`);
    });
  });

  it("does not lint meta.yaml source titles or outlets (exemption i)", () => {
    // NEWS.title holds "will hit"; the Event is published and passes.
    expect(auditContent(input([event("e", "2018-08-10")])).errors).toEqual([]);
    expect(LINT_EXEMPTIONS.sourceFields).toEqual(["title", "outlet"]);
  });
});
