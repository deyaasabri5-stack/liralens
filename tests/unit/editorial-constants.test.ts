import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// Story 3.6 AC: a changed MARKER_TARGET_DAYS shows in the rendered editorial rules without editing
// any text. The constant is replaced here; the real Markdown draft is unchanged.

vi.mock("../../src/lib/data/constants", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  MARKER_TARGET_DAYS: 10,
}));

const { editorialHtml } = await import("../../src/lib/editorial-view");

/** The real draft rendered as Markdown renders it here (paragraphs only). */
function html(lang: "tr" | "en"): string {
  const file = readFileSync(new URL(`../../src/content/fixed/sources-editorial/${lang}.md`, import.meta.url), "utf8");
  return file
    .split(/^---$/m)
    .slice(2)
    .join("---")
    .trim()
    .split(/\n\s*\n/)
    .map((b) => `<p>${b.replace(/\s*\n\s*/g, " ")}</p>`)
    .join("\n");
}

describe("a changed marker target reaches the rendered editorial rules", () => {
  it("shows the new number in TR and EN", () => {
    expect(editorialHtml("sources-editorial", html("en"), "en")).toContain("within 10 calendar days of its Rate Date");
    expect(editorialHtml("sources-editorial", html("tr"), "tr")).toContain("10 takvim günü içinde");
  });
});
