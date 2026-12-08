import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 2.11: the Events list. Runs against the fixture build (the six synthetic Events of
// tests/fixtures/site-events/events, playwright.config.ts); the last block checks the real build,
// which publishes 27 Events since the fact-check of 2026-12-08.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

/** Newest first: rateDate, then date, then id, all descending. */
const ALL = [
  "2025-03-fixture-other",
  "2025-03-fixture-cpi-release",
  "2025-03-fixture-rate-decision",
  "2024-08-fixture-unclear-move",
  "2023-06-fixture-rate-decision",
  "2022-03-fixture-euro-move",
];
const UNCLEAR = "2024-08-fixture-unclear-move";
const TR_ONLY = "2022-03-fixture-euro-move";

const CASES = [
  {
    lang: "en",
    h1: "Events",
    six: "6 events",
    two: "2 events",
    three: "3 events",
    one: "1 event",
    noMatch: "No Events match these filters",
    clear: "Clear filters",
    unclear: "Cause unclear",
    typeLabel: "Type",
    pairLabel: "Currency",
    apply: "Apply",
    unclearRow: "5 Aug 2024 · Large move · Cause unclear Fixture: a large move with no clear cause",
  },
  {
    lang: "tr",
    h1: "Olaylar",
    six: "6 olay",
    two: "2 olay",
    three: "3 olay",
    one: "1 olay",
    noMatch: "Bu filtrelere uyan olay yok",
    clear: "Filtreleri temizle",
    unclear: "Nedeni belirsiz",
    typeLabel: "Tür",
    pairLabel: "Para birimi",
    apply: "Uygula",
    unclearRow: "5 Ağustos 2024 · Büyük hareket · Nedeni belirsiz Test verisi: Nedeni belirsiz büyük bir hareket",
  },
] as const;

const rows = (page: Page) => page.locator("[data-events-row]");
const visibleIds = (page: Page) =>
  page.locator("[data-events-row]:not([hidden])").evaluateAll((els) => els.map((el) => el.getAttribute("data-event-id")));
const count = (page: Page) => page.locator("[data-events-count]");

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

async function disclaimerIsLast(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const footer = document.querySelector("footer")!;
    const d = document.querySelector("[data-disclaimer]")!;
    // Story 8.4: the fixture build (ads on) ends <body> with the consent banner, after the footer.
    const bodyChildren = [...document.body.children].filter((el) => el.tagName !== "SCRIPT" && !el.hasAttribute("data-consent-banner"));
    return d.parentElement === footer && footer.lastElementChild === d && bodyChildren.at(-1) === footer;
  });
}

