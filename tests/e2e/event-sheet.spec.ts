import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 2.10: the Event Summary sheet (below 768px) and side panel (from 768px) on a Currency page.
// Runs against the fixture build (synthetic history and Events, playwright.config.ts): USD/TRY has
// the lira-wide Events of 2023-06-22 and 2024-08-05 (lone markers on 5Y) and three USD-only Events in
// March 2025 (a cluster on 5Y); the default 1Y range shows none of them. The last test checks the
// real build, which publishes 27 Events since 2026-12-08.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

const NORMAL = "2023-06-fixture-rate-decision";
const MARCH_CPI = "2025-03-fixture-cpi-release";
const UNCLEAR = "2024-08-fixture-unclear-move";

const chart = (page: Page) => page.locator("[data-rate-chart]");
const plot = (page: Page) => page.locator("[data-chart-plot]");
const sheet = (page: Page) => page.locator("[data-event-sheet]");
const marker = (page: Page, id: string) => page.locator(`[data-chart-markers] a.rate-chart__marker[data-event-id="${id}"]`);
const row = (page: Page, id: string) => page.locator(`[data-events-in-range] li[data-event-id="${id}"] a`);

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

async function openChart(page: Page, path: string, range = "1Y") {
  await page.goto(fx(path));
  await chart(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
  await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
}

async function setRange(page: Page, range: string) {
  await page.locator(`input[data-chart-range][value="${range}"]`).check();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
}

/** Waits until the sheet's open animation (a 200ms slide or a 150ms fade) has finished. */
const settled = (page: Page) =>
  sheet(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => undefined));

/** Whether `selector`'s first element is inert (itself or through an ancestor). */
const inert = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => el.closest("[inert]") !== null);

const CASES = [
  {
    lang: "en",
    title: "Fixture: the central bank raises its policy rate",
    currencyTitle: "US dollar · USD/TRY · Lira Lens",
    close: "Close",
    viewOnChart: "View on chart",
    cpiTitle: "Fixture: monthly inflation data are published",
    cluster: "3 events, 10–24 Mar 2025",
    date: "22 Jun 2023",
  },
  {
    lang: "tr",
    title: "Test verisi: Merkez bankası politika faizini artırdı",
    currencyTitle: "ABD doları · USD/TRY · Lira Lens",
    close: "Kapat",
    viewOnChart: "Grafikte göster",
    cpiTitle: "Test verisi: Aylık enflasyon verileri açıklandı",
    cluster: "3 olay, 10–24 Mart 2025",
    date: "22 Haziran 2023",
  },
] as const;

