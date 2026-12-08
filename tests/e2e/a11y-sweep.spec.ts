import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import {
  A11Y_TEMPLATES,
  BUILDS,
  REAL_TEMPLATES,
  TR_EN,
  expectControlBoundaries,
  expectFocusRings,
  expectHeadingOrder,
  expectLangDir,
  expectNoAxeViolations,
  expectOutlookBandEdges,
  expectShell,
  expectSkipLinkFirst,
  expectTargets,
  expectTurkishDisclaimerLang,
  fx,
  real,
} from "./a11y-helpers";

// Story 8.7: the automated accessibility sweep for the launch languages (TR, EN) on the real build
// (:4322, TR/EN, flags off) and the fixture build (:4323). Every test title names the build, the page,
// the language, the color scheme and the state, so a failure in deploy.yml names them.
// D2 templates (axe, shell, lang/dir, skip link, headings, Turkish Disclaimer lang), D4 touch targets,
// D5 focus rings, D6 Change signs, D7 control and Outlook band boundaries.
// States are in a11y-states.spec.ts; reflow and reduced motion in reflow-tr-en.spec.ts.

type Dict = Record<string, string>;
const readDict = (lang: string): Dict =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));
const DICT = { tr: readDict("tr"), en: readDict("en") } as const;
const SCHEMES = ["light", "dark"] as const;
const VIEWPORTS = [
  { width: 320, height: 740 },
  { width: 1280, height: 800 },
] as const;

/** Opens `url` and lets the page settle (lazy charts drawn, no busy region). */
async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  // Charts draw lazily when they come into view: on a long page (a real Event Summary at 320px) the
  // chart sits below the fold, so bring each busy region into view first.
  for (const busy of await page.locator('[aria-busy="true"]').all()) await busy.scrollIntoViewIfNeeded().catch(() => undefined);
  await page.waitForFunction(() => document.querySelectorAll('[aria-busy="true"]').length === 0);
}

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

// ---------------------------------------------------------------------------------------------
// D2: every template × tr/en × light/dark × real/fixture.
// ---------------------------------------------------------------------------------------------
for (const build of BUILDS) {
  for (const lang of TR_EN) {
    for (const scheme of SCHEMES) {
      test.describe(`${build.name} build /${lang}/ (${scheme})`, () => {
        // The browser speaks the page language: no switch-suggestion notice.
        test.use({ locale: lang, colorScheme: scheme });

        for (const template of build.templates) {
          test(`${build.name} /${lang}/${template} ${scheme} default: axe A/AA, shell, lang/dir, skip link first, headings, Disclaimer lang`, async ({ page }) => {
            await open(page, build.url(`/${lang}/${template}`));
            await expectShell(page, DICT[lang]["Nav.main"]!);
            await expectLangDir(page, lang);
            await expectTurkishDisclaimerLang(page, lang);
            await expectHeadingOrder(page);
            await expectNoAxeViolations(page);
            await expectSkipLinkFirst(page, DICT[lang]["Shell.skipToContent"]!);
          });
        }
      });
    }
  }
}

// ---------------------------------------------------------------------------------------------
// D4: touch targets on every template, phone and desktop; then the open-state controls.
// ---------------------------------------------------------------------------------------------
for (const build of BUILDS) {
  for (const lang of TR_EN) {
    for (const viewport of VIEWPORTS) {
      test.describe(`${build.name} build /${lang}/ targets at ${viewport.width}×${viewport.height}`, () => {
        test.use({ locale: lang, viewport });

        for (const template of build.templates) {
          test(`${build.name} /${lang}/${template} light ${viewport.width}px: every control at least 44×44`, async ({ page }) => {
            await open(page, build.url(`/${lang}/${template}`));
            await expectTargets(page);
          });
        }
      });
    }
  }
}

// The root pages, outside any /{lang}/: the language picker `/` and the not-found page `/404.html`.
// The picker's own script (which sends the visitor on to a language Home) is served empty, so the
// browser stays on `/`; every other script runs (axe needs scripts on).
for (const build of BUILDS) {
  for (const viewport of VIEWPORTS) {
    test.describe(`${build.name} build root pages at ${viewport.width}×${viewport.height}`, () => {
      test.use({ viewport });

      for (const path of ["/", "/404.html"]) {
        test(`${build.name} ${path} light ${viewport.width}px root: axe A/AA, every control at least 44×44`, async ({ page }) => {
          await page.route("**/_astro/index.astro_astro_type_script_*.js", (route) =>
            route.fulfill({ contentType: "text/javascript", body: "" }),
          );
          await page.goto(build.url(path));
          await page.waitForLoadState("networkidle");
          expect(new URL(page.url()).pathname).toBe(path);
          await expectNoAxeViolations(page);
          await expectTargets(page);
        });
      }
    });
  }
}

