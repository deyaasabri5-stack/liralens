import { describe, expect, it } from "vitest";
import { FSI, PDI, isolate, isolateFor, listSeparator } from "../../src/i18n/bidi";

describe("bidi isolation (Story 7.6, D1)", () => {
  it("wraps in FSI…PDI", () => {
    expect(isolate("USD/TRY")).toBe(`${FSI}USD/TRY${PDI}`);
  });

  it("is idempotent", () => {
    expect(isolate(isolate("x"))).toBe(`${FSI}x${PDI}`);
  });

  it("wraps a string made of two separate isolates as a whole", () => {
    const two = `${isolate("a")} ${isolate("b")}`;
    expect(isolate(two)).toBe(`${FSI}${two}${PDI}`);
  });

  it("leaves the empty string alone", () => {
    expect(isolate("")).toBe("");
  });

  it("isolates only in Arabic", () => {
    expect(isolateFor("ar", "+2.1%")).toBe(`${FSI}+2.1%${PDI}`);
    for (const lang of ["tr", "en", "ru"]) expect(isolateFor(lang, "+2.1%")).toBe("+2.1%");
  });

  it("uses the Arabic comma as list separator in Arabic", () => {
    expect(listSeparator("ar")).toBe("، ");
    expect(listSeparator("ru")).toBe(", ");
    expect(listSeparator("en")).toBe(", ");
  });
});