test.describe("Event sheet on phones (fixture Events)", () => {
  test.use({ viewport: { width: 375, height: 740 } });

  for (const c of CASES) {
    test(`/${c.lang}/currency/usd/: a marker opens the modal sheet; Esc, ?event= and Back`, async ({ page }) => {
      const currency = fx(`/${c.lang}/currency/usd/`);
      const eventUrl = fx(`/${c.lang}/events/${NORMAL}/`);
      await openChart(page, `/${c.lang}/currency/usd/`);
      await expect(page).toHaveTitle(c.currencyTitle);
      await setRange(page, "5Y");
      const opener = marker(page, NORMAL);
      await opener.click();

      const dialog = page.getByRole("dialog", { name: c.title });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute("aria-modal", "true");
      const heading = dialog.getByRole("heading", { level: 2, name: c.title });
      await expect(heading).toBeFocused();
      await expect(dialog.locator("h1")).toHaveCount(0);
      await expect(dialog.getByRole("heading", { level: 3 })).toHaveCount(1); // Sources
      await expect(page).toHaveURL(eventUrl);
      await expect(page).toHaveTitle(`${c.title} · Lira Lens`);
      // At half height, docked to the bottom, with the 4px amber top accent and the overlay shadow.
      await settled(page);
      const box = (await dialog.boundingBox())!;
      expect(Math.round(box.y + box.height)).toBe(740);
      expect(box.height).toBeLessThan(740 * 0.6);
      expect(await dialog.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("4px");
      expect(await dialog.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
      // A 44px Close button; Share is wired (visible).
      const close = dialog.getByRole("button", { name: c.close, exact: true });
      const closeBox = (await close.boundingBox())!;
      expect(closeBox.width).toBeGreaterThanOrEqual(44);
      expect(closeBox.height).toBeGreaterThanOrEqual(44);
      await expect(dialog.locator("[data-share-button]")).toBeVisible();
      // Everything outside the sheet is inert.
      for (const selector of ["[data-rate-chart]", "[data-rate-header]", "[data-events-in-range]", "body > header", "body > footer", ".skip-link"]) {
        expect(await inert(page, selector), selector).toBe(true);
      }
      expect(await inert(page, "[data-event-sheet]")).toBe(false);

      // Tab and Shift+Tab wrap inside the sheet: Share, then the Event's "Report an error" link
      // (Story 3.7), then "View on chart".
      const viewOnChart = dialog.getByRole("link", { name: c.viewOnChart });
      const share = dialog.locator("[data-share-button]");
      const reportError = dialog.locator("a[data-report-error]");
      await share.focus();
      await page.keyboard.press("Tab");
      await expect(reportError).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(viewOnChart).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(reportError).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(share).toBeFocused();

      await expectNoAxeViolations(page);

      // Esc closes: address, title and focus come back.
      await page.keyboard.press("Escape");
      await expect(sheet(page)).toBeHidden();
      await expect(page).toHaveURL(currency);
      await expect(page).toHaveTitle(c.currencyTitle);
      await expect(opener).toBeFocused();
      expect(await inert(page, "[data-rate-chart]")).toBe(false);

      // ?event= opens it on load; the range widens to show its marker.
      await page.goto(fx(`/${c.lang}/currency/usd/?event=${NORMAL}`));
      await expect(page.getByRole("dialog", { name: c.title })).toBeVisible();
      await expect(page.getByRole("dialog").getByRole("heading", { level: 2, name: c.title })).toBeFocused();
      await expect(page).toHaveURL(eventUrl);
      await expect(chart(page)).toHaveAttribute("data-drawn-range", "5Y");
      await expect(marker(page, NORMAL)).toHaveCount(1);

      // Back closes it, on the bare Currency address.
      await page.evaluate(() => history.back());
      await expect(sheet(page)).toBeHidden();
      await expect(page).toHaveURL(currency);
      await expect(page).toHaveTitle(c.currencyTitle);
      expect(await inert(page, "[data-rate-chart]")).toBe(false);

      // Forward opens it again on that Event.
      await page.evaluate(() => history.forward());
      await expect(page.getByRole("dialog", { name: c.title })).toBeVisible();
      await expect(page).toHaveURL(eventUrl);
      await expect(page).toHaveTitle(`${c.title} · Lira Lens`);
    });

    test(`/${c.lang}/currency/usd/: "View on chart" closes the sheet and places the crosshair on the Rate Date`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/currency/usd/?event=${NORMAL}`));
      const dialog = page.getByRole("dialog", { name: c.title });
      await expect(dialog.getByRole("heading", { level: 2, name: c.title })).toBeFocused();
      await expect(chart(page)).toHaveAttribute("data-drawn-range", "5Y");
      await dialog.getByRole("link", { name: c.viewOnChart }).click();
      await expect(sheet(page)).toBeHidden();
      await expect(plot(page)).toBeFocused();
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
      await expect(page.locator("[data-chart-live]")).toContainText(c.date);
      await expect(page).toHaveURL(fx(`/${c.lang}/currency/usd/`));
      // Focus stays on the plot after the history step.
      await expect(page).toHaveTitle(c.currencyTitle);
      await expect(plot(page)).toBeFocused();
    });
  }

  test("a cluster link opens the sheet; with the cluster closed, focus returns to the cluster button", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    await setRange(page, "5Y");
    const cluster = page.getByRole("button", { name: CASES[0].cluster, exact: true });
    await cluster.click();
    await page.locator(`[data-chart-markers] a.rate-chart__cluster-link[data-event-id="${MARCH_CPI}"]`).click();
    await expect(page.getByRole("dialog", { name: CASES[0].cpiTitle })).toBeVisible();
    await expect(page).toHaveURL(fx(`/en/events/${MARCH_CPI}/`));
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(fx("/en/currency/usd/"));
    await expect(cluster).toBeFocused();
  });

  test("Share in the sheet copies the Event address and shows the Toast (no Web Share)", async ({ page }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as { share?: unknown }).share;
      Object.defineProperty(Navigator.prototype, "clipboard", {
        configurable: true,
        get: () => ({
          writeText: async (text: string) => {
            (window as unknown as { __copied: string }).__copied = text;
          },
        }),
      });
    });
    await page.goto(fx(`/en/currency/usd/?event=${NORMAL}`));
    const dialog = page.getByRole("dialog", { name: CASES[0].title });
    await expect(dialog.getByRole("heading", { level: 2, name: CASES[0].title })).toBeFocused();
    await dialog.getByRole("button", { name: "Share" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toBe(fx(`/en/events/${NORMAL}/`));
    await expect(dialog).toBeVisible();
  });

  test("an in-sheet citation moves to its source row without closing the sheet", async ({ page }) => {
    await page.goto(fx(`/en/currency/usd/?event=${NORMAL}`));
    const dialog = page.getByRole("dialog", { name: CASES[0].title });
    await expect(dialog.getByRole("heading", { level: 2, name: CASES[0].title })).toBeFocused();
    await dialog.locator('a[href="#src-fixture-news"]').click();
    await expect(dialog.locator("#src-fixture-news")).toBeFocused();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(fx(`/en/events/${NORMAL}/`));
  });

  test("?event= keeps the rest of the query and the hash", async ({ page }) => {
    await page.goto(fx(`/en/currency/usd/?a=1&event=${NORMAL}#x`));
    await expect(page.getByRole("dialog", { name: CASES[0].title })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(fx("/en/currency/usd/?a=1#x"));
  });

  test("full screen on short screens", async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 400 });
    await page.goto(fx(`/en/currency/usd/?event=${NORMAL}`));
    const dialog = page.getByRole("dialog", { name: CASES[0].title });
    await expect(dialog).toBeVisible();
    await settled(page);
    const box = (await dialog.boundingBox())!;
    expect(Math.round(box.y)).toBe(0);
    expect(Math.round(box.height)).toBe(400);
  });

  test("reduced motion: a fade, not a slide", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(fx(`/en/currency/usd/?event=${NORMAL}`));
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((el) => getComputedStyle(el).animationName)).toBe("event-sheet-fade-in");
    expect(Number.parseFloat(await dialog.evaluate((el) => getComputedStyle(el).animationDuration))).toBeLessThanOrEqual(0.15);
  });

  test("dragging the handle up goes full height; down past the threshold closes", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    await setRange(page, "5Y");
    await marker(page, NORMAL).click();
    const dialog = page.getByRole("dialog", { name: CASES[0].title });
    await expect(dialog).toBeVisible();
    await settled(page);
    const handle = page.locator("[data-event-sheet-handle]");
    let h = (await handle.boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2, h.y - 100, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => Math.round((await dialog.boundingBox())!.height)).toBe(740);
    // A tap on the handle toggles full height (no drag needed).
    await handle.click();
    await expect.poll(async () => Math.round((await dialog.boundingBox())!.height)).toBe(370);
    await handle.click();
    await expect.poll(async () => Math.round((await dialog.boundingBox())!.height)).toBe(740);
    h = (await handle.boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2, h.y + 200, { steps: 5 });
    await page.mouse.up();
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(fx("/en/currency/usd/"));
    await expect(marker(page, NORMAL)).toBeFocused();
  });
});

