import { readFileSync } from "node:fs";
import { satteri } from "@astrojs/markdown-satteri";
import { describe, expect, it } from "vitest";
import { TARGET_DAYS } from "../../pipeline/marker-alerts";
import { formatWholeNumber } from "../../src/i18n/format";
import { t } from "../../src/i18n/t";
import { MARKER_TARGET_DAYS } from "../../src/lib/data/constants";
import { EDITORIAL_PLACEHOLDERS, editorialHtml, editorialVars } from "../../src/lib/editorial-view";
import { assertNoBraces, escapeHtml, fillPlaceholders, replacePlaceholders } from "../../src/lib/fill-placeholders";

// Story 3.6: the Sources & Method "Editorial rules" and "Corrections" view logic and real drafts.

describe("fillPlaceholders()", () => {
  const VARS = { a: "A & <b>", b: "B" };

  it("fills every placeholder, HTML-escaped", () => {
    expect(fillPlaceholders("<p>x {a} y {b}</p>", VARS, "t")).toBe("<p>x A &amp; &lt;b&gt; y B</p>");
    expect(fillPlaceholders("<p>none</p>", {}, "t")).toBe("<p>none</p>");
  });

  it("throws, naming the text, on an unknown placeholder", () => {
    expect(() => fillPlaceholders("<p>{foo}</p>", VARS, "sources-editorial/en")).toThrow("sources-editorial/en: unknown placeholder {foo}");
  });

  it("throws on any brace left over", () => {
    expect(() => fillPlaceholders("<p>{a b}</p>", VARS, "t")).toThrow('t: "{a b}" is left over');
    expect(() => fillPlaceholders("<p>x }</p>", VARS, "t")).toThrow('t: "}" is left over');
    expect(() => fillPlaceholders("<p>{</p>", VARS, "t")).toThrow("is left over");
  });

  it("replacePlaceholders keeps the named placeholders; assertNoBraces then catches them", () => {
    const kept = replacePlaceholders("<p>{a}</p><p>{keep}</p>", VARS, "t", ["keep"]);
    expect(kept).toBe("<p>A &amp; &lt;b&gt;</p><p>{keep}</p>");
    expect(() => assertNoBraces(kept, "t")).toThrow('t: "{keep}" is left over');
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});

describe("editorialVars()", () => {
  it("every placeholder is its constant or label, in the language", () => {
    for (const lang of ["tr", "en"] as const) {
      expect(editorialVars(lang)).toEqual({
        markerTargetDays: formatWholeNumber(MARKER_TARGET_DAYS, lang),
        noExplanation: t(lang, "Chart.noExplanation"),
        causeUnclear: t(lang, "Events.causeUnclear"),
        reportError: t(lang, "ReportError.label"),
      });
    }
    expect(Object.keys(editorialVars("en")).sort()).toEqual([...EDITORIAL_PLACEHOLDERS].sort());
  });

  it("the pipeline's marker alerts use the same 7-day target", () => {
    expect(MARKER_TARGET_DAYS).toBe(7);
    expect(TARGET_DAYS).toBe(MARKER_TARGET_DAYS);
    expect(editorialVars("en").markerTargetDays).toBe("7");
  });

  it("editorialHtml names the file on an unknown placeholder", () => {
    expect(() => editorialHtml("sources-corrections", "<p>{foo}</p>", "tr")).toThrow(
      "src/content/fixed/sources-corrections/tr.md: unknown placeholder {foo}",
    );
  });
});

for (const id of ["sources-editorial", "sources-corrections"] as const) {
  describe(`src/content/fixed/${id} (the real texts)`, () => {
    const read = (f: string) => readFileSync(new URL(`../../src/content/fixed/${id}/${f}`, import.meta.url), "utf8");
    const body = (lang: string) => read(`${lang}.md`).split(/^---$/m).slice(2).join("---");

    it("is optional", () => {
      expect(read("meta.yaml")).toMatch(/^required: false$/m);
    });

    for (const lang of ["tr", "en"] as const) {
      it(`${lang}.md: published (fact-check of 2026-12-08), no digits, no "!", only known placeholders, no headings, nothing unbuilt`, () => {
        expect(read(`${lang}.md`)).toMatch(/factChecked: true\nlanguageReviewed: true/);
        const text = body(lang);
        expect(text.trim()).not.toBe("");
        expect(text).not.toMatch(/[0-9]/);
        expect(text).not.toContain("!");
        expect(text).not.toMatch(/^#/m);
        const used = [...text.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]!);
        expect(used.filter((name) => !(EDITORIAL_PLACEHOLDERS as readonly string[]).includes(name))).toEqual([]);
        expect(text).not.toMatch(/outlook|coming soon|yakında|https?:/i);
        // The link's label comes only from `{reportError}` (Story 3.7).
        expect(text).not.toMatch(/Report an error|Hata bildir/);
      });

      it.runIf(id === "sources-corrections")(`${lang}.md describes the dated correction note under the title, newest first (Story 3.8)`, () => {
        const text = body(lang);
        if (lang === "en") {
          expect(text).toContain('A dated note under its title says what changed, for example "Corrected on …: …". The newest note comes first.');
        } else {
          expect(text).toContain('Başlığın altındaki tarihli bir not neyin değiştiğini belirtir, örneğin "… tarihinde düzeltildi: …". En yeni not en üstte yer alır.');
        }
      });

      it(`${lang}.md renders through Astro's own Markdown pipeline and every placeholder fills`, async () => {
        const { code } = await (await satteri().createRenderer({})).render(body(lang));
        const html = editorialHtml(id, code, lang);
        expect(html).toContain("<p>");
        expect(html).not.toMatch(/[{}]/);
      });
    }
  });
}

describe("the editorial rules state the facts (EN text)", () => {
  const en = readFileSync(new URL("../../src/content/fixed/sources-editorial/en.md", import.meta.url), "utf8");
  const tr = readFileSync(new URL("../../src/content/fixed/sources-editorial/tr.md", import.meta.url), "utf8");

  it("uses its placeholders in TR and EN", () => {
    for (const text of [en, tr]) for (const name of ["markerTargetDays", "noExplanation", "causeUnclear"]) expect(text).toContain(`{${name}}`);
  });

  it("covers original wording, sources, the review gate, tone, cause unclear and the marker target", () => {
    for (const fact of [
      "written in Lira Lens's own words",
      "never republishes the text or images of an article, and never uses an article's headline as its own",
      "only as a link with its title",
      "The official source, such as TCMB, TÜİK or the institution itself, is listed first",
      "main Event Source",
      "never opinion columns",
      "A text is Fact-Checked when every fact in it has been checked against its source and every source has been opened",
      "AI may help draft a text and check its facts, and the builder approves each text before it appears",
      "An Event Summary appears only once it is Fact-Checked",
      "Large Moves of the Lira Basket are not included.",
      "A language version is Language-Reviewed once that review is done",
      "calm and neutral",
      "no predictions",
      'It is marked "{causeUnclear}"',
      "instead of guessing a reason",
      "When a Large Move has no Event Marker, the site says: {noExplanation}",
      "The working rule is that each new TCMB rate decision, TÜİK CPI release and Large Move gets a Fact-Checked Event Marker within {markerTargetDays} calendar days",
    ]) {
      expect(en).toContain(fact);
    }
    // Fact-Checked and Language-Reviewed are defined before any other use.
    const body = en.split(/^---$/m).slice(2).join("---");
    expect(body.indexOf("Fact-Checked")).toBe(body.indexOf("A text is Fact-Checked when") + "A text is ".length);
    expect(body.indexOf("Language-Reviewed")).toBe(body.indexOf("A language version is Language-Reviewed") + "A language version is ".length);
  });

  it("the corrections policy covers reporting, checking, the kept address, re-review and Rate data", () => {
    const c = readFileSync(new URL("../../src/content/fixed/sources-corrections/en.md", import.meta.url), "utf8");
    // It does not lean on terms defined only in the editorial rules (that section may be absent).
    for (const id of ["en", "tr"]) {
      // The body only: the frontmatter's review record may name the fact check.
      const text = readFileSync(new URL(`../../src/content/fixed/sources-corrections/${id}.md`, import.meta.url), "utf8").split(/^---$/m).slice(2).join("---");
      expect(text).not.toMatch(/Fact-Checked|Language-Reviewed|Doğruluğu Kontrol|Dili Gözden/i);
    }
    for (const fact of [
      "Anyone can report an error",
      'Use the "{reportError}" link near the bottom of the Home page, a Rate page or an Event Summary',
      "contact address at the foot of every page",
      "The link opens an e-mail that already holds the page address; say which fact you mean.",
      "checks each report against the official source",
      "it keeps its address",
      "A dated note under its title says what changed",
      "The newest note comes first.",
      "its facts and sources are checked again, and the wording of each language is reviewed again",
      "When a published text is corrected",
      "taking the data again from its Data Source",
      "never edited by hand",
    ]) {
      expect(c).toContain(fact);
    }
  });
});

describe("the corrections policy names the Report an error link (Story 3.7)", () => {
  for (const lang of ["tr", "en"] as const) {
    it(`${lang}: {reportError} is filled with the link's own label`, async () => {
      const file = readFileSync(new URL(`../../src/content/fixed/sources-corrections/${lang}.md`, import.meta.url), "utf8");
      const text = file.split(/^---$/m).slice(2).join("---");
      expect(text).toContain('"{reportError}"');
      const { code } = await (await satteri().createRenderer({})).render(text);
      const html = editorialHtml("sources-corrections", code, lang);
      expect(html).toContain(t(lang, "ReportError.label"));
      expect(editorialVars(lang).reportError).toBe(lang === "en" ? "Report an error" : "Hata bildir");
    });
  }
});
