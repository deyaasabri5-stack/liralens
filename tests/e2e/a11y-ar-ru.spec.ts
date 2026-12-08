import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  A11Y_TEMPLATES,
  ARABIC,
  SCRIPT_OF,
  expectLangDir,
  expectNoAxeViolations,
  expectShell,
  fx,
  minTarget,
  noSidewaysScroll,
  textContrast,
  tokenHex,
} from "./a11y-helpers";

// Story 7.12: the Arabic and Russian accessibility pass on the fixture build (PUBLIC_LL_FIXTURE_LOCALES=ar,ru).
// One group per row of the spec's I/O matrix: axe + shell + language of parts per template (light and dark),
// touch targets (D4), keyboard in Arabic (D5), live regions (D6), the Stale banner (D7) and rendered
// Arabic contrast (D8). Reflow is in reflow-ar-ru.spec.ts.

type Dict = Record<string, string>;
const readDict = (lang: string): Dict =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));
const DICT = { ar: readDict("ar"), ru: readDict("ru") } as const;
const LANGS = ["ar", "ru"] as const;
const SCHEMES = ["light", "dark"] as const;

/** The fixture Events: 2023-06 has no AR/RU text (falls back to English); 2025-03 is native in AR and RU. */
const FALLBACK_EVENT = "2023-06-fixture-rate-decision";
const NATIVE_EVENT = "2025-03-fixture-rate-decision";

/** A moment in Europe/Istanbul: the fixture build's clock (AED/TRY is stale then). */
const BUILD_NOW = new Date("2026-11-30T09:00:00+03:00");
/** Wed 2 Dec 2026 17:00 Istanbul: the Friday USD/TRY Rate is stale (tests/e2e/stale.spec.ts). */
const WEDNESDAY_LATE = new Date("2026-12-02T17:00:00+03:00");

async function openChart(page: Page, path: string) {
  await page.goto(fx(path));
  const chart = page.locator("[data-rate-chart]").first();
  await chart.scrollIntoViewIfNeeded();
  await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
  await expect(chart).not.toHaveAttribute("aria-busy", "true");
  return chart;
}

async function setRange(page: Page, range: string) {
  await page.locator(`input[data-chart-range][value="${range}"]`).check();
  await expect(page.locator("[data-rate-chart]").first()).toHaveAttribute("data-drawn-range", range);
}

/** Text in `lang`'s script, with the given locator's text. */
async function expectScript(locator: Locator, lang: "ar" | "ru") {
  const text = (await locator.textContent()) ?? "";
  expect(text.trim(), "non-empty").not.toBe("");
  expect(text, `${lang} script`).toMatch(SCRIPT_OF[lang]);
}