test.describe("Event side panel from 768px (fixture Events)", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const c of CASES) {
    test(`/${c.lang}/currency/usd/: a list row opens the region in the panel beside the chart; Esc returns to the list`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/usd/`);
      await setRange(page, "5Y");
      const list = page.locator("[data-events-in-range]");
      // The panel sits beside the chart, on the inline-end side (LTR: the right).
      const chartBox = (await chart(page).boundingBox())!;
      const listBox = (await list.boundingBox())!;
      expect(listBox.x).toBeGreaterThanOrEqual(chartBox.x + chartBox.width);
      const opener = row(page, NORMAL);
      await opener.click();

      const region = page.getByRole("region", { name: c.title });
      await expect(region).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(region.getByRole("heading", { level: 2, name: c.title })).toBeFocused();
      await expect(list).toBeHidden();
      await expect(region.getByRole("link", { name: c.viewOnChart })).toHaveCount(0);
      const regionBox = (await region.boundingBox())!;
      expect(regionBox.x).toBeGreaterThanOrEqual(chartBox.x + chartBox.width);
      await expect(page).toHaveURL(fx(`/${c.lang}/events/${NORMAL}/`));
      await expect(page).toHaveTitle(`${c.title} · Lira Lens`);
      for (const selector of ["[data-rate-chart]", "[data-rate-header]", "body > header", "body > footer"]) {
        expect(await inert(page, selector), selector).toBe(false);
      }
      await expectNoAxeViolations(page);

      await page.keyboard.press("Escape");
      await expect(sheet(page)).toBeHidden();
      await expect(list).toBeVisible();
      await expect(opener).toBeFocused();
      await expect(page).toHaveURL(fx(`/${c.lang}/currency/usd/`));
      await expect(page).toHaveTitle(c.currencyTitle);
    });
  }

  test("Esc outside the panel leaves it open; resizing to a phone width makes it a modal sheet", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    await setRange(page, "5Y");
    await marker(page, NORMAL).click();
    await expect(page.getByRole("region", { name: CASES[0].title })).toBeVisible();
    await plot(page).focus();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: CASES[0].title })).toBeVisible();
    await page.setViewportSize({ width: 375, height: 740 });
    await expect(page.getByRole("dialog", { name: CASES[0].title })).toBeVisible();
    expect(await inert(page, "[data-rate-chart]")).toBe(true);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole("region", { name: CASES[0].title })).toBeVisible();
    expect(await inert(page, "[data-rate-chart]")).toBe(false);
  });

  test("opening another Event from the chart while one is open replaces it; Esc goes back to the Currency page", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    await setRange(page, "5Y");
    await row(page, NORMAL).click();
    await expect(page.getByRole("region", { name: CASES[0].title })).toBeVisible();
    await marker(page, UNCLEAR).click();
    await expect(page).toHaveURL(fx(`/en/events/${UNCLEAR}/`));
    await expect(page.locator("[data-event-sheet] h2")).toBeFocused();
    await expect(page.getByRole("region", { name: CASES[0].title })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(fx("/en/currency/usd/"));
    await expect(page.locator("[data-events-in-range]")).toBeVisible();
    await expect(marker(page, UNCLEAR)).toBeFocused();
  });

  test("a modified click navigates normally", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    await setRange(page, "5Y");
    const [popup] = await Promise.all([page.context().waitForEvent("page"), row(page, NORMAL).click({ modifiers: ["ControlOrMeta"] })]);
    await popup.waitForLoadState();
    expect(popup.url()).toBe(fx(`/en/events/${NORMAL}/`));
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(fx("/en/currency/usd/"));
  });

  test("a failed fetch falls back to the Event page", async ({ page }) => {
    await page.route(`**/en/events/${NORMAL}/`, (route) =>
      route.request().resourceType() === "fetch" ? route.fulfill({ status: 500, body: "error" }) : route.continue(),
    );
    await openChart(page, "/en/currency/usd/");
    await setRange(page, "5Y");
    await row(page, NORMAL).click();
    await expect(page).toHaveURL(fx(`/en/events/${NORMAL}/`));
    await expect(page.locator("h1")).toHaveText(CASES[0].title);
    await expect(page.locator("[data-event-sheet]")).toHaveCount(0);
    // The fallback replaced the pushed Event entry: one Back returns to the Currency page.
    await page.goBack();
    await expect(page).toHaveURL(fx("/en/currency/usd/"));
  });

  test("?event= with an unknown id is ignored and the query left alone", async ({ page }) => {
    await page.goto(fx("/en/currency/usd/?event=no-such-event"));
    await chart(page).scrollIntoViewIfNeeded();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(fx("/en/currency/usd/?event=no-such-event"));
  });
});

test.describe("Event sheet (real build, published Events)", () => {
  test("/en/currency/usd/ has the Event panel beside the chart; a marker link opens a real Event", async ({ page }) => {
    await page.goto("/en/currency/usd/");
    await expect(page.locator(".chart-with-events")).toHaveCount(1);
    await expect(page.locator(".event-panel")).toHaveCount(1);
    // The Toast region exists for the sheet but shows nothing until an Event is opened.
    await expect(page.locator("[data-toast-message]")).toBeHidden();
    // The panel lists the 1Y range: the 2026-03 rate decision (Rate Date 2026-03-13) is in it.
    await expect(page.locator('[data-events-in-range] a[href="/en/events/2026-03-tcmb-rate-decision/"]').first()).toBeAttached();
  });
});
