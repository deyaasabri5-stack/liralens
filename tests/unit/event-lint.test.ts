import { describe, expect, it } from "vitest";
import { lintEventText } from "../../src/lib/content/editorial-lint";

// Editorial lint for Event texts (Story 2.4).

const rules = (text: string, lang: string) => lintEventText(text, lang).map((h) => h.rule);

describe("lintEventText()", () => {
  it("passes calm, neutral text and a one-line quote", () => {
    expect(lintEventText("The lira fell 3% against the dollar ([x](#src-a)).\n\n> One line.\n", "en")).toEqual([]);
    expect(lintEventText("Lira dolar karşısında değer kaybetti.", "tr")).toEqual([]);
  });

  it.each<[string, string, string, RegExp]>([
    ["![", "See ![a](https://x.org/a.png)", "en", /image \(Markdown/],
    ["<img", 'See <IMG src="a.png">', "en", /HTML <img/],
    ["<blockquote", "<blockquote>x</blockquote>", "en", /blockquote/],
    ["2-line > quote", "> one\n> two", "en", /2 or more lines/],
    ["!", "It moved!", "en", /exclamation/],
    ["soared", "The lira Soared.", "en", /hype/],
    ["free-fall", "a free-fall", "en", /hype/],
    ["rocketed", "rates rocketed", "en", /hype/],
    ["çöktü", "Lira ÇÖKTÜ.", "tr", /hype/],
    ["dibe vurdu", "Lira dibe  vurdu.", "tr", /hype/],
    ...["çöküyor", "çökmüş", "patlıyor", "patlamış", "çakılıyor", "çakılmış", "fırlıyor", "fırlamış", "eriyor", "erimiş", "uçuyor", "uçmuş"].map(
      (w): [string, string, string, RegExp] => [w, `Lira ${w}.`, "tr", /hype/],
    ),
    ["çöktü in NFD", "Lira çöktü.".normalize("NFD"), "tr", /hype/],
    ["will rise", "It Will rise.", "en", /prediction/],
    ["expected to reach", "is expected to reach 40", "en", /prediction/],
    ["yükselecek", "Kur yükselecek.", "tr", /prediction/],
    ["ulaşması bekleniyor", "40'a ulaşması bekleniyor", "tr", /prediction/],
  ])("fails %s", (_name, text, lang, rule) => {
    expect(rules(text, lang).join(" | ")).toMatch(rule);
  });

  it("reports an image once, not also as an exclamation mark, and ignores <!-- comments", () => {
    expect(rules("See ![a](https://x.org/a.png)", "en")).toEqual(["image (Markdown ![)"]);
    expect(lintEventText("<!-- note -->", "en")).toEqual([]);
  });

  it("matches only at a word start, and only the file's language", () => {
    expect(lintEventText("a microcrash", "en")).toEqual([]);
    expect(lintEventText("The lira soared.", "tr")).toEqual([]);
    expect(lintEventText("Lira çöktü.", "en")).toEqual([]);
  });

  it("uses Turkish casing for TR (İ/I)", () => {
    expect(rules("REKOR KIRDI", "tr")).toContain("hype word");
  });
});
