import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// Story 3.5 AC: a changed constant (STALE_AFTER_MISSED_DAYS, PUBLISH_CUTOFF, LARGE_MOVE_PERCENTILE,
// MIN_CHANGES or a peg) shows on the Sources & Method "How the numbers are calculated" section
// without editing any text. The constants are replaced here; the real Markdown drafts are unchanged.

vi.mock("../../src/lib/analytics/freshness", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  STALE_AFTER_MISSED_DAYS: 3,
  PUBLISH_CUTOFF: { hour: 17, minute: 5 },
}));
vi.mock("../../src/lib/analytics/largeMoves", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  LARGE_MOVE_PERCENTILE: 0.99,
  MIN_CHANGES: 50,
}));
vi.mock("../../src/lib/currencies", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/lib/currencies")>();
  const changed = (c: (typeof real.CURRENCIES)[number]) =>
    c.peg !== null && c.peg.verifiedOn === null ? { ...c, peg: { ...c.peg, per: 0.38451, verifiedOn: "2026-12-01" } } : c;
  return { ...real, launchCurrencies: () => real.launchCurrencies().map((c) => changed(c as (typeof real.CURRENCIES)[number])) };
});

const { calculationSegments, calculationVars, pegRows } = await import("../../src/lib/calculations-view");

/** The real EN draft rendered as Markdown renders it (h3 and paragraphs). */
function enHtml(): string {
  const file = readFileSync(new URL("../../src/content/fixed/sources-calculations/en.md", import.meta.url), "utf8");
  return file
    .split(/^---$/m)
    .slice(2)
    .join("---")
    .trim()
    .split(/\n\s*\n/)
    .map((b) => (b.startsWith("### ") ? `<h3>${b.slice(4)}</h3>` : `<p>${b.replace(/\s*\n\s*/g, " ")}</p>`))
    .join("\n");
}

describe("changed constants reach the rendered section", () => {
  it("the prose shows the new freshness and Large Move values", () => {
    const html = calculationSegments(enHtml(), calculationVars("en", { pegCaption: "x" }), "en")
      .map((s) => (s.kind === "html" ? s.html : ""))
      .join("");
    expect(html).toContain("Today counts only after 17:05 Istanbul time.");
    expect(html).toContain("once 3 or more publishing days");
    expect(html).toContain("larger than 99% of that pair's counted daily changes");
    expect(html).toContain("until it has 50 counted changes");
  });

  it("the peg table shows the new peg value and date", () => {
    const row = pegRows("en").find((r) => r.value === "0.38451");
    expect(row).toMatchObject({ formula: "USD/TRY ÷ 0.38451", verifiedOn: "2026-12-01", verifiedText: "1 Dec 2026" });
  });
});
