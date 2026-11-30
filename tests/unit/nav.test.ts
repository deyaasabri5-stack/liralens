import { describe, expect, it } from "vitest";
import en from "../../src/i18n/en.json";
import tr from "../../src/i18n/tr.json";
import { NAV_ITEMS, navItems, normalizePath } from "../../src/lib/nav";
import { homePath } from "../../src/lib/routes";

describe("navItems", () => {
  it("has Home only for now, with its address from routes.ts", () => {
    expect(NAV_ITEMS.map((i) => i.id)).toEqual(["home"]);
    expect(navItems("tr").map((i) => i.href)).toEqual([homePath("tr")]);
    expect(navItems("en").map((i) => i.href)).toEqual([homePath("en")]);
  });

  it("marks the item whose path is the current path, with or without a trailing slash", () => {
    expect(navItems("en", "/en/")[0]!.current).toBe(true);
    expect(navItems("en", "/en")[0]!.current).toBe(true);
    expect(navItems("en", "/en/index.html")[0]!.current).toBe(true);
    expect(navItems("tr", "/tr")[0]!.current).toBe(true);
  });

  it("marks nothing on other pages, other languages or without a current path", () => {
    expect(navItems("en", "/tr/")[0]!.current).toBe(false);
    expect(navItems("tr", "/")[0]!.current).toBe(false);
    expect(navItems("tr", "/404.html")[0]!.current).toBe(false);
    expect(navItems("en", "/en/currencies/")[0]!.current).toBe(false);
    expect(navItems("en")[0]!.current).toBe(false);
  });

  it.each(NAV_ITEMS.map((i) => [i.id, i.labelKey] as const))("item %s has label key %s in every dictionary", (_id, key) => {
    expect(Object.hasOwn(en, key)).toBe(true);
    expect(Object.hasOwn(tr, key)).toBe(true);
  });

  it("has unique ids", () => {
    expect(new Set(NAV_ITEMS.map((i) => i.id)).size).toBe(NAV_ITEMS.length);
  });
});

describe("normalizePath", () => {
  it("adds one trailing slash and drops index.html, query and hash", () => {
    expect(normalizePath("/en")).toBe("/en/");
    expect(normalizePath("/en/")).toBe("/en/");
    expect(normalizePath("/en/index.html")).toBe("/en/");
    expect(normalizePath("/en/?x=1#y")).toBe("/en/");
    expect(normalizePath("/")).toBe("/");
  });
});
