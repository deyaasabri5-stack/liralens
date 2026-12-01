import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 2.8: Event Marker clusters and the `[` / `]` / Enter keys. Runs against the fixture build
// (synthetic history and Events, playwright.config.ts): USD/TRY has the lira-wide Events of
// 2023-06-22 and 2024-08-05 and three USD-only Events on 10, 17 and 24 Mar 2025, which cluster on 5Y.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

const NORMAL = "2023-06-fixture-rate-decision";
const MARCH = ["2025-03-fixture-rate-decision", "2025-03-fixture-cpi-release", "2025-03-fixture-other"] as const;

const chart = (page: Page) => page.locator("[data-rate-chart]");
const plot = (page: Page) => page.locator("[data-chart-plot]");
const label = (page: Page) => page.locator("[data-chart-label]");
const live = (page: Page) => page.locator("[data-chart-live]");
const markers = (page: Page) => page.locator("[data-chart-markers] a.rate-chart__marker");
const clusters = (page: Page) => page.locator("[data-chart-markers] .rate-chart__cluster");
const clusterList = (page: Page) => page.locator("[data-chart-markers] .rate-chart__cluster-list");
const clusterLinks = (page: Page) => clusterList(page).getByRole("link");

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

const CASES = [
  {
    lang: "en",
    cluster: "3 events, 10–24 Mar 2025",
    items: [
      "10 Mar 2025 · Fixture: the central bank holds its policy rate",
      "17 Mar 2025 · Fixture: monthly inflation data are published",
      "24 Mar 2025 · Fixture: a statement on the foreign exchange market",
    ],
    normalLine: "Event: Fixture: the central bank raises its policy rate",
    normalLive: /^22 Jun 2023, .* lira per USD, .*Event: Fixture: the central bank raises its policy rate, source TCMB EVDS$/,
    otherLine: "Event: Fixture: a statement on the foreign exchange market",
  },
  {
    lang: "tr",
    cluster: "3 olay, 10–24 Mart 2025",
    items: [
      "10 Mart 2025 · Test verisi: Merkez bankası politika faizini sabit tuttu",
      "17 Mart 2025 · Test verisi: Aylık enflasyon verileri açıklandı",
      "24 Mart 2025 · Test verisi: Döviz piyasasına ilişkin bir açıklama",
    ],
    normalLine: "Olay: Test verisi: Merkez bankası politika faizini artırdı",
    normalLive: /^22 Haziran 2023, USD başına .* lira, .*Olay: Test verisi: Merkez bankası politika faizini artırdı, kaynak TCMB EVDS$/,
    otherLine: "Olay: Test verisi: Döviz piyasasına ilişkin bir açıklama",
  },
] as const;

