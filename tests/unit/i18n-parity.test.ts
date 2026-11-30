import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import en from "../../src/i18n/en.json";
import tr from "../../src/i18n/tr.json";
import { assertKeyParity, keyParityErrors } from "../../src/i18n/t";

describe("i18n key parity", () => {
  it.each(siteConfig.locales.enabled)("src/i18n/%s.json matches en.json", (lang) => {
    let dict: Record<string, string> | undefined;
    try {
      dict = JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));
    } catch {
      dict = undefined;
    }
    expect(keyParityErrors(en, { [lang]: dict })).toEqual([]);
  });

  it("assertKeyParity passes for the enabled locales", () => {
    expect(() => assertKeyParity()).not.toThrow();
  });

  it("uses {ComponentName}.{term} keys", () => {
    for (const key of Object.keys(en)) expect(key).toMatch(/^[A-Z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/);
  });

  it("fails naming the key when tr.json lacks one", () => {
    const { ["Placeholder.comingSoon"]: _dropped, ...broken } = tr;
    expect(keyParityErrors(en, { tr: broken })).toEqual(['tr.json is missing key "Placeholder.comingSoon"']);
    expect(() => assertKeyParity(en, { tr: broken })).toThrow(/tr\.json is missing key "Placeholder\.comingSoon"/);
  });

  it("fails naming an extra key en.json lacks", () => {
    expect(keyParityErrors(en, { tr: { ...tr, "Extra.key": "x" } })).toEqual([
      'tr.json has key "Extra.key" that en.json lacks',
    ]);
  });

  it("fails on an empty label and on a missing dictionary", () => {
    expect(keyParityErrors(en, { tr: { ...tr, "Site.name": " " } })).toEqual(['tr.json key "Site.name" is empty']);
    expect(keyParityErrors(en, { ar: undefined })).toEqual(["ar: no src/i18n/ar.json dictionary"]);
  });
});
