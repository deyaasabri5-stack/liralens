import { readFileSync } from "node:fs";
import { satteri } from "@astrojs/markdown-satteri";
import { describe, expect, it } from "vitest";
import {
  AMOUNT_DECIMALS,
  RATE_DECIMALS,
  formatExactNumber,
  formatRateDate,
  formatTimeOfDay,
  formatWholeNumber,
  formatWholePercent,
} from "../../src/i18n/format";
import { t } from "../../src/i18n/t";
import { PUBLISH_CUTOFF, STALE_AFTER_MISSED_DAYS } from "../../src/lib/analytics/freshness";
import { LARGE_MOVE_PERCENTILE, MIN_CHANGES } from "../../src/lib/analytics/largeMoves";
import { LIRA_INDEX_BASE, LIRA_INDEX_BASE_DATE } from "../../src/lib/analytics/liraIndex";
import {
  CALCULATION_PLACEHOLDERS,
  TABLE_MARKERS,
  calculationSegments,
  calculationVars,
  ecbBackupKind,
  ecbRows,
  escapeHtml,
  pegRows,
} from "../../src/lib/calculations-view";
import { quotedCurrencies } from "../../src/lib/currencies";
import { FIRST_DATE, VALUE_DECIMALS } from "../../src/lib/data/constants";

// Story 3.5: the "How the numbers are calculated" view logic (placeholders, table markers, rows).

const VARS = { a: "A & <b>", b: "B" };

