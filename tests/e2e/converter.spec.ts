import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { existsSync, readFileSync } from "node:fs";
import { formatAmount, formatRate, formatRateDate } from "../../src/i18n/format";

// Story 1.14: the Converter on /tr/ and /en/ (currency choice through the Story 1.15 picker). Most tests run on the fixture build (synthetic data
// from tests/fixtures/site-data, served on FIXTURE_ORIGIN); the last block checks the real build
// against data/latest.json.

const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

const conv = (page: Page) => page.locator("[data-converter]");
const top = (page: Page) => page.locator("#converter-top");
const bottom = (page: Page) => page.locator("#converter-bottom");
const result = (page: Page) => page.locator("[data-result]");
const caption = (page: Page) => page.locator("[data-caption]");
const notes = (page: Page) => page.locator("[data-notes] p");
const live = (page: Page) => page.locator("[data-live]");

/** Opens a chip's picker and chooses `code` with the pointer. */
async function choose(page: Page, side: "top" | "bottom", code: string) {
  await page.locator(`[data-field="${side}"] [data-chip]`).click();
  await page.locator(`#converter-${side}-list [data-code="${code}"]`).click();
}

/** Waits for the client script to be ready (it sets nothing visible, so wait for module load). */
async function open(page: Page, path: string) {
  await page.goto(fx(path));
  await page.waitForLoadState("load");
}

