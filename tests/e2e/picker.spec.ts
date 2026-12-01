import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 1.15: the currency picker in the Converter, on the fixture build (FIXTURE_ORIGIN, see
// playwright.config.ts). A sheet on phones, a dropdown on desktop; combobox/listbox keyboard model;
// multilingual search; Phase-2 and no-match messages.

const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

async function open(page: Page, path: string) {
  await page.goto(fx(path));
  await page.waitForLoadState("load");
}

const chip = (page: Page, side: "top" | "bottom" = "top") => page.locator(`[data-field="${side}"] [data-chip]`);
const picker = (page: Page, side: "top" | "bottom" = "top") => page.locator(`#converter-${side}-picker`);
const search = (page: Page, side: "top" | "bottom" = "top") => page.locator(`#converter-${side}-search`);
const list = (page: Page, side: "top" | "bottom" = "top") => page.locator(`#converter-${side}-list`);
const visibleRows = (page: Page, side: "top" | "bottom" = "top") => list(page, side).locator('[role="option"]:visible');
const live = (page: Page) => picker(page).locator("[data-picker-live]");
const message = (page: Page) => picker(page).locator("[data-picker-message]");
const result = (page: Page) => page.locator("[data-result]");

async function noSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test.describe("Picker on a phone (touch)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("tap opens a full-height sheet; tapping a row chooses it", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).tap();
    await expect(chip(page)).toHaveAttribute("aria-expanded", "true");
    await expect(picker(page)).toBeVisible();
    await expect(search(page)).toBeFocused();
    await expect(search(page)).toHaveValue("");
    // The sheet slides up (unless reduced motion): wait for it to settle.
    await expect.poll(async () => (await picker(page).boundingBox())!.y).toBe(0);
    const box = (await picker(page).boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.width).toBe(390);
    expect(box.height).toBe(844);
    await expect(visibleRows(page)).toHaveCount(14);
    for (const row of await visibleRows(page).all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const close = page.getByRole("button", { name: "Close" }).first();
    const closeBox = (await close.boundingBox())!;
    expect(closeBox.width).toBeGreaterThanOrEqual(44);
    expect(closeBox.height).toBeGreaterThanOrEqual(44);

    await list(page).locator('[data-code="SAR"]').tap();
    await expect(picker(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Currency: Saudi riyal, change" })).toBeVisible();
    await expect(result(page)).toHaveText("1.00 SAR = 9.25 TRY");
    expect(await page.evaluate(() => localStorage.getItem("ll.lastPair"))).toBe("SAR/TRY");
  });

  test("reduced motion: the sheet is in place at once (no slide)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "/en/");
    await chip(page).tap();
    expect(await picker(page).evaluate((el) => el.getAnimations().length)).toBe(0);
    expect((await picker(page).boundingBox())!.y).toBe(0);
  });

  test("Close returns focus to the chip", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).tap();
    await picker(page).getByRole("button", { name: "Close" }).tap();
    await expect(picker(page)).toBeHidden();
    await expect(chip(page)).toHaveAttribute("aria-expanded", "false");
    await expect(chip(page)).toBeFocused();
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`sheet open: no axe violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, "/tr/");
      await chip(page).tap();
      await expect(picker(page)).toBeVisible();
      await expectNoAxeViolations(page);
      await search(page).fill("UZS");
      await expect(message(page)).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }

  test("320px: the sheet fits, no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page, "/tr/");
    await chip(page).tap();
    await expect(picker(page)).toBeVisible();
    await noSidewaysScroll(page);
    const box = (await picker(page).boundingBox())!;
    expect(box.width).toBe(320);
    const { scrollWidth, clientWidth } = await picker(page).evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
});

test.describe("Picker on desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("a dropdown under the chip, not a full-screen sheet", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    const panel = (await picker(page).boundingBox())!;
    const chipBox = (await chip(page).boundingBox())!;
    expect(panel.y).toBeGreaterThanOrEqual(chipBox.y + chipBox.height);
    const viewport = page.viewportSize()!;
    expect(panel.width).toBeLessThan(viewport.width);
  });

  test("keyboard: Enter on the chip, arrows, Home/End, Enter selects; Esc returns focus", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).focus();
    await page.keyboard.press("Enter");
    await expect(search(page)).toBeFocused();
    await expect(search(page)).toHaveAttribute("role", "combobox");
    await expect(search(page)).toHaveAttribute("aria-expanded", "true");
    // Active = the current currency (USD).
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-usd");
    await expect(list(page).locator('[aria-selected="true"]')).toHaveAttribute("data-code", "USD");
    await page.keyboard.press("ArrowDown");
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-eur");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-try");
    await page.keyboard.press("ArrowUp"); // no wrap
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-try");
    await page.keyboard.press("End");
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-omr");
    await page.keyboard.press("ArrowDown"); // no wrap
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-omr");
    await page.keyboard.press("Home");
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-try");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(picker(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Currency: pound sterling, change" })).toBeFocused();
    await expect(page.getByLabel("Amount in GBP")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("ll.lastPair"))).toBe("GBP/TRY");

    await page.keyboard.press("Enter");
    await expect(search(page)).toBeFocused();
    await expect(list(page).locator('[aria-selected="true"]')).toHaveAttribute("data-code", "GBP");
    await page.keyboard.type("xyz");
    await page.keyboard.press("Escape");
    await expect(picker(page)).toBeHidden();
    await expect(chip(page)).toBeFocused();
    // Reopening starts from an empty search with every row.
    await page.keyboard.press("Enter");
    await expect(search(page)).toHaveValue("");
    await expect(visibleRows(page)).toHaveCount(14);
  });

  test("typing filters rows; the first match is active; the count is announced", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await search(page).pressSequentially("dinar");
    await expect(visibleRows(page)).toHaveCount(3);
    expect(await visibleRows(page).evaluateAll((rows) => rows.map((r) => r.getAttribute("data-code")))).toEqual(["KWD", "JOD", "BHD"]);
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-kwd");
    await expect(live(page)).toHaveText("3 currencies");
    await expect(live(page)).toHaveAttribute("aria-live", "polite");
    await expect(message(page)).toBeHidden();
    await expect(search(page)).toBeFocused();
    await search(page).fill("usd");
    await expect(live(page)).toHaveText("1 currency");
    await page.keyboard.press("Enter");
    await expect(result(page)).toHaveText("1.00 USD = 34.71 TRY");
  });

  test("TR: 'dolar' finds USD; Turkish İ", async ({ page }) => {
    await open(page, "/tr/");
    await chip(page).click();
    await expect(search(page)).toBeFocused();
    await expect(search(page)).toHaveAccessibleName("Para birimi ara");
    await search(page).pressSequentially("dolar");
    await expect(visibleRows(page)).toHaveCount(1);
    await expect(visibleRows(page)).toHaveAttribute("data-code", "USD");
    await expect(live(page)).toHaveText("1 para birimi");
    await search(page).fill("İNGİLİZ");
    await expect(visibleRows(page)).toHaveAttribute("data-code", "GBP");
    await search(page).fill("ريال");
    await expect(visibleRows(page)).toHaveCount(3);
  });

  test("Phase-2 search: the message and a link to Currencies, never an error", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await search(page).pressSequentially("UZS");
    await expect(list(page)).toBeHidden();
    await expect(search(page)).toHaveAttribute("aria-expanded", "false");
    await expect(message(page).locator("p")).toHaveText([
      "Uzbekistani som isn't available yet. We only show currencies with a licensed official source.",
    ]);
    await expect(live(page)).toHaveText(
      "Uzbekistani som isn't available yet. We only show currencies with a licensed official source.",
    );
    const link = message(page).getByRole("link", { name: "See the list of currencies" });
    await expect(link).toHaveAttribute("href", "/en/currencies/");
    await expect(search(page)).toBeFocused();
    await expect(page.locator("[role=alert], [aria-invalid=true]")).toHaveCount(0);
    // Enter does nothing (no row to choose).
    await page.keyboard.press("Enter");
    await expect(picker(page)).toBeVisible();
    await expect(result(page)).toHaveText("1.00 USD = 34.71 TRY");
    await link.click();
    await expect(page).toHaveURL(fx("/en/currencies/"));
  });

  test("TR Phase-2 'Özbek somu' uses the Turkish name", async ({ page }) => {
    await open(page, "/tr/");
    await chip(page).click();
    await search(page).fill("Özbek somu");
    await expect(message(page).locator("p")).toHaveText([
      "Özbekistan somu henüz kullanılamıyor. Yalnızca lisanslı resmî bir kaynağı olan para birimlerini gösteriyoruz.",
    ]);
    await expect(message(page).getByRole("link")).toHaveAttribute("href", "/tr/currencies/");
  });

  test("no match: 'No currency found' and the link", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await search(page).pressSequentially("xyz");
    await expect(message(page).locator("p")).toHaveText(["No currency found"]);
    await expect(live(page)).toHaveText("No currency found");
    await expect(message(page).getByRole("link", { name: "See the list of currencies" })).toBeVisible();
    await search(page).fill("");
    await expect(visibleRows(page)).toHaveCount(14);
    await expect(message(page)).toBeHidden();
  });

  test("pointer down outside closes without moving focus; Tab out closes", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await expect(picker(page)).toBeVisible();
    await page.locator("h1").click(); // outside the picker (the dropdown covers the result line)
    await expect(picker(page)).toBeHidden();
    await expect(chip(page)).toHaveAttribute("aria-expanded", "false");
    await expect(chip(page)).not.toBeFocused();

    await chip(page, "bottom").click();
    await expect(search(page, "bottom")).toBeFocused();
    await page.keyboard.press("Shift+Tab"); // to Close, still inside
    await expect(picker(page, "bottom")).toBeVisible();
    await page.keyboard.press("Shift+Tab"); // to the chip
    await expect(chip(page, "bottom")).toBeFocused();
    await expect(picker(page, "bottom")).toBeVisible();
    await page.keyboard.press("Shift+Tab"); // to the amount field: focus left
    await expect(picker(page, "bottom")).toBeHidden();
    await expect(page.locator("#converter-bottom")).toBeFocused();
  });

  test("Tab forward out of the search field closes; focus moves on", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await expect(search(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(picker(page)).toBeHidden();
    await expect(chip(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: "Swap currencies" })).toBeFocused();
  });

  test("Escape on Close closes and returns focus to the chip", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await page.keyboard.press("Shift+Tab");
    await expect(picker(page).getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(picker(page)).toBeHidden();
    await expect(chip(page)).toBeFocused();
  });

  test("the panel is a dialog, modal only as the phone sheet", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await expect(picker(page)).toHaveAttribute("role", "dialog");
    await expect(picker(page)).toHaveAccessibleName("Search currencies");
    expect(await picker(page).getAttribute("aria-modal")).toBeNull();
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 844 });
    await chip(page).click();
    await expect(picker(page)).toHaveAttribute("aria-modal", "true");
  });

  test("choosing the current currency just closes; the fields keep their text", async ({ page }) => {
    await open(page, "/en/");
    await page.locator("#converter-top").fill("12a");
    await chip(page).click();
    await list(page).locator('[data-code="USD"]').click();
    await expect(picker(page)).toBeHidden();
    await expect(page.locator("#converter-top")).toHaveValue("12a");
    await expect(page.locator("#converter-top")).toHaveAttribute("aria-invalid", "true");
  });

  test("Shift+Home in the search field selects text, not a row", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await search(page).pressSequentially("eu");
    await expect(search(page)).toHaveAttribute("aria-activedescendant", "converter-top-option-eur");
    await page.keyboard.press("Shift+Home");
    expect(await search(page).evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 2]);
  });

  test("the count is announced once, 500 ms after the last keystroke", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await search(page).pressSequentially("dinar");
    expect(await live(page).textContent()).toBe("");
    await expect(live(page)).toHaveText("3 currencies");
  });

  test("the chip toggles the picker closed", async ({ page }) => {
    await open(page, "/en/");
    await chip(page).click();
    await expect(picker(page)).toBeVisible();
    await chip(page).click();
    await expect(picker(page)).toBeHidden();
    await expect(chip(page)).toHaveAttribute("aria-expanded", "false");
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`dropdown open: no axe violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, "/en/");
      await chip(page).click();
      await page.keyboard.press("ArrowDown");
      await expectNoAxeViolations(page);
      await search(page).fill("xyz");
      await expectNoAxeViolations(page);
    });
  }
});