test.describe("Events list (fixture Events)", () => {
  for (const c of CASES) {
    test(`/${c.lang}/events/: every Event newest first, one link per row, count, cause unclear, axe`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/events/`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.h1);
      await expect(page).toHaveTitle(`${c.h1} · Lira Lens`);
      await expect(rows(page)).toHaveCount(6);
      expect(await visibleIds(page)).toEqual(ALL);
      await expect(count(page)).toHaveText(c.six);
      // Made live by the controller once it has applied the address's filters.
      await expect(count(page)).toHaveAttribute("aria-live", "polite");
      await expect(page.getByLabel(c.typeLabel)).toHaveValue("");
      await expect(page.getByLabel(c.pairLabel)).toHaveValue("");
      await expect(page.getByRole("button", { name: c.apply })).toBeVisible();
      await expect(page.locator("[data-events-empty]")).toBeHidden();

      for (const [i, id] of ALL.entries()) {
        const links = rows(page).nth(i).getByRole("link");
        await expect(links).toHaveCount(1);
        await expect(links).toHaveAttribute("href", `/${c.lang}/events/${id}/`);
        expect((await links.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await expect(links.locator("svg.icon--chevron")).toHaveAttribute("aria-hidden", "true");
      }

      // Cause unclear: a hollow ring and the visible label after the type.
      const unclear = page.locator(`[data-event-id="${UNCLEAR}"] a`);
      await expect(unclear).toHaveText(c.unclearRow);
      await expect(unclear.locator(".events-list__dot--unclear")).toHaveCount(1);
      await expect(page.locator(".events-list__dot--unclear")).toHaveCount(1);
      await expect(page.locator(".events-list__unclear")).toHaveText([c.unclear]);
      const ring = await unclear.locator(".events-list__dot").evaluate((el) => {
        const s = getComputedStyle(el);
        return { border: s.borderTopWidth, fill: s.backgroundColor };
      });
      expect(ring.border).toBe("2px");
      expect(ring.fill).not.toBe("rgba(0, 0, 0, 0)");

      // A TR-only Event falls back to its Turkish title, marked as Turkish on the English page.
      const title = page.locator(`[data-event-id="${TR_ONLY}"] .events-list__title`);
      if (c.lang === "en") await expect(title).toHaveAttribute("lang", "tr");
      else await expect(title).not.toHaveAttribute("lang", /.*/);

      expect(await disclaimerIsLast(page)).toBe(true);
      await expectNoAxeViolations(page);
    });

    test(`/${c.lang}/events/: filters from the address, select change, no match and clear`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/events/?type=tcmb-decision`));
      expect(await visibleIds(page)).toEqual(["2025-03-fixture-rate-decision", "2023-06-fixture-rate-decision"]);
      await expect(count(page)).toHaveText(c.two);
      await expect(page.getByLabel(c.typeLabel)).toHaveValue("tcmb-decision");

      await page.goto(fx(`/${c.lang}/events/?pair=eur`));
      expect(await visibleIds(page)).toEqual(["2024-08-fixture-unclear-move", "2023-06-fixture-rate-decision", TR_ONLY]);
      await expect(page.getByLabel(c.pairLabel)).toHaveValue("eur");

      await page.goto(fx(`/${c.lang}/events/?type=other&pair=usd`));
      expect(await visibleIds(page)).toEqual(["2025-03-fixture-other"]);
      await expect(count(page)).toHaveText(c.one);

      // Changing a select filters and replaces the address (type first, then pair).
      await page.getByLabel(c.pairLabel).selectOption("eur");
      await expect(page).toHaveURL(fx(`/${c.lang}/events/?type=other&pair=eur`));
      expect(await visibleIds(page)).toEqual([TR_ONLY]);
      await page.getByLabel(c.typeLabel).selectOption("");
      await expect(page).toHaveURL(fx(`/${c.lang}/events/?pair=eur`));
      await expect(count(page)).toHaveText(c.three);

      // No match: the sentence in the live region and the Clear link.
      await page.getByLabel(c.typeLabel).selectOption("crisis");
      await expect(page).toHaveURL(fx(`/${c.lang}/events/?type=crisis&pair=eur`));
      expect(await visibleIds(page)).toEqual([]);
      await expect(count(page)).toHaveText(c.noMatch);
      const clear = page.getByRole("link", { name: c.clear });
      await expect(clear).toBeVisible();
      await expect(clear).toHaveAttribute("href", `/${c.lang}/events/`);
      await expectNoAxeViolations(page);

      // Clear resets in place.
      await clear.click();
      await expect(page.getByLabel(c.typeLabel)).toBeFocused();
      await expect(page).toHaveURL(fx(`/${c.lang}/events/`));
      expect(await visibleIds(page)).toEqual(ALL);
      await expect(count(page)).toHaveText(c.six);
      await expect(page.getByLabel(c.typeLabel)).toHaveValue("");
      await expect(page.getByLabel(c.pairLabel)).toHaveValue("");
      await expect(clear).toBeHidden();
    });

    test(`/${c.lang}/events/?type=crisis on load: no match and Clear`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/events/?type=crisis`));
      expect(await visibleIds(page)).toEqual([]);
      await expect(count(page)).toHaveText(c.noMatch);
      await expect(page.getByRole("link", { name: c.clear })).toBeVisible();
    });
  }

  test("unknown values are ignored: the full list, selects on All, the address left alone", async ({ page }) => {
    await page.goto(fx("/en/events/?type=foo&pair=xyz"));
    expect(await visibleIds(page)).toEqual(ALL);
    await expect(count(page)).toHaveText("6 events");
    await expect(page.getByLabel("Type")).toHaveValue("");
    await expect(page.getByLabel("Currency")).toHaveValue("");
    await expect(page).toHaveURL(fx("/en/events/?type=foo&pair=xyz"));
  });

  test("Apply with JS filters in place, without a page load", async ({ page }) => {
    await page.goto(fx("/en/events/"));
    await page.evaluate(() => ((window as unknown as { marker: number }).marker = 1));
    await page.getByLabel("Type").evaluate((el: HTMLSelectElement) => (el.value = "tcmb-decision"));
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(fx("/en/events/?type=tcmb-decision"));
    expect(await visibleIds(page)).toEqual(["2025-03-fixture-rate-decision", "2023-06-fixture-rate-decision"]);
    expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);
  });

  test("without JS the form submits to the filtered address, which shows the full list", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(fx("/en/events/"));
      await page.getByLabel("Type").selectOption("other");
      await page.getByLabel("Currency").selectOption("usd");
      await page.getByRole("button", { name: "Apply" }).click();
      await page.waitForURL(fx("/en/events/?type=other&pair=usd"));
      await expect(rows(page)).toHaveCount(6);
      expect(await visibleIds(page)).toEqual(ALL);
      await expect(count(page)).toHaveText("6 events");
    } finally {
      await context.close();
    }
  });

  test("320px: no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(fx("/tr/events/"));
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
});

// Since the fact-check of 2026-12-08 the real build publishes 27 Events in TR and EN.
const REAL_COUNT = 27;
test.describe("Events list, real build (27 published Events)", () => {
  for (const c of [
    { lang: "en", h1: "Events", count: `${REAL_COUNT} events` },
    { lang: "tr", h1: "Olaylar", count: `${REAL_COUNT} olay` },
  ] as const) {
    test(`/${c.lang}/events/: every published Event, newest first, with filters; Disclaimer last, axe`, async ({ page }) => {
      await page.goto(`/${c.lang}/events/`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.h1);
      await expect(page).toHaveTitle(`${c.h1} · Lira Lens`);
      await expect(rows(page)).toHaveCount(REAL_COUNT);
      await expect(count(page)).toHaveText(c.count);
      await expect(page.locator("main form")).toHaveCount(1);
      // The "no match" line exists for the client filter but stays hidden.
      await expect(page.locator("[data-events-empty]")).toBeHidden();
      const ids = await visibleIds(page);
      expect(ids).toHaveLength(REAL_COUNT);
      // Newest first; the replacement Event is listed and the removed one is gone.
      expect(ids[0]).toBe("2026-03-tcmb-rate-decision");
      expect(ids.at(-1)).toBe("2006-06-tcmb-rate-hike");
      expect(ids).toContain("2022-06-bddk-lira-loan-curbs");
      expect(ids).not.toContain("2024-08-unexplained-lira-move");
      expect(await disclaimerIsLast(page)).toBe(true);
      await expectNoAxeViolations(page);
    });
  }

  test("/en/events/2024-08-unexplained-lira-move/ is gone (404); the replacement Event page is built", async ({ page }) => {
    const gone = await page.goto("/en/events/2024-08-unexplained-lira-move/");
    expect(gone?.status()).toBe(404);
    const built = await page.goto("/en/events/2022-06-bddk-lira-loan-curbs/");
    expect(built?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Lira rises after the banking regulator limits lira loans to firms holding foreign currency",
    );
  });
});