describe("calculationSegments()", () => {
  it("fills placeholders (HTML-escaped) and splits at the two marker paragraphs, in their order", () => {
    const html = "<h3>One</h3><p>x {a} y</p>\n<p>{pegTable}</p>\n<p>{b}</p><p>{ecbTable}</p>\n<p>end</p>";
    expect(calculationSegments(html, VARS, "t")).toEqual([
      { kind: "html", html: "<h3>One</h3><p>x A &amp; &lt;b&gt; y</p>\n" },
      { kind: "table", table: "pegTable" },
      { kind: "html", html: "\n<p>B</p>" },
      { kind: "table", table: "ecbTable" },
      { kind: "html", html: "\n<p>end</p>" },
    ]);
  });

  it("drops empty prose pieces (markers first, last or next to each other)", () => {
    expect(calculationSegments("<p>{ecbTable}</p>\n<p>{pegTable}</p>", VARS, "t")).toEqual([
      { kind: "table", table: "ecbTable" },
      { kind: "table", table: "pegTable" },
    ]);
  });

  it("throws, naming the text, on an unknown placeholder", () => {
    expect(() => calculationSegments("<p>{foo}</p><p>{pegTable}</p><p>{ecbTable}</p>", VARS, "calc/en")).toThrow(
      "calc/en: unknown placeholder {foo}",
    );
  });

  it("throws on a missing, repeated or inline table marker", () => {
    expect(() => calculationSegments("<p>{pegTable}</p>", VARS, "calc/en")).toThrow("calc/en: the table marker {ecbTable} is missing");
    expect(() => calculationSegments("<p>{pegTable}</p><p>{ecbTable}</p><p>{pegTable}</p>", VARS, "calc/en")).toThrow(
      "calc/en: the table marker {pegTable} appears 2 times",
    );
    expect(() => calculationSegments("<p>See {pegTable}</p><p>{ecbTable}</p>", VARS, "calc/en")).toThrow(
      "calc/en: the table marker {pegTable} is missing",
    );
    expect(() => calculationSegments("<p>{pegTable}</p><p>{ecbTable}</p><p>and {ecbTable} again</p>", VARS, "calc/en")).toThrow(
      '"{ecbTable}" is left over',
    );
  });

  it("throws on any brace left over", () => {
    expect(() => calculationSegments("<p>{pegTable}</p><p>{ecbTable}</p><p>{ not a placeholder }</p>", VARS, "calc/en")).toThrow(
      'calc/en: "{ not a placeholder }" is left over',
    );
    expect(() => calculationSegments("<p>{pegTable}</p><p>{ecbTable}</p><p>a } b</p>", VARS, "calc/en")).toThrow('"}" is left over');
  });

  it("escapeHtml escapes the five HTML characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

describe("calculationVars()", () => {
  it("every placeholder is its constant, formatted for the language", () => {
    for (const lang of ["tr", "en"] as const) {
      const vars = calculationVars(lang, { pegCaption: "PEG" });
      expect(Object.keys(vars).sort()).toEqual([...CALCULATION_PLACEHOLDERS].sort());
      expect(vars).toEqual({
        firstDate: formatRateDate(FIRST_DATE, lang),
        storedDecimals: formatWholeNumber(VALUE_DECIMALS, lang),
        rateDecimals: formatWholeNumber(RATE_DECIMALS, lang),
        amountDecimals: formatWholeNumber(AMOUNT_DECIMALS, lang),
        publishCutoff: formatTimeOfDay(PUBLISH_CUTOFF, lang),
        staleAfterMissedDays: formatWholeNumber(STALE_AFTER_MISSED_DAYS, lang),
        largeMovePercentile: formatWholePercent(LARGE_MOVE_PERCENTILE, lang),
        minChanges: formatWholeNumber(MIN_CHANGES, lang),
        pegCaption: "PEG",
        noExplanation: t(lang, "Chart.noExplanation"),
        liraIndexBase: formatWholeNumber(LIRA_INDEX_BASE, lang),
        liraIndexBaseDate: formatRateDate(LIRA_INDEX_BASE_DATE, lang),
      });
    }
  });

  it("today's values", () => {
    expect(calculationVars("en", { pegCaption: "" })).toMatchObject({
      firstDate: "1 Jan 2005",
      storedDecimals: "6",
      rateDecimals: "4",
      amountDecimals: "2",
      publishCutoff: "16:30",
      staleAfterMissedDays: "2",
      largeMovePercentile: "95%",
      minChanges: "20",
    });
    expect(calculationVars("tr", { pegCaption: "" })).toMatchObject({ firstDate: "1 Ocak 2005", largeMovePercentile: "%95" });
  });
});

describe("table rows from the registry", () => {
  it("one peg row per pegged Launch Currency: formula, exact value, verifiedOn or 'not confirmed yet'", () => {
    for (const lang of ["tr", "en"] as const) {
      const pegged = quotedCurrencies().filter((c) => c.peg !== null);
      expect(pegged.length).toBeGreaterThan(0);
      expect(pegRows(lang)).toEqual(
        pegged.map((c) => {
          const value = formatExactNumber(c.peg!.per, lang);
          return {
            code: c.code,
            formula: `${c.peg!.base}/TRY ÷ ${value}`,
            value,
            verifiedOn: c.peg!.verifiedOn,
            verifiedText: c.peg!.verifiedOn === null ? t(lang, "Sources.pegNotConfirmed") : formatRateDate(c.peg!.verifiedOn, lang),
          };
        }),
      );
    }
    // Today: OMR's peg is not confirmed, and its four decimals are not rounded away.
    const omr = pegRows("en").find((r) => r.code === "OMR")!;
    expect(omr).toMatchObject({ value: "0.3845", formula: "USD/TRY ÷ 0.3845", verifiedOn: null, verifiedText: "Not confirmed yet" });
    expect(pegRows("tr").find((r) => r.code === "JOD")).toMatchObject({ value: "0,709", verifiedText: "30 Kasım 2026" });
  });

  it("one ECB row per Launch Currency, from ecbFallback and peg", () => {
    expect(ecbRows("en").map((r) => r.code)).toEqual(quotedCurrencies().map((c) => c.code));
    const text = {
      direct: "ECB euro rate",
      derived: "Calculated from ECB rates through the euro",
      derivedPeg: "Calculated from the ECB-based USD/TRY and the peg",
      none: "No backup: goes out of date",
    };
    for (const [i, c] of quotedCurrencies().entries()) {
      const kind: keyof typeof text = c.ecbFallback === "derived" ? (c.peg === null ? "derived" : "derivedPeg") : c.ecbFallback;
      expect(ecbRows("en")[i]).toEqual({ code: c.code, kind, text: text[kind] });
      const key = { direct: "Sources.ecbDirect", derived: "Sources.ecbDerived", derivedPeg: "Sources.ecbDerivedPeg", none: "Sources.ecbNone" } as const;
      expect(ecbRows("tr")[i]!.text).toBe(t("tr", key[kind]));
    }
    expect(ecbBackupKind({ ecbFallback: "derived", peg: { base: "USD", per: 1, verifiedOn: null } })).toBe("derivedPeg");
    expect(ecbBackupKind({ ecbFallback: "none", peg: null })).toBe("none");
  });
});

describe("src/content/fixed/sources-calculations (the real texts)", () => {
  const read = (f: string) => readFileSync(new URL(`../../src/content/fixed/sources-calculations/${f}`, import.meta.url), "utf8");
  const KNOWN = new Set<string>([...CALCULATION_PLACEHOLDERS, ...TABLE_MARKERS]);

  it("is optional", () => {
    expect(read("meta.yaml")).toMatch(/^required: false$/m);
  });

  for (const lang of ["tr", "en"]) {
    it(`${lang}.md: published (fact-check of 2026-12-08), no digits, no "!", each table marker once as its own paragraph, only known placeholders`, () => {
      const file = read(`${lang}.md`);
      expect(file).toMatch(/factChecked: true\nlanguageReviewed: true/);
      const body = file.split(/^---$/m).slice(2).join("---");
      expect(body).not.toMatch(/[0-9]/);
      expect(body).not.toContain("!");
      for (const marker of TABLE_MARKERS) expect(body.match(new RegExp(`^\\{${marker}\\}$`, "gm"))).toHaveLength(1);
      const used = [...body.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]!);
      expect(used.filter((name) => !KNOWN.has(name))).toEqual([]);
      expect(new Set(used)).toEqual(KNOWN);
      // Five subsections: Rates and Rate Dates; Derived Rates; out of date (incl. ECB backup); Large Moves;
      // the lira strength index (follow-up of 2026-12-08).
      expect(body.match(/^### /gm)).toHaveLength(5);
      expect(body).not.toMatch(/^#{1,2} /m);
      expect(body).not.toMatch(/outlook|coming soon|yakında/i);
    });
  }

  it("en.md states the method facts", () => {
    const en = read("en.md");
    for (const fact of [
      "TCMB indicative forex buying rate for its Rate Date",
      "never the time you opened the page",
      "Every currency that TCMB publishes, including USD/TRY, EUR/TRY and GBP/TRY, comes directly from TCMB EVDS. These are not Derived Rates, even when the currency is pegged to the US dollar.",
      "A few currencies that TCMB does not publish are pegged",
      "the date of the TCMB bulletin that published the rate",
      "A currency that TCMB began to publish later starts with its first TCMB bulletin.",
      "No change is shown when the two Rates come from different sources.",
      "X/TRY ÷ Y/TRY",
      "Weekends and holidays have no Rate",
      "previous published Rate Date",
      "not a holiday in that source's own calendar",
      "after {publishCutoff} Istanbul time",
      "TARGET calendar",
      "its data replaces the ECB data",
      "{staleAfterMissedDays} or more publishing days of the source in use",
      "the one with the latest Rate Date",
      "larger than {largeMovePercentile} of that pair's counted daily changes since {firstDate}",
      "only when both days are TCMB EVDS data",
      "until it has {minChanges} counted changes",
      "recomputed as new data arrive",
      "same Rate Date and is either lira-wide or names that pair",
      "{noExplanation} It never guesses a reason.",
      "except on the days filled from the ECB backup",
      "stored rounded to {storedDecimals} decimal places",
      "rounded further only when they are shown",
      "covers the new Turkish lira from {firstDate}",
      "takes the Rate Date and the source of the USD/TRY Rate it is calculated from",
      "not confirmed yet in the table is still used",
    ]) {
      expect(en).toContain(fact);
    }
  });
});

describe("the real drafts through Astro's own Markdown pipeline", () => {
  // Astro's default `markdown.processor` is satteri() (astro.config.mjs sets no markdown options), so
  // this renders the bodies exactly as the content collection does at build time.
  for (const lang of ["tr", "en"] as const) {
    it(`${lang}.md: renders, both table markers are found as their own paragraphs, every placeholder fills`, async () => {
      const file = readFileSync(new URL(`../../src/content/fixed/sources-calculations/${lang}.md`, import.meta.url), "utf8");
      const body = file.split(/^---$/m).slice(2).join("---");
      const { code } = await (await satteri().createRenderer({})).render(body);
      const segments = calculationSegments(code, calculationVars(lang, { pegCaption: "PEG" }), `${lang}.md`);
      expect(segments.filter((s) => s.kind === "table").map((s) => s.kind === "table" && s.table)).toEqual(["pegTable", "ecbTable"]);
      expect(segments.filter((s) => s.kind === "html")).toHaveLength(3);
      expect(code.match(/<h3[ >]/g)).toHaveLength(5);
    });
  }
});