test.describe("Converter (fixture data)", () => {
  test("EN: default state, typing in either field", async ({ page }) => {
    await open(page, "/en/");
    await expect(page.getByRole("heading", { level: 2, name: "Converter" })).toBeVisible();
    await expect(page.getByLabel("Amount in USD")).toHaveValue("1.00");
    await expect(page.getByLabel("Amount in TRY")).toHaveValue("34.71");
    await expect(result(page)).toHaveText("1.00 USD = 34.71 TRY");
    await expect(caption(page)).toHaveText("1 USD = 34.7140 TRY · TCMB EVDS · 27 Nov 2026");
    await expect(page.getByRole("button", { name: "Currency: US dollar, change" })).toBeVisible();
    await expect(top(page)).toHaveAttribute("inputmode", "decimal");
    await expect(top(page)).toHaveAttribute("autocomplete", "off");

    await top(page).fill("2,500.50");
    await expect(bottom(page)).toHaveValue("86,802.36");
    await expect(result(page)).toHaveText("2,500.50 USD = 86,802.36 TRY");
    await expect(caption(page)).toHaveText("1 USD = 34.7140 TRY · TCMB EVDS · 27 Nov 2026");

    await bottom(page).fill("34.714");
    await expect(top(page)).toHaveValue("1.00");
    await expect(result(page)).toHaveText("1.00 USD = 34.71 TRY");
  });

  test("TR: Turkish separators, blur reformats", async ({ page }) => {
    await open(page, "/tr/");
    await expect(page.getByRole("heading", { level: 2, name: "Çevirici" })).toBeVisible();
    await expect(page.getByLabel("USD cinsinden tutar")).toHaveValue("1,00");
    await top(page).fill("2.500");
    await expect(bottom(page)).toHaveValue("86.785,00");
    await top(page).blur();
    await expect(top(page)).toHaveValue("2.500,00");
    await expect(result(page)).toHaveText("2.500,00 USD = 86.785,00 TRY");
    await expect(caption(page)).toHaveText("1 USD = 34,7140 TRY · TCMB EVDS · 27 Kasım 2026");
  });

  test("swap: currencies change places, the top amount stays, the pair is remembered", async ({ page }) => {
    await open(page, "/en/");
    await top(page).fill("34.714");
    // Leaving the field reformats it; the amount itself stays at full precision.
    await page.getByRole("button", { name: "Swap currencies" }).click();
    await expect(page.getByLabel("Amount in TRY")).toHaveValue("34.71");
    await expect(page.getByLabel("Amount in USD")).toHaveValue("1.00");
    await expect(result(page)).toHaveText("34.71 TRY = 1.00 USD");
    expect(await page.evaluate(() => localStorage.getItem("ll.lastPair"))).toBe("TRY/USD");
    const box = await page.getByRole("button", { name: "Swap currencies" }).boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  test("select a currency: chip, label and result update; the picker closes", async ({ page }) => {
    await open(page, "/en/");
    const chip = page.locator('[data-field="top"] [data-chip]');
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await chip.click();
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    const listbox = page.locator("#converter-top-list");
    await expect(listbox).toBeVisible();
    await expect(listbox.getByRole("option")).toHaveCount(14);
    // Story 5.1: the Lira Basket is never convertible.
    await expect(listbox.locator('[data-code="BASKET"]')).toHaveCount(0);
    await listbox.locator('[data-code="SAR"]').click();
    await expect(listbox).toBeHidden();
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: "Currency: Saudi riyal, change" })).toBeFocused();
    await expect(page.getByLabel("Amount in SAR")).toBeVisible();
    await expect(result(page)).toHaveText("1.00 SAR = 9.25 TRY");
    await expect(caption(page)).toHaveText("1 SAR = 9.2500 TRY · TCMB EVDS · 26 Nov 2026");

    // Cross with different dates: SAR → EUR.
    await choose(page, "bottom", "EUR");
    await expect(result(page)).toHaveText("1.00 SAR = 0.25 EUR");
    await expect(caption(page)).toHaveText("1 SAR = 0.2467 EUR · TCMB EVDS · 26 Nov 2026; TCMB EVDS · 27 Nov 2026");
    await expect(notes(page)).toHaveText([
      "Calculated through TRY from SAR/TRY and EUR/TRY (TCMB EVDS · 26 Nov 2026; TCMB EVDS · 27 Nov 2026).",
    ]);
  });

  test("sources differ (GBP→USD) and the peg (JOD)", async ({ page }) => {
    await open(page, "/en/");
    await choose(page, "top", "GBP");
    await choose(page, "bottom", "USD");
    await expect(caption(page)).toHaveText("1 GBP = 1.2387 USD · ECB · 27 Nov 2026; TCMB EVDS · 27 Nov 2026");
    await expect(notes(page)).toHaveText([
      "Calculated through TRY from GBP/TRY and USD/TRY (ECB · 27 Nov 2026; TCMB EVDS · 27 Nov 2026).",
      "Calculated from ECB EUR/GBP and ECB EUR/TRY.",
    ]);
    await choose(page, "bottom", "JOD");
    await expect(notes(page)).toContainText(["Calculated from USD/TRY and the official USD peg."]);
    await choose(page, "top", "TRY");
    await expect(notes(page)).toHaveText(["Calculated from USD/TRY and the official USD peg."]);
  });

  test("same currency, empty and 0", async ({ page }) => {
    await open(page, "/en/");
    await choose(page, "bottom", "USD");
    await top(page).fill("5");
    await expect(result(page)).toHaveText("5.00 USD = 5.00 USD");
    await expect(caption(page)).toHaveText("1 USD = 1.0000 USD");
    expect(await page.evaluate(() => localStorage.getItem("ll.lastPair"))).toBeNull();

    await top(page).fill("");
    await expect(bottom(page)).toHaveValue("");
    await expect(result(page)).toHaveText("—");
    await expect(page.locator("[data-error]:visible")).toHaveCount(0);

    await top(page).fill("0");
    await expect(result(page)).toHaveText("0.00 USD = 0.00 USD");
  });

  for (const raw of ["12a", "1,2,3", "-5", "1234567890123"]) {
    test(`invalid ${JSON.stringify(raw)}: inline message, aria-invalid, last result kept`, async ({ page }) => {
      await open(page, "/en/");
      await top(page).fill("2");
      await expect(result(page)).toHaveText("2.00 USD = 69.43 TRY");
      await top(page).fill(raw);
      const error = page.locator("#converter-top-error");
      await expect(error).toBeVisible();
      await expect(error).toHaveText("Enter a number like 2,500.50");
      await expect(error.locator("svg")).toHaveAttribute("aria-hidden", "true");
      await expect(top(page)).toHaveAttribute("aria-invalid", "true");
      await expect(top(page)).toHaveAttribute("aria-describedby", "converter-top-error");
      await expect(page.getByRole("textbox", { name: "Amount in USD" })).toHaveAccessibleDescription(
        "Enter a number like 2,500.50",
      );
      await expect(bottom(page)).toHaveValue("69.43");
      await expect(result(page)).toHaveText("2.00 USD = 69.43 TRY");
      const color = await error.evaluate((el) => {
        const probe = document.createElement("span");
        probe.style.color = "var(--color-down)";
        document.body.append(probe);
        const down = getComputedStyle(probe).color;
        probe.remove();
        return { own: getComputedStyle(el).color, down };
      });
      expect(color.own).toBe(color.down);

      await top(page).fill("3");
      await expect(error).toBeHidden();
      await expect(top(page)).not.toHaveAttribute("aria-invalid", /.*/);
    });
  }

  test("invalid top, then swap or a new currency: the top shows the last valid amount, no error", async ({ page }) => {
    await open(page, "/en/");
    await top(page).fill("2");
    await top(page).fill("12a");
    await expect(top(page)).toHaveAttribute("aria-invalid", "true");
    await page.getByRole("button", { name: "Swap currencies" }).click();
    await expect(page.getByLabel("Amount in TRY")).toHaveValue("2.00");
    await expect(top(page)).not.toHaveAttribute("aria-invalid", /.*/);
    await expect(page.locator("#converter-top-error")).toBeHidden();
    await expect(result(page)).toHaveText("2.00 TRY = 0.06 USD");

    await top(page).fill("x");
    await choose(page, "top", "EUR");
    await expect(top(page)).toHaveValue("2.00");
    await expect(page.locator("#converter-top-error")).toBeHidden();
    await expect(result(page)).toHaveText("2.00 EUR = 2.16 USD");
  });

  test("no rate: a bottom amount is kept and converts once the pair has a Rate", async ({ page }) => {
    await open(page, "/en/");
    await choose(page, "top", "KZT");
    await top(page).fill("5");
    await bottom(page).fill("100");
    await expect(top(page)).toHaveValue("5.00"); // reformatted on blur, not blanked
    await expect(result(page)).toHaveText("—");
    await choose(page, "top", "USD");
    await expect(bottom(page)).toHaveValue("100.00");
    await expect(top(page)).toHaveValue("2.88");
    await expect(result(page)).toHaveText("2.88 USD = 100.00 TRY");
  });

  test("TR invalid message", async ({ page }) => {
    await open(page, "/tr/");
    await top(page).fill("2.5");
    await expect(page.locator("#converter-top-error")).toHaveText("2.500,50 gibi bir sayı girin");
  });

  test("no rate (KZT): — and the no-rate text, no number", async ({ page }) => {
    await open(page, "/en/");
    await choose(page, "top", "KZT");
    await expect(result(page)).toHaveText("—");
    await expect(page.locator("[data-no-rate]")).toHaveText("No official rate for KZT/TRY has been published yet.");
    await expect(caption(page)).toBeHidden();
    await expect(bottom(page)).toHaveValue("");
  });

  test("live region: announced 500 ms after the last change; the result line is not live", async ({ page }) => {
    await open(page, "/en/");
    await expect(live(page)).toHaveAttribute("aria-live", "polite");
    expect(await result(page).getAttribute("aria-live")).toBeNull();
    const immediate = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>("#converter-top")!;
      input.value = "2,500.50";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return document.querySelector("[data-live]")!.textContent;
    });
    expect(immediate).toBe("");
    await expect(live(page)).toHaveText("2,500.50 USD = 86,802.36 TRY, TCMB EVDS, 27 Nov 2026");
  });

  test("keyboard only: type, open the picker, search, choose, swap; focus never jumps", async ({ page }) => {
    await open(page, "/en/");
    await top(page).focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("10");
    await page.keyboard.press("Tab");
    await expect(top(page)).toHaveValue("10.00");
    const chip = page.locator('[data-field="top"] [data-chip]');
    await expect(chip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    const search = page.locator("#converter-top-search");
    await expect(search).toBeFocused();
    await page.keyboard.type("eur");
    await page.keyboard.press("Enter");
    await expect(search).toBeHidden();
    await expect(page.getByRole("button", { name: "Currency: euro, change" })).toBeFocused();
    await expect(page.locator('[data-field="top"] [data-chip]')).toHaveText("euro");
    await expect(result(page)).toHaveText("10.00 EUR = 375.00 TRY");
    await page.keyboard.press("Tab");
    const swap = page.getByRole("button", { name: "Swap currencies" });
    await expect(swap).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(result(page)).toHaveText("10.00 TRY = 0.27 EUR");
    await expect(swap).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(bottom(page)).toBeFocused();
  });

  test("Escape closes the picker and returns to the chip", async ({ page }) => {
    await open(page, "/en/");
    const chip = page.locator('[data-field="bottom"] [data-chip]');
    await chip.click();
    await expect(page.locator("#converter-bottom-search")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("#converter-bottom-picker")).toBeHidden();
    await expect(chip).toBeFocused();
  });

  test("the last pair is restored after a reload", async ({ page }) => {
    await open(page, "/en/");
    await choose(page, "top", "SAR");
    await choose(page, "bottom", "EUR");
    await page.reload();
    await expect(page.getByLabel("Amount in SAR")).toHaveValue("1.00");
    await expect(page.getByLabel("Amount in EUR")).toHaveValue("0.25");
    await expect(result(page)).toHaveText("1.00 SAR = 0.25 EUR");
    await expect(page.locator('#converter-top-list [aria-selected="true"]')).toHaveAttribute("data-code", "SAR");
    await expect(page.locator('#converter-bottom-list [aria-selected="true"]')).toHaveAttribute("data-code", "EUR");
    // A Phase-2 code in storage is ignored.
    await page.evaluate(() => localStorage.setItem("ll.lastPair", "SYP/TRY"));
    await page.reload();
    await expect(result(page)).toHaveText("1.00 USD = 34.71 TRY");
  });

  for (const viewport of [
    { name: "320px", width: 320, height: 640 },
    { name: "400% zoom", width: 320, height: 256 },
  ]) {
    test(`${viewport.name}: fields stacked, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await open(page, "/tr/");
      await top(page).fill("123.456.789,12");
      const boxes = await Promise.all(
        [top(page), page.locator("[data-swap]"), bottom(page)].map(async (l) => (await l.boundingBox())!),
      );
      expect(boxes[0]!.y + boxes[0]!.height).toBeLessThanOrEqual(boxes[1]!.y);
      expect(boxes[1]!.y + boxes[1]!.height).toBeLessThanOrEqual(boxes[2]!.y);
      for (const sel of ["[data-chip]", "#converter-top", "#converter-bottom", "[data-swap]"]) {
        for (const b of await page.locator(sel).all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  }

  for (const path of ["/tr/", "/en/"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} has no WCAG 2.1 A/AA violations in ${scheme} mode (default, open picker, invalid)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await open(page, path);
        await expect(conv(page)).toBeVisible();
        await expectNoAxeViolations(page);
        await page.locator('[data-field="top"] [data-chip]').click();
        await expect(page.locator("#converter-top-picker")).toBeVisible();
        await expectNoAxeViolations(page);
        await page.keyboard.press("Escape");
        await top(page).fill("12a");
        await expectNoAxeViolations(page);
      });
    }
  }

  test("no-rate state has no axe violations", async ({ page }) => {
    await open(page, "/en/");
    await choose(page, "top", "KZT");
    await expectNoAxeViolations(page);
  });
});

test.describe("Converter, real build (EVDS data)", () => {
  // The real build reads data/ as the pipeline wrote it (first EVDS backfill 2026-12-08). The expected
  // numbers come from data/latest.json, so the checks hold after every daily refresh.
  test.skip(!existsSync("data/latest.json"), "no data/latest.json: the real build has no rates");
  const latest = () => JSON.parse(readFileSync("data/latest.json", "utf8")) as Record<string, { latest: { date: string; value: number } }>;
  const rate = (code: string) => latest()[`${code}/TRY`]!.latest;
  // 2 decimals for amounts, 4 for rates, as the page formats them (src/i18n/format.ts).
  const en = (n: number, digits: 2 | 4) => (digits === 2 ? formatAmount(n, "en") : formatRate(n, "en"));
  const tr = (n: number, digits: 2 | 4) => (digits === 2 ? formatAmount(n, "tr") : formatRate(n, "tr"));

  test("/en/ USD→TRY shows the latest EVDS Rate and its Rate Date", async ({ page }) => {
    const usd = rate("USD");
    await page.goto("/en/");
    await expect(page.locator("[data-result]")).toHaveText(`1.00 USD = ${en(usd.value, 2)} TRY`);
    await expect(page.locator("[data-caption]")).toHaveText(`1 USD = ${en(usd.value, 4)} TRY · TCMB EVDS · ${formatRateDate(usd.date, "en")}`);
    await expect(page.locator("[data-no-rate]")).toBeHidden();
  });

  test("/en/ a cross (EUR→USD) and a peg (JOD→TRY) are computed from the same Rates", async ({ page }) => {
    const eur = rate("EUR");
    const usd = rate("USD");
    const jod = rate("JOD");
    await page.goto("/en/");
    await page.waitForLoadState("load");
    await page.locator('[data-field="top"] [data-chip]').click();
    await page.locator('#converter-top-list [data-code="EUR"]').click();
    await page.locator('[data-field="bottom"] [data-chip]').click();
    await page.locator('#converter-bottom-list [data-code="USD"]').click();
    await expect(page.locator("[data-result]")).toHaveText(`1.00 EUR = ${en(eur.value / usd.value, 2)} USD`);
    await expect(page.locator("[data-caption]")).toContainText(`1 EUR = ${en(eur.value / usd.value, 4)} USD · TCMB EVDS · ${formatRateDate(eur.date, "en")}`);
    await page.locator('[data-field="top"] [data-chip]').click();
    await page.locator('#converter-top-list [data-code="JOD"]').click();
    await page.locator('[data-field="bottom"] [data-chip]').click();
    await page.locator('#converter-bottom-list [data-code="TRY"]').click();
    await expect(page.locator("[data-result]")).toHaveText(`1.00 JOD = ${en(jod.value, 2)} TRY`);
  });

  test("/tr/ USD→TRY in Turkish number format", async ({ page }) => {
    const usd = rate("USD");
    await page.goto("/tr/");
    await expect(page.locator("[data-caption]")).toHaveText(`1 USD = ${tr(usd.value, 4)} TRY · TCMB EVDS · ${formatRateDate(usd.date, "tr")}`);
  });
});
