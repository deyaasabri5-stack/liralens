import { describe, expect, it } from "vitest";
import en from "../../src/i18n/en.json";
import tr from "../../src/i18n/tr.json";
import {
  buildPageItems,
  REQUIRED_NATIVE,
  requiredNativeErrors,
  trustPageCoverageErrors,
  type RawPageText,
} from "../../src/lib/content/page-items";
import { FOOTER_ORDER, footerLinks } from "../../src/lib/footer-links";
import { PREF_KEYS } from "../../src/lib/prefs";
import { PROCESSORS } from "../../src/lib/processors";
import { storageLabelKey, storageRows } from "../../src/lib/storage-disclosure";

// Story 3.2: the Privacy page's rules and registries.

type Meta = { requiresLegal: boolean; legalReviewed: boolean };
const LEGAL_OK: Meta = { requiresLegal: true, legalReviewed: true };
const text = (id: string, lang: string, published: boolean): RawPageText => ({
  id: `${id}/${lang}`,
  data: { factChecked: published, languageReviewed: published },
  body: `${lang} body`,
  rendered: { html: `<p>${lang}</p>` },
});
const itemsOf = (meta: Meta, ...texts: RawPageText[]) =>
  new Map(buildPageItems([{ id: "privacy", data: meta }], texts).map((p) => [p.id, p.item]));

describe("requiredNativeErrors() (D2: Privacy always needs a native TR text)", () => {
  it("requires TR for Privacy", () => {
    expect(REQUIRED_NATIVE).toEqual({ privacy: ["tr"] });
  });

  it("passes when TR is published, alone or with EN", () => {
    expect(requiredNativeErrors(itemsOf(LEGAL_OK, text("privacy", "tr", true)))).toEqual([]);
    expect(requiredNativeErrors(itemsOf(LEGAL_OK, text("privacy", "tr", true), text("privacy", "en", true)))).toEqual([]);
  });

  it("passes when nothing is published (the coverage rule reports that) or the page is absent", () => {
    expect(requiredNativeErrors(itemsOf(LEGAL_OK, text("privacy", "tr", false), text("privacy", "en", false)))).toEqual([]);
    expect(requiredNativeErrors(itemsOf({ requiresLegal: true, legalReviewed: false }, text("privacy", "tr", true), text("privacy", "en", true)))).toEqual([]);
    expect(requiredNativeErrors(new Map())).toEqual([]);
  });

  it("fails, naming privacy/tr, when EN is published but TR is not", () => {
    for (const texts of [[text("privacy", "en", true)], [text("privacy", "en", true), text("privacy", "tr", false)]]) {
      expect(requiredNativeErrors(itemsOf(LEGAL_OK, ...texts))).toEqual([
        'trust page "privacy" is published in [en] but not natively in "tr", which it always needs (src/content/pages/privacy/tr.md: needs factChecked and languageReviewed)',
      ]);
    }
  });
});

describe("coverage with Privacy", () => {
  const about = buildPageItems([{ id: "about", data: { requiresLegal: false, legalReviewed: false } }], [text("about", "tr", true)]);

  it("reports Privacy for every locale while it is unpublished or not legal-reviewed", () => {
    for (const [meta, published] of [
      [LEGAL_OK, false],
      [{ requiresLegal: true, legalReviewed: false }, true],
    ] as const) {
      const items = new Map([...itemsOf(meta, text("privacy", "tr", published)), ...about.map((p) => [p.id, p.item] as const)]);
      expect(trustPageCoverageErrors(items, ["tr", "en"], ["about", "privacy"])).toEqual([
        expect.stringContaining('trust page "privacy" has no published text for "tr"'),
        expect.stringContaining('trust page "privacy" has no published text for "en"'),
      ]);
    }
  });

  it("passes with TR published and legal-reviewed (EN falls back)", () => {
    const items = new Map([...itemsOf(LEGAL_OK, text("privacy", "tr", true)), ...about.map((p) => [p.id, p.item] as const)]);
    expect(trustPageCoverageErrors(items, ["tr", "en"], ["about", "privacy"])).toEqual([]);
  });
});

describe("device storage list (D6)", () => {
  it("has one row per PREF_KEYS entry, in order, with its key", () => {
    expect(storageRows().map((r) => [r.name, r.key])).toEqual(Object.entries(PREF_KEYS));
  });

  it("has a non-empty TR and EN label for every PREF_KEYS key", () => {
    for (const name of Object.keys(PREF_KEYS) as (keyof typeof PREF_KEYS)[]) {
      const key = storageLabelKey(name);
      expect(key).toMatch(/^Privacy\.storage[A-Z]/);
      expect((en as Record<string, string>)[key]?.trim(), `en.json ${key}`).toBeTruthy();
      expect((tr as Record<string, string>)[key]?.trim(), `tr.json ${key}`).toBeTruthy();
    }
    expect(storageLabelKey("langNoticeDismissed")).toBe("Privacy.storageLangNoticeDismissed");
  });
});

describe("processors registry (D5)", () => {
  it("lists Cloudflare and Umami Cloud", () => {
    expect(PROCESSORS.map((p) => p.id)).toEqual(["cloudflare", "umami"]);
    expect(new Set(PROCESSORS.map((p) => p.id)).size).toBe(PROCESSORS.length);
  });

  it("has https policy URLs, a sourceAccessed date and labels in both languages", () => {
    for (const p of PROCESSORS) {
      expect(new URL(p.policyUrl).protocol, p.id).toBe("https:");
      expect(p.sourceAccessed, p.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(p.name.trim(), p.id).not.toBe("");
      for (const key of [p.role, p.countries]) {
        expect(en[key].trim(), `en.json ${key}`).not.toBe("");
        expect(tr[key].trim(), `tr.json ${key}`).not.toBe("");
      }
    }
    expect(PROCESSORS.map((p) => p.policyUrl)).toEqual(["https://www.cloudflare.com/privacypolicy/", "https://umami.is/privacy"]);
  });
});

describe("footer with Privacy", () => {
  it("puts Privacy right after About & contact", () => {
    expect(FOOTER_ORDER.indexOf("privacy")).toBe(FOOTER_ORDER.indexOf("about") + 1);
    expect(footerLinks("tr", () => true).map((l) => l.id)).toEqual(["sources", "about", "privacy", "terms"]);
  });
});