for (const lang of TR_EN) {
  for (const viewport of VIEWPORTS) {
    test.describe(`fixture build /${lang}/ open-state targets at ${viewport.width}×${viewport.height}`, () => {
      test.use({ locale: lang, viewport });

      test(`fixture /${lang}/ light ${viewport.width}px, picker open: picker items and search at least 44×44`, async ({ page }) => {
        await page.goto(fx(`/${lang}/`));
        await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
        await page.locator('[data-field="top"] [data-chip]').click();
        await expect(page.locator("#converter-top-search")).toBeFocused();
        await expect(page.locator('#converter-top-list [role="option"]:visible').first()).toBeVisible();
        await expectTargets(page);
      });

      test(`fixture /${lang}/currency/usd/ light ${viewport.width}px, language menu open and table shown: items and "View as table" at least 44×44`, async ({ page }) => {
        await openChart(page, `/${lang}/currency/usd/`);
        await page.locator("[data-chart-table-toggle]").click();
        await expect(page.locator("[data-chart-table] table")).toBeVisible();
        await page.locator(".lang-switcher summary").click();
        await expect(page.locator(".lang-switcher__menu a").first()).toBeVisible();
        await expectTargets(page);
      });

      test(`fixture /${lang}/currency/usd/ light ${viewport.width}px, Event ${viewport.width < 768 ? "sheet" : "panel"} open: Close, Share and links at least 44×44`, async ({ page }) => {
        await openChart(page, `/${lang}/currency/usd/`);
        await setRange(page, "5Y");
        await page.locator('[data-chart-markers] a.rate-chart__marker[data-event-id="2023-06-fixture-rate-decision"]').click();
        const sheet = page.locator("[data-event-sheet]");
        await expect(sheet).toBeVisible();
        await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => undefined));
        await expect(sheet.locator("[data-share-button]")).toBeVisible();
        await expectTargets(page);
      });

      test(`fixture /${lang}/events/2025-03-fixture-rate-decision/ light ${viewport.width}px: Share at least 44×44`, async ({ page }) => {
        await open(page, fx(`/${lang}/events/2025-03-fixture-rate-decision/`));
        await expect(page.locator("[data-share-button]")).toBeVisible();
        await expectTargets(page);
      });

      test(`fixture /${lang}/ light ${viewport.width}px, consent banner shown: Accept and Reject at least 44×44`, async ({ page }) => {
        await page.addInitScript(() => {
          (window as unknown as { __llFakeConsent: boolean }).__llFakeConsent = true;
        });
        await page.route("https://ads.example/**", (route) => route.fulfill({ contentType: "application/javascript", body: "" }));
        await page.route("https://consent.example/**", (route) => route.fulfill({ status: 404, body: "" }));
        await page.goto(fx(`/${lang}/`));
        await expect(page.locator("[data-consent-banner]")).toBeVisible();
        await expectTargets(page);
      });
    });
  }
}

// ---------------------------------------------------------------------------------------------
// D5: focus rings, desktop: Tab through every focusable until focus wraps (cap 250). Dark on the
// five D5 pages; light on every template of both builds.
// ---------------------------------------------------------------------------------------------
const RING_PAGES = ["", "currency/usd/", "outlook/usd/", "learn/fixture-both-languages/", "events/"] as const;

for (const lang of TR_EN) {
  for (const scheme of SCHEMES) {
    test.describe(`fixture build /${lang}/ focus rings (${scheme}, 1280×800)`, () => {
      test.use({ locale: lang, colorScheme: scheme, viewport: { width: 1280, height: 800 } });

      const pages = scheme === "dark" ? [...RING_PAGES] : [...new Set<string>([...RING_PAGES, ...A11Y_TEMPLATES])];
      for (const path of pages) {
        test(`fixture /${lang}/${path} ${scheme} keyboard: every Tab stop shows a ≥2px ring at ≥3:1`, async ({ page }) => {
          await open(page, fx(`/${lang}/${path}`));
          await expectFocusRings(page);
        });
      }
    });
  }

  test.describe(`real build /${lang}/ focus rings (light, 1280×800)`, () => {
    test.use({ locale: lang, colorScheme: "light", viewport: { width: 1280, height: 800 } });

    for (const path of REAL_TEMPLATES) {
      test(`real /${lang}/${path} light keyboard: every Tab stop shows a ≥2px ring at ≥3:1`, async ({ page }) => {
        await open(page, real(`/${lang}/${path}`));
        await expectFocusRings(page);
      });
    }
  });
}

