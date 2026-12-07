import { beforeEach, describe, expect, it, vi } from "vitest";

// Story 5.8: the one gate for every link to the Outlook pages, and the pointer line's pieces.

const state = vi.hoisted(() => ({ explanationLangs: [] as string[] }));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") {
      return state.explanationLangs.map((lang) => ({
        id: `outlook-explanation/${lang}`,
        data: { factChecked: true, languageReviewed: true },
        rendered: { html: "<p>x</p>" },
      }));
    }
    if (name === "fixedMeta") {
      return [{ id: "outlook-explanation", data: { required: false, requiresLegal: false, legalReviewed: false } }];
    }
    return [];
  },
}));

const { LIST_MARK, outlookPagesBuilt, outlookPointerParts, splitAtList } = await import("../../src/lib/outlook-links");

beforeEach(() => {
  state.explanationLangs = [];
});

describe("outlookPagesBuilt", () => {
  it("is false in both languages while the explanation resolves for neither", async () => {
    expect(await outlookPagesBuilt("tr")).toBe(false);
    expect(await outlookPagesBuilt("en")).toBe(false);
  });

  it("is true in both languages when both are reviewed", async () => {
    state.explanationLangs = ["tr", "en"];
    expect(await outlookPagesBuilt("tr")).toBe(true);
    expect(await outlookPagesBuilt("en")).toBe(true);
  });

  it("follows the translation fallback: EN only still builds the TR pages", async () => {
    state.explanationLangs = ["en"];
    expect(await outlookPagesBuilt("tr")).toBe(true);
    expect(await outlookPagesBuilt("en")).toBe(true);
  });

});

describe("outlookPointerParts", () => {
  const text = (parts: ReturnType<typeof outlookPointerParts>) => parts.map((p) => (p.type === "text" ? p.value : p.label)).join("");
  const hrefs = (parts: ReturnType<typeof outlookPointerParts>) => parts.flatMap((p) => (p.type === "link" ? [p.href] : []));

  it("EN: every outlook pair in registry order, the Basket by its label, no serial comma", () => {
    const parts = outlookPointerParts("en");
    expect(text(parts)).toBe("An Outlook is available for USD, EUR, GBP and the Lira Basket.");
    expect(hrefs(parts)).toEqual(["/en/outlook/usd/", "/en/outlook/eur/", "/en/outlook/gbp/", "/en/outlook/basket/"]);
    expect(parts[0]).toEqual({ type: "text", value: "An Outlook is available for " });
    expect(parts.at(-1)).toEqual({ type: "text", value: "." });
    expect(parts.filter((p) => p.type === "link").map((p) => (p.type === "link" ? p.code : ""))).toEqual(["USD", "EUR", "GBP", "BASKET"]);
  });

  it("TR: the Turkish template and conjunction", () => {
    const parts = outlookPointerParts("tr");
    expect(text(parts)).toBe("USD, EUR, GBP ve Lira Sepeti için Görünüm sayfası var.");
    expect(hrefs(parts)).toEqual(["/tr/outlook/usd/", "/tr/outlook/eur/", "/tr/outlook/gbp/", "/tr/outlook/basket/"]);
    expect(parts[0]?.type).toBe("link");
  });

  it("never has two text pieces in a row", () => {
    for (const lang of ["tr", "en"] as const) {
      const parts = outlookPointerParts(lang);
      parts.forEach((p, i) => {
        if (i > 0) expect(p.type === "text" && parts[i - 1]?.type === "text").toBe(false);
      });
    }
  });

  it("splitAtList throws, naming the key and language, unless {list} appears exactly once", () => {
    expect(splitAtList(`a ${LIST_MARK} b`, "en")).toEqual(["a ", " b"]);
    expect(() => splitAtList("no list here", "tr")).toThrow(/Currency\.outlookPointer.*\(tr\).*found 0/);
    expect(() => splitAtList(`${LIST_MARK} and ${LIST_MARK}`, "en")).toThrow(/Currency\.outlookPointer.*\(en\).*found 2/);
  });
});
