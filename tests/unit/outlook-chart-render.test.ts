import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import { loadOutlookFile, loadRatesFile } from "../../src/lib/data/load";
import type { OutlookFile } from "../../src/lib/data/schemas";
import { outlookView } from "../../src/lib/outlook-view";

// Render tests for OutlookChart.astro (Story 5.6): the Horizon chips, the caution and held notes,
// the notes' links (only with a backtest href) and the all-held state (no checked chip, no table).

const { default: OutlookChart } = await import("../../src/components/charts/OutlookChart.astro");

const FIXTURES = "tests/fixtures/site-data";
const fixture = (code: string): OutlookFile => {
  const file = loadOutlookFile(code, FIXTURES);
  if (file === null) throw new Error(`no fixture Outlook file for ${code}`);
  return file;
};

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const render = (file: OutlookFile, code: string, backtestHref: string | null) =>
  container.renderToString(OutlookChart, {
    props: {
      lang: "en",
      view: outlookView(code, file, loadRatesFile(code, FIXTURES), "en"),
      backtestHref,
      explanationId: `outlook-explanation-${code.toLowerCase()}`,
    },
    request: new Request(`http://localhost/en/outlook/${code.toLowerCase()}/`),
  });

const radios = (html: string) => [...html.matchAll(/<input [^>]*data-outlook-horizon[^>]*>/g)].map((m) => m[0]);

describe("OutlookChart.astro", () => {
  it("GBP: three radios in a fieldset, 20 checked, 60 aria-disabled (never disabled), notes linked", async () => {
    const html = await render(fixture("GBP"), "GBP", "/en/sources/#outlook-backtest");
    expect(html).toMatch(/<fieldset class="outlook-chart__chips"[^>]*>\s*<legend class="outlook-chart__hidden">Horizon<\/legend>/);
    const r = radios(html);
    expect(r).toHaveLength(3);
    expect(r[1]).toMatch(/\schecked/);
    // Never restored by the browser on reload or back/forward (no change event would follow).
    expect(r.every((x) => x.includes('autocomplete="off"'))).toBe(true);
    expect(r[2]).toContain('aria-disabled="true"');
    expect(r.some((x) => /\sdisabled[\s>=]/.test(x))).toBe(false);
    expect(r[2]).toContain('aria-describedby="outlook-note-gbp-60"');
    expect(html).toContain('id="outlook-note-gbp-20"');
    expect([...html.matchAll(/href="\/en\/sources\/#outlook-backtest"/g)]).toHaveLength(2);
    expect(html).toContain("data-outlook-table");
  });

  it("without the Sources page: the notes keep their sentence and lose the link", async () => {
    const html = await render(fixture("GBP"), "GBP", null);
    expect(html).toContain("Not shown: didn&#39;t pass our accuracy check.");
    expect(html).not.toContain("data-outlook-note-link");
  });

  it("all held: no checked chip, three held notes, no table", async () => {
    const usd = fixture("USD");
    const allHeld: OutlookFile = { ...usd, horizons: usd.horizons.map((h) => ({ ...h, status: "held" })) };
    const html = await render(allHeld, "USD", "/en/sources/#outlook-backtest");
    const r = radios(html);
    expect(r).toHaveLength(3);
    expect(r.every((x) => !/\schecked/.test(x) && x.includes('aria-disabled="true"'))).toBe(true);
    expect([...html.matchAll(/data-note-kind="held"/g)]).toHaveLength(3);
    expect(html).not.toContain("data-outlook-table");
    expect(html).not.toContain("data-selected-days");
  });
});