// ---------------------------------------------------------------------------------------------
// D6: Change signs (▲ with +, ▼ with −) and the Event column of the data table.
// ---------------------------------------------------------------------------------------------
const SIGN_PAGES = ["", "currencies/", "currency/usd/", "currency/gbp/", "currency/eur/", "currency/basket/", "currency/aed/", "currency/jod/"] as const;

for (const lang of TR_EN) {
  test.describe(`fixture build /${lang}/ Change signs`, () => {
    test.use({ locale: lang });

    test(`fixture /${lang}/ Home, Currencies and Currency pages light default: ▲ with +, ▼ with −, no arrow when flat; at least one ▼`, async ({ page }) => {
      const seen = { up: 0, down: 0, flat: 0 };
      const bad: string[] = [];
      for (const path of SIGN_PAGES) {
        await page.goto(fx(`/${lang}/${path}`));
        const badges = await page.locator(".change-badge").evaluateAll((els) =>
          els.map((el) => ({
            direction: (el as HTMLElement).dataset.change ?? "",
            arrow: el.querySelector(".change-badge__arrow")?.textContent?.trim() ?? "",
            percent: el.querySelector(".change-badge__percent")?.textContent?.trim() ?? "",
          })),
        );
        for (const b of badges) {
          const where = `/${lang}/${path}: ${b.direction} "${b.arrow} ${b.percent}"`;
          if (b.direction === "up") {
            seen.up++;
            if (b.arrow !== "▲" || !b.percent.startsWith("+")) bad.push(where);
          } else if (b.direction === "down") {
            seen.down++;
            if (b.arrow !== "▼" || !/^[−-]/.test(b.percent)) bad.push(where);
          } else if (b.direction === "flat") {
            seen.flat++;
            if (b.arrow !== "" || /^[+−-]/.test(b.percent)) bad.push(where);
          } else bad.push(`${where}: unknown direction`);
        }
      }
      expect(bad).toEqual([]);
      expect(seen.up, "▲ badges seen").toBeGreaterThan(0);
      expect(seen.down, "▼ badges seen").toBeGreaterThan(0);
    });

    test(`fixture /${lang}/currency/eur/ light 5Y table: Event rows say ${lang === "tr" ? "Olay" : "Event"}`, async ({ page }) => {
      await openChart(page, `/${lang}/currency/eur/`);
      await setRange(page, "5Y");
      await page.locator("[data-chart-table-toggle]").click();
      const table = page.locator("[data-chart-table] table");
      await expect(table.locator('th[scope="col"]').last()).toHaveText(lang === "tr" ? "Olay" : "Event");
      const cells = table.locator("tbody td:last-child").filter({ hasText: /\S/ });
      expect(await cells.count()).toBeGreaterThan(0);
      for (const text of await cells.allTextContents()) expect(text.trim()).toMatch(lang === "tr" ? /^Olay: / : /^Event: /);
    });
  });
}

// ---------------------------------------------------------------------------------------------
// D7: boundaries — unfilled controls have a ≥3:1 border; Outlook band edges are ≥3:1.
// ---------------------------------------------------------------------------------------------
for (const lang of TR_EN) {
  for (const scheme of SCHEMES) {
    test.describe(`fixture build /${lang}/ boundaries (${scheme})`, () => {
      test.use({ locale: lang, colorScheme: scheme });

      test(`fixture /${lang}/ ${scheme} picker open: amount fields, chips and picker search have a ≥3:1 border`, async ({ page }) => {
        await page.goto(fx(`/${lang}/`));
        await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
        await expectControlBoundaries(page);
        await page.locator('[data-field="top"] [data-chip]').click();
        await expect(page.locator("#converter-top-search")).toBeFocused();
        await expectControlBoundaries(page);
      });

      for (const path of ["currencies/", "currency/usd/", "learn/fixture-both-languages/", "events/"]) {
        test(`fixture /${lang}/${path} ${scheme} default: unfilled controls have a ≥3:1 border`, async ({ page }) => {
          await open(page, fx(`/${lang}/${path}`));
          await expectControlBoundaries(page);
        });
      }

      for (const path of ["outlook/usd/", "outlook/gbp/"]) {
        test(`fixture /${lang}/${path} ${scheme} default: Horizon chips bordered ≥3:1 and band edges ≥3:1`, async ({ page }) => {
          await open(page, fx(`/${lang}/${path}`));
          await page.locator("[data-outlook-chart]").first().scrollIntoViewIfNeeded();
          await expect(page.locator(".outlook-chart__edge").first()).toBeAttached();
          await expectControlBoundaries(page);
          await expectOutlookBandEdges(page);
        });
      }
    });
  }
}