// ---------------------------------------------------------------------------------------------
// Axe per template: zero violations, one h1, landmarks, lang/dir incl. language of parts.
// ---------------------------------------------------------------------------------------------
for (const lang of LANGS) {
  for (const scheme of SCHEMES) {
    test.describe(`/${lang}/ axe and shell (${scheme})`, () => {
      // The browser speaks the page language: no switch-suggestion notice.
      test.use({ locale: lang, colorScheme: scheme });

      for (const template of A11Y_TEMPLATES) {
        test(`/${lang}/${template}: no WCAG 2.1 A/AA violations, one h1, landmarks, lang/dir`, async ({ page }) => {
          await page.goto(fx(`/${lang}/${template}`));
          await page.waitForLoadState("networkidle");
          await expectShell(page, DICT[lang]["Nav.main"]!);
          await expectLangDir(page, lang);
          await expectNoAxeViolations(page);
        });
      }
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Touch targets (D4): at least 44×44 in AR and RU, on a 320px phone and on a desktop.
// ---------------------------------------------------------------------------------------------
for (const lang of LANGS) {
  test.describe(`/${lang}/ touch targets`, () => {
    test.use({ locale: lang });

    for (const viewport of [
      { width: 320, height: 740 },
      { width: 1280, height: 800 },
    ]) {
      test(`${viewport.width}px: Range chips, Events in this range rows, nav items and language switcher items`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await openChart(page, `/${lang}/currency/usd/`);
        await minTarget(page.locator(".rate-chart__chip"), 44, "Range chip");
        await setRange(page, "5Y");
        await minTarget(page.locator(".events-in-range__link:visible"), 44, "Events in this range row");
        await minTarget(page.locator(".nav-bar__link"), 44, "nav item");
        await page.locator(".lang-switcher summary").click();
        await minTarget(page.locator(".lang-switcher summary"), 44, "language switcher");
        await minTarget(page.locator(".lang-switcher__menu a"), 44, "language switcher item");
      });

      test(`${viewport.width}px: Horizon chips`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(fx(`/${lang}/outlook/usd/`));
        await minTarget(page.locator(".outlook-chart__chip"), 44, "Horizon chip");
      });

      test(`${viewport.width}px: Share on a native Event page`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(fx(`/${lang}/events/${NATIVE_EVENT}/`));
        await expect(page.locator("[data-share-button]")).toBeVisible();
        await minTarget(page.locator("[data-share-button]"), 44, "Share");
      });
    }

    test("phone: the Event sheet's Close", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await openChart(page, `/${lang}/currency/usd/`);
      await setRange(page, "5Y");
      await page.locator(`[data-chart-markers] a.rate-chart__marker[data-event-id="${FALLBACK_EVENT}"]`).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await minTarget(page.locator(".event-sheet__close"), 44, "sheet Close");
      await expect(page.locator(".event-sheet__close")).toHaveAccessibleName(DICT[lang]["EventSheet.close"]!);
    });
  });

  // The switch-suggestion notice shows for a visitor whose browser speaks the other language.
  const other = lang === "ar" ? "ru" : "ar";
  test.describe(`/${lang}/ with a ${other} browser: the language notice`, () => {
    test.use({ locale: other });

    test(`the ${other} notice's dismiss X is at least 44×44, in ${other}; dismissing keeps focus sensible`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await page.goto(fx(`/${lang}/`));
      const notice = page.locator(`[data-notice-lang="${other}"]`);
      await expect(notice).toBeVisible();
      await expect(notice).toHaveAttribute("role", "status");
      await expect(notice).toHaveAttribute("lang", other);
      await expect(notice).toHaveAttribute("dir", other === "ar" ? "rtl" : "ltr");
      // Written in the suggested language (the reader's), as the UX asks.
      await expectScript(notice, other);
      const dismiss = notice.locator(".lang-notice__dismiss");
      await minTarget(dismiss, 44, "language-notice dismiss X");
      await expect(dismiss).toHaveAccessibleName(DICT[other]["LangNotice.dismiss"]!);
      await noSidewaysScroll(page);
      await dismiss.click();
      await expect(notice).toBeHidden();
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Keyboard in Arabic (D5), desktop.
// ---------------------------------------------------------------------------------------------
test.describe("keyboard in Arabic (desktop 1280×800)", () => {
  test.use({ locale: "ar", viewport: { width: 1280, height: 800 } });

  /** What Tab focuses: its box, the box that shows the ring, and that ring's computed outline. */
  async function focusedInfo(page: Page) {
    return page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const box = el.getBoundingClientRect();
      // A visually hidden control (a radio in a chip) shows its ring on the chip around it.
      const ringEl = box.width <= 2 || box.height <= 2 ? (el.closest("label") ?? el.parentElement ?? el) : el;
      const s = getComputedStyle(ringEl);
      const r = ringEl.getBoundingClientRect();
      return {
        id: `${el.tagName.toLowerCase()}.${String(el.className)}${el.id ? `#${el.id}` : ""}`,
        x: r.x,
        right: r.right,
        y: r.y,
        bottom: r.bottom,
        top: r.top + window.scrollY,
        height: r.height,
        visible: r.width > 0 && r.height > 0,
        outlineStyle: s.outlineStyle,
        outlineWidth: parseFloat(s.outlineWidth),
        boxShadow: s.boxShadow,
      };
    });
  }

  for (const path of ["/ar/", "/ar/currency/usd/", "/ar/outlook/usd/"]) {
    test(`${path}: Tab reaches every control with a 2px ring; controls on one row run right to left`, async ({ page }) => {
      await page.goto(fx(path));
      await page.waitForLoadState("networkidle");
      const seen: NonNullable<Awaited<ReturnType<typeof focusedInfo>>>[] = [];
      for (let i = 0; i < 250; i++) {
        await page.keyboard.press("Tab");
        const info = await focusedInfo(page);
        if (info === null) break;
        if (seen.length > 0 && info.id === seen[0]!.id && i > 2) break;
        seen.push(info);
      }
      expect(seen.length, "focusable controls").toBeGreaterThan(5);
      // The first Tab reaches the skip link.
      expect(seen[0]!.id).toContain("skip-link");
      for (const s of seen) {
        expect(s.outlineStyle, `${s.id} focus ring`).not.toBe("none");
        expect(s.outlineWidth, `${s.id} focus ring width`).toBeGreaterThanOrEqual(2);
      }
      // Consecutive controls on one visual row (same top, same height band) move right to left.
      const wrong: string[] = [];
      let rowPairs = 0;
      for (let i = 1; i < seen.length; i++) {
        const a = seen[i - 1]!;
        const b = seen[i]!;
        if (!a.visible || !b.visible) continue;
        const sameRow = Math.abs(a.top - b.top) < 4 && Math.abs(a.height - b.height) < 4;
        if (!sameRow) continue;
        rowPairs++;
        if (b.right > a.right + 1) wrong.push(`${a.id} → ${b.id}`);
      }
      expect(wrong).toEqual([]);
      // At least the Navigation bar's items share a row.
      expect(rowPairs).toBeGreaterThanOrEqual(3);
    });

    test(`${path}: the language menu opens with Enter, Esc closes it and returns focus`, async ({ page }) => {
      await page.goto(fx(path));
      const summary = page.locator(".lang-switcher summary");
      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(summary).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Tab");
      await expect(page.locator(".lang-switcher__menu a").first()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(summary).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator(".lang-switcher__menu")).toBeHidden();
      await expect(summary).toBeFocused();
    });
  }

  test("/ar/currency/usd/: the Event panel takes focus and Esc returns it to the marker", async ({ page }) => {
    await openChart(page, "/ar/currency/usd/");
    await setRange(page, "5Y");
    const marker = page.locator(`[data-chart-markers] a.rate-chart__marker[data-event-id="${FALLBACK_EVENT}"]`);
    await marker.focus();
    await page.keyboard.press("Enter");
    const panel = page.locator("[data-event-sheet]");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("heading", { level: 2 })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(marker).toBeFocused();
  });

  test("/ar/outlook/usd/: Horizon chips are one radio group moved by the arrow keys", async ({ page }) => {
    await page.goto(fx("/ar/outlook/usd/"));
    const checked = page.locator("[data-outlook-chips] input:checked");
    await checked.focus();
    const before = await checked.inputValue();
    await page.keyboard.press("ArrowLeft");
    const after = await page.locator("[data-outlook-chips] input:checked").inputValue();
    expect(after).not.toBe(before);
    await expect(page.locator("[data-outlook-chips] input:checked")).toBeFocused();
  });
});

// ---------------------------------------------------------------------------------------------
// Live regions (D6): Interface Language text, focus unchanged; fallback parts carry lang (+dir).
// ---------------------------------------------------------------------------------------------
for (const lang of LANGS) {
  test.describe(`/${lang}/ live regions`, () => {
    test.use({ locale: lang });

    test("Converter result: localized, focus stays in the amount field", async ({ page }) => {
      await page.goto(fx(`/${lang}/`));
      await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
      const top = page.locator('[data-field="top"] [data-amount]');
      await top.focus();
      await top.fill("2500");
      const live = page.locator("[data-live]");
      await expect(live).toHaveAttribute("aria-live", "polite");
      await expect(live).toHaveText(/TRY/);
      await expectScript(live, lang);
      await expect(top).toBeFocused();
    });

    test("Currency picker result count: localized, focus stays in the search field", async ({ page }) => {
      await page.goto(fx(`/${lang}/`));
      await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
      await page.locator('[data-field="top"] [data-chip]').click();
      const search = page.locator("#converter-top-search");
      await expect(search).toBeFocused();
      await search.pressSequentially("usd");
      const live = page.locator("#converter-top-picker [data-picker-live]");
      await expect(live).toHaveAttribute("aria-live", "polite");
      await expect(live).not.toHaveText("");
      await expectScript(live, lang);
      await expect(search).toBeFocused();
    });

    test("Share Toast: localized, role=status, focus stays on Share", async ({ page }) => {
      await page.addInitScript(() => {
        delete (Navigator.prototype as { share?: unknown }).share;
        Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get: () => ({ writeText: async () => {} }) });
      });
      await page.goto(fx(`/${lang}/events/${NATIVE_EVENT}/`));
      const button = page.locator("[data-share-button]");
      await button.focus();
      await page.keyboard.press("Enter");
      const message = page.locator("[data-toast-message]");
      await expect(message).toHaveText(DICT[lang]["Share.copied"]!);
      await expect(page.locator("[data-toast]")).toHaveAttribute("role", "status");
      await expectScript(message, lang);
      await expect(button).toBeFocused();
    });

    test("Stale banner: built stale, present after load; found stale in the browser, announced; both localized, focus untouched", async ({ page }) => {
      // AED/TRY is built stale: the banner is there from the start, with no live role (StaleBanner.astro).
      // (With a Rate, the Rate Date line is always built; stale, it is the banner.)
      await page.clock.setFixedTime(BUILD_NOW);
      await page.goto(fx(`/${lang}/currency/aed/`));
      await page.waitForLoadState("load");
      const banner = page.locator("[data-stale-banner] > .stale-banner");
      await expect(banner).toBeVisible();
      await expectScript(banner, lang);
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
      // USD/TRY is built fresh (the quiet Rate Date line, not announced); on a late Wednesday the
      // browser fills the line's role="status" warning span in place.
      await page.clock.setFixedTime(WEDNESDAY_LATE);
      await page.goto(fx(`/${lang}/currency/usd/`));
      await page.waitForLoadState("load");
      await expect(page.locator("[data-stale-banner] [data-stale-text]")).toHaveAttribute("role", "status");
      expect(await page.locator("[data-stale-banner] [data-fresh-text]").evaluate((el) => el.closest("[role=status], [aria-live]"))).toBeNull();
      await expect(banner).toBeVisible();
      await expectScript(banner, lang);
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    });

    test("Missing-translation notice: role=status, in the Interface Language", async ({ page }) => {
      await page.goto(fx(`/${lang}/events/${FALLBACK_EVENT}/`));
      const notice = page.locator("[data-translation-notice]").first();
      await expect(notice).toBeVisible();
      await expect(notice).toHaveAttribute("role", "status");
      await expectScript(notice, lang);
      expect(await notice.getAttribute("lang")).toBeNull();
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    });

    test("Crosshair: the English peg text is a child span with lang=en" + (lang === "ar" ? " dir=ltr" : ""), async ({ page }) => {
      const chart = await openChart(page, `/${lang}/currency/jod/`);
      await expect(chart).toHaveAttribute("data-peg-lang", "en");
      const plot = chart.locator("[data-chart-plot]");
      await plot.focus();
      await page.keyboard.press("End");
      const live = chart.locator(".rate-chart__live");
      const span = live.locator('span[lang="en"]');
      await expect(span).toHaveText("Calculated from USD/TRY and the official USD peg.");
      if (lang === "ar") await expect(span).toHaveAttribute("dir", "ltr");
      else expect(await span.getAttribute("dir")).toBeNull();
      // The rest of the announcement is in the Interface Language, with no lang of its own.
      const own = await live.evaluate((el) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(""));
      expect(own).toMatch(SCRIPT_OF[lang]);
      await expect(plot).toBeFocused();
    });

    test("Crosshair: a fallback (English) Event title is a child span with lang=en" + (lang === "ar" ? " dir=ltr" : ""), async ({ page }) => {
      const chart = await openChart(page, `/${lang}/currency/usd/`);
      await setRange(page, "5Y");
      const plot = chart.locator("[data-chart-plot]");
      await plot.focus();
      // The first step key places the crosshair (on the last day); Home then moves it to the first.
      await page.keyboard.press("End");
      await page.keyboard.press("Home");
      await page.keyboard.press("]");
      await expect(plot).toHaveAttribute("data-crosshair-date", "2023-06-22");
      const live = chart.locator(".rate-chart__live");
      const span = live.locator('span[lang="en"]');
      await expect(span).toHaveCount(1);
      await expect(span).not.toHaveText(SCRIPT_OF[lang]);
      if (lang === "ar") await expect(span).toHaveAttribute("dir", "ltr");
      else expect(await span.getAttribute("dir")).toBeNull();
      await expect(live).toContainText(lang === "ar" ? "الحدث:" : "событие:");
      await expect(plot).toBeFocused();
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Stale (D7): /ar|ru/currency/aed/ — localized banner above the Rate header, not dismissible, Rates shown.
// ---------------------------------------------------------------------------------------------
for (const lang of LANGS) {
  test.describe(`/${lang}/currency/aed/ Stale banner`, () => {
    test.use({ locale: lang });

    for (const scheme of SCHEMES) {
      test(`${scheme}: localized banner above the Rate header, no dismiss, Rate and Rate Date shown, axe clean`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.clock.setFixedTime(BUILD_NOW);
        await page.goto(fx(`/${lang}/currency/aed/`));
        await page.waitForLoadState("load");
        const container = page.locator("[data-stale-banner]");
        const banner = container.locator(".stale-banner");
        await expect(banner).toBeVisible();
        const prefix = DICT[lang]["Stale.banner"]!.split("{date}")[0]!;
        await expect(banner).toContainText(prefix);
        await expect(banner).toContainText(lang === "ar" ? "أكتوبر" : "окт");
        await expect(container.getByRole("button")).toHaveCount(0);
        const above = await container.evaluate((el) => {
          const header = document.querySelector("[data-rate-header]");
          return header !== null && (el.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        });
        expect(above).toBe(true);
        const bannerBox = (await banner.boundingBox())!;
        const headerBox = (await page.locator("[data-rate-header]").first().boundingBox())!;
        expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(headerBox.y + 1);
        await expect(page.locator(".rate-header__value").first()).toHaveText(/\d+[.,]\d{4}/);
        await expect(page.locator("[data-rate-caption]").first()).toContainText(lang === "ar" ? "أكتوبر" : "окт");
        await expectNoAxeViolations(page);
      });
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Arabic contrast (D8): rendered Arabic text at caption/label/body/title sizes, ≥4.5:1 on each background.
// ---------------------------------------------------------------------------------------------
test.describe("Arabic text contrast (rendered)", () => {
  test.use({ locale: "ar" });

  /** Samples: [page, selector, size role, background token]. Each selector holds Arabic text. */
  const SAMPLES = [
    ["/ar/", "h1", "title", "--color-bg"],
    ["/ar/", ".nav-bar__label", "caption", "--color-surface"],
    ["/ar/currency/usd/", ".change-badge--up .change-badge__vs, .change-badge--down .change-badge__vs", "label", "tint"],
    ["/ar/currency/usd/", ".rate-header__caption", "caption", "--color-bg"],
    ["/ar/currency/aed/", ".stale-banner [data-stale-text]", "body", "--color-warning-bg"],
    [`/ar/events/${FALLBACK_EVENT}/`, "[data-translation-notice] > span", "body", "--color-warning-bg"],
    ["/ar/about/", "main p", "body", "--color-bg"],
    ["/ar/currencies/", ".currency-list__link", "label", "--color-bg"],
    ["/ar/learn/", "main h2, main h3", "title", "--color-surface"],
  ] as const;

  for (const scheme of SCHEMES) {
    test(`${scheme}: every sample is at least 4.5:1, and the backgrounds cover bg, surface, warning-bg and a Change tint`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.clock.setFixedTime(BUILD_NOW);
      const covered = new Set<string>();
      const failures: string[] = [];
      for (const [path, selector, role, token] of SAMPLES) {
        await page.goto(fx(path));
        await page.waitForLoadState("load");
        const el = page.locator(selector).filter({ hasText: ARABIC }).first();
        await expect(el, `${path} ${selector}`).toBeVisible();
        const c = await textContrast(el);
        const wantBg =
          token === "tint"
            ? [await tokenHex(page, "--color-up-tint"), await tokenHex(page, "--color-down-tint")]
            : [await tokenHex(page, token)];
        expect(wantBg, `${path} ${selector}: background ${c.bg}`).toContain(c.bg);
        covered.add(token);
        if (c.ratio < 4.5) failures.push(`${path} ${selector} (${role}, ${c.size}): ${c.fg} on ${c.bg} = ${c.ratio.toFixed(2)}`);
      }
      expect(failures).toEqual([]);
      expect([...covered].sort()).toEqual(["--color-bg", "--color-surface", "--color-warning-bg", "tint"]);
    });
  }
});