test.describe("Event Marker clusters (fixture Events)", () => {
  for (const c of CASES) {
    test(`/${c.lang}/currency/usd/ 5Y: one cluster of three and two lone markers; open by click, Esc, click outside`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/usd/`);
      await setRange(page, "5Y");
      await expect(markers(page)).toHaveCount(2);
      await expect(clusters(page)).toHaveCount(1);
      const cluster = page.getByRole("button", { name: c.cluster, exact: true });
      await expect(cluster).toBeVisible();
      await expect(cluster).toHaveAttribute("aria-expanded", "false");
      await expect(cluster.locator(".rate-chart__cluster-count")).toHaveText("3");
      await expect(cluster.locator(".rate-chart__cluster-count")).toHaveAttribute("aria-hidden", "true");
      await expect(clusterList(page)).toBeHidden();
      const listId = await clusterList(page).getAttribute("id");
      await expect(cluster).toHaveAttribute("aria-controls", listId!);
      // The marker's 44px hit area; no lone marker for a clustered Event.
      const box = (await cluster.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      for (const id of MARCH) await expect(markers(page).and(page.locator(`[data-event-id="${id}"]`))).toHaveCount(0);

      // Click: the list opens with a link per Event (oldest first), focus on the first.
      await cluster.click();
      await expect(cluster).toHaveAttribute("aria-expanded", "true");
      await expect(clusterList(page)).toBeVisible();
      await expect(clusterLinks(page)).toHaveText([...c.items]);
      for (const [i, id] of MARCH.entries()) await expect(clusterLinks(page).nth(i)).toHaveAttribute("href", `/${c.lang}/events/${id}/`);
      for (const link of await clusterLinks(page).all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(clusterLinks(page).first()).toBeFocused();
      await expectNoAxeViolations(page);

      // Esc in the list: closed, focus back on the cluster.
      await page.keyboard.press("Tab");
      await expect(clusterLinks(page).nth(1)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(cluster).toHaveAttribute("aria-expanded", "false");
      await expect(clusterList(page)).toBeHidden();
      await expect(cluster).toBeFocused();

      // Enter on the focused cluster opens it; Esc on the button closes it; click outside closes it.
      await page.keyboard.press("Enter");
      await expect(cluster).toHaveAttribute("aria-expanded", "true");
      await expect(clusterLinks(page).first()).toBeFocused();
      await cluster.focus();
      await page.keyboard.press("Escape");
      await expect(cluster).toHaveAttribute("aria-expanded", "false");
      await expect(cluster).toBeFocused();
      await cluster.click();
      await expect(clusterList(page)).toBeVisible();
      await page.locator("h1").click();
      await expect(clusterList(page)).toBeHidden();
      await expect(cluster).toHaveAttribute("aria-expanded", "false");
    });

    // Story 2.10: a cluster item opens its Event in the side panel (at the Event page's address); a
    // modified click still follows the link.
    test(`/${c.lang}/currency/usd/ 5Y: picking a cluster item opens its Event`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/usd/`);
      await setRange(page, "5Y");
      await page.getByRole("button", { name: c.cluster, exact: true }).click();
      await clusterLinks(page).nth(1).click();
      await expect(page).toHaveURL(fx(`/${c.lang}/events/${MARCH[1]}/`));
      await expect(page.getByRole("region", { name: c.items[1].split(" · ")[1]! })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(fx(`/${c.lang}/currency/usd/`));
      await page.getByRole("button", { name: c.cluster, exact: true }).click();
      const [popup] = await Promise.all([page.context().waitForEvent("page"), clusterLinks(page).nth(1).click({ modifiers: ["ControlOrMeta"] })]);
      await popup.waitForLoadState();
      await expect(popup.locator("h1")).toHaveText(c.items[1].split(" · ")[1]!);
      await popup.close();
    });

    test(`/${c.lang}/currency/usd/ 5Y: [ and ] step between marker days, with the Event in the label and live text`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/usd/`);
      await setRange(page, "5Y");
      await plot(page).focus();
      // No crosshair: ] goes to the first marker day.
      await page.keyboard.press("]");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
      await expect(label(page)).toContainText(c.normalLine);
      await expect(live(page)).toHaveText(c.normalLive);
      for (const date of ["2024-08-05", "2025-03-10", "2025-03-17", "2025-03-24"]) {
        await page.keyboard.press("]");
        await expect(plot(page)).toHaveAttribute("data-crosshair-date", date);
      }
      await expect(label(page).locator(".rate-chart__label-line").last()).toHaveText(c.otherLine);
      // At the last marker day ] stays.
      await page.keyboard.press("]");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2025-03-24");
      await page.keyboard.press("[");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2025-03-17");
      // A day between markers: ← then [ goes back to the previous marker day.
      await page.keyboard.press("ArrowLeft");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2025-03-14");
      await expect(label(page)).not.toContainText(c.otherLine.split(":")[0]! + ":");
      await page.keyboard.press("[");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2025-03-10");
      // AltGr layouts report Ctrl+Alt with the bracket: still a step.
      await page.keyboard.press("Control+Alt+]");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2025-03-17");
      for (let i = 0; i < 4; i++) await page.keyboard.press("[");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
      // At the first marker day [ stays.
      await page.keyboard.press("[");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
      // No crosshair: [ goes to the last marker day.
      await page.keyboard.press("Escape");
      await expect(plot(page)).not.toHaveAttribute("data-crosshair-date", /.*/);
      await page.keyboard.press("[");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2025-03-24");
    });

    test(`/${c.lang}/currency/usd/ 5Y: Enter on a clustered day opens the cluster; on a lone marker day follows it`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/usd/`);
      await setRange(page, "5Y");
      const cluster = page.getByRole("button", { name: c.cluster, exact: true });
      await plot(page).focus();
      // Enter with no crosshair, or on a day without a marker, does nothing.
      await page.keyboard.press("Enter");
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await expect(cluster).toHaveAttribute("aria-expanded", "false");
      await expect(plot(page)).toBeFocused();
      for (let i = 0; i < 2; i++) await page.keyboard.press("[");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2025-03-17");
      await page.keyboard.press("Enter");
      await expect(cluster).toHaveAttribute("aria-expanded", "true");
      await expect(clusterLinks(page).first()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(cluster).toBeFocused();

      await plot(page).focus();
      await page.keyboard.press("Home");
      await page.keyboard.press("]");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
      await page.keyboard.press("Enter");
      // Story 2.10: the lone marker's link opens its Event in the side panel.
      await expect(page).toHaveURL(fx(`/${c.lang}/events/${NORMAL}/`));
      await expect(page.locator("[data-event-sheet]")).toHaveAttribute("role", "region");
      await expect(page.locator("[data-event-sheet] h2")).toBeFocused();
    });
  }

  test("clusters are recomputed on resize and on range change, rebuilt closed", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    await setRange(page, "5Y");
    const cluster = () => page.getByRole("button", { name: "3 events, 10–24 Mar 2025", exact: true });
    await cluster().click();
    await expect(cluster()).toHaveAttribute("aria-expanded", "true");
    const before = (await cluster().boundingBox())!;
    await page.setViewportSize({ width: 400, height: 800 });
    await expect.poll(async () => (await cluster().boundingBox())?.x).not.toBe(before.x);
    await expect(cluster()).toHaveAttribute("aria-expanded", "false");
    await expect(clusterList(page)).toBeHidden();
    await expect(clusters(page)).toHaveCount(1);
    // Narrower: the 2023 and 2024 markers stay apart (over 44px at 400px on 5Y).
    await expect(markers(page)).toHaveCount(2);
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.client);
    // The open list stays inside the page at 400px.
    await cluster().click();
    const listBox = (await clusterList(page).boundingBox())!;
    expect(listBox.x).toBeGreaterThanOrEqual(0);
    expect(listBox.x + listBox.width).toBeLessThanOrEqual(400);

    // All at 400px: every USD/TRY Event is within 44px of the next, so one cluster of five.
    await setRange(page, "All");
    await expect(clusters(page)).toHaveCount(1);
    await expect(markers(page)).toHaveCount(0);
    await expect(clusters(page)).toHaveAccessibleName("5 events, 22 Jun 2023 – 24 Mar 2025");
    await expect(clusters(page)).toHaveAttribute("aria-expanded", "false");
    await expect(clusterList(page)).toBeHidden();
    await setRange(page, "1Y");
    await expect(clusters(page)).toHaveCount(0);
  });

  test("a redraw keeps focus on the marker or cluster of the focused Event", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    await setRange(page, "5Y");
    const cluster = page.getByRole("button", { name: "3 events, 10–24 Mar 2025", exact: true });
    await cluster.click();
    await expect(clusterLinks(page).first()).toBeFocused();
    await page.setViewportSize({ width: 400, height: 800 });
    // Rebuilt closed, focus on the new cluster button holding that Event.
    await expect(cluster).toHaveAttribute("aria-expanded", "false");
    await expect(cluster).toBeFocused();
    // Tab out of an open list closes it without moving focus back.
    await cluster.click();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(clusterList(page)).toBeHidden();
    await expect(cluster).toHaveAttribute("aria-expanded", "false");
    await expect(cluster).not.toBeFocused();
  });

  test("/en/currency/eur/ All: a fallback Event title in the Crosshair label carries its language", async ({ page }) => {
    await openChart(page, "/en/currency/eur/");
    await setRange(page, "All");
    await plot(page).focus();
    // No crosshair: ] goes to the first marker day, the TR-only 2022-03-15 Event (a fallback on /en/).
    await page.keyboard.press("]");
    await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2022-03-15");
    const line = label(page).locator(".rate-chart__label-line", { hasText: "Event: Test verisi: Euro karşısında bir hareket" });
    await expect(line).toHaveAttribute("lang", "tr");
  });

  test("[ and ] do nothing without Event Markers in view (EUR/TRY 1Y)", async ({ page }) => {
    await openChart(page, "/en/currency/eur/");
    await expect(page.locator("[data-chart-markers] > *")).toHaveCount(0);
    await plot(page).focus();
    await page.keyboard.press("]");
    await page.keyboard.press("[");
    await page.keyboard.press("Enter");
    await expect(plot(page)).not.toHaveAttribute("data-crosshair-date", /.*/);
    await expect(plot(page)).toBeFocused();
  });

  test(`/en/events/${MARCH[1]}/: the cluster holding the page's own Event is ringed and its item current`, async ({ page }) => {
    await page.goto(fx(`/en/events/${MARCH[1]}/`));
    await chart(page).scrollIntoViewIfNeeded();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
    // ±90 days at desktop width: the three March Events are 7 days (about 27px) apart.
    const cluster = page.getByRole("button", { name: "3 events, 10–24 Mar 2025", exact: true });
    await expect(cluster).toHaveClass(/rate-chart__cluster--current/);
    expect(await cluster.locator(".rate-chart__cluster-count").evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
    await cluster.click();
    await expect(clusterList(page).locator('a[aria-current="page"]')).toHaveCount(1);
    await expect(clusterList(page).locator('a[aria-current="page"]')).toHaveAttribute("href", `/en/events/${MARCH[1]}/`);
    await expectNoAxeViolations(page);
  });
});
