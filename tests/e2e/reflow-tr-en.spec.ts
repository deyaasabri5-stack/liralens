import { expect, test, type Page } from "@playwright/test";
import { BUILDS, REFLOW_MODES, TR_EN, expectReflow, fx, noSidewaysScroll, openInMode } from "./a11y-helpers";

// Story 8.7 (D8, D9): the launch languages reflow on both builds. Every TR/EN template (real build and
// fixture build) in the four 7.12 modes: 320×740, 400% zoom (320×256), 200% text, text spacing — no
// sideways scroll, no clipped text (which also covers the longest Turkish nav, chip and button labels
// wrapping). Then the short screen (header/nav not sticky, Event sheet full screen), a landscape phone
// (800×360: no sideways scroll, charts reflow wider than in portrait) and reduced motion.
// The AR/RU runs stay in reflow-ar-ru.spec.ts.

for (const build of BUILDS) {
  for (const lang of TR_EN) {
    test.describe(`${build.name} build /${lang}/ reflow`, () => {
      // The browser speaks the page language: no switch-suggestion notice.
      test.use({ locale: lang });

      for (const template of build.templates) {
        for (const mode of REFLOW_MODES) {
          test(`${build.name} /${lang}/${template} light ${mode}: no sideways scroll, no clipped text`, async ({ page }) => {
            await openInMode(page, build.url(`/${lang}/${template}`), mode);
            await expectReflow(page);
          });
        }
      }
    });
  }
}

async function openSheet(page: Page, lang: string) {
  const chart = page.locator("[data-rate-chart]");
  await chart.scrollIntoViewIfNeeded();
  await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
  await page.locator('input[data-chart-range][value="5Y"]').check();
  await expect(chart).toHaveAttribute("data-drawn-range", "5Y");
  await page.locator('[data-chart-markers] a.rate-chart__marker[data-event-id="2023-06-fixture-rate-decision"]').click();
  const sheet = page.locator("[data-event-sheet]");
  await expect(sheet, `/${lang}/ sheet`).toBeVisible();
  return sheet;
}

test.describe("short screen (400% zoom, 320×256), TR and EN", () => {
  for (const lang of TR_EN) {
    test.describe(`/${lang}/`, () => {
      test.use({ locale: lang });

      test(`fixture /${lang}/currency/usd/ light 320×256: the header and the Navigation bar are not sticky or fixed`, async ({ page }) => {
        await openInMode(page, fx(`/${lang}/currency/usd/`), "400% zoom");
        for (const sel of ["header", "nav"]) {
          const position = await page.locator(sel).first().evaluate((el) => getComputedStyle(el).position);
          expect(["static", "relative"], `${sel}: ${position}`).toContain(position);
        }
      });

      test(`fixture /${lang}/currency/usd/ light 320×256 Event sheet open: full screen`, async ({ page }) => {
        await openInMode(page, fx(`/${lang}/currency/usd/`), "400% zoom");
        const sheet = await openSheet(page, lang);
        // After its open animation (a 200ms slide).
        await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => undefined));
        const box = (await sheet.boundingBox())!;
        expect(Math.round(box.y)).toBe(0);
        expect(Math.round(box.width)).toBe(320);
        expect(Math.round(box.height)).toBe(256);
        await noSidewaysScroll(page);
      });
    });
  }
});

/** The width of every drawn chart's SVG on the page, in document order. */
async function chartWidths(page: Page, url: string, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.goto(url);
  await page.waitForLoadState("load");
  // Lazy charts draw when they come into view.
  await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
      window.scrollTo(0, y);
      await frame();
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => document.querySelectorAll('[aria-busy="true"]').length === 0);
  await expect(page.locator(":is([data-chart-plot], [data-outlook-plot], [data-series-plot]) svg").first()).toBeAttached();
  // Per chart: its plot container's widest SVG (Plot may add small legend SVGs); 0 when not drawn.
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-chart-plot], [data-outlook-plot], [data-series-plot]")].map((plot) =>
      Math.max(0, ...[...plot.querySelectorAll("svg")].map((svg) => svg.getBoundingClientRect().width)),
    ),
  );
}

test.describe("landscape phone (800×360), TR and EN", () => {
  for (const lang of TR_EN) {
    test.describe(`/${lang}/`, () => {
      test.use({ locale: lang });

      for (const path of ["currency/usd/", "outlook/usd/", "learn/fixture-both-languages/"]) {
        test(`fixture /${lang}/${path} light 800×360 landscape: no sideways scroll; each chart drawn wider than at 360×800 portrait`, async ({ page }) => {
          const portrait = await chartWidths(page, fx(`/${lang}/${path}`), { width: 360, height: 800 });
          const landscape = await chartWidths(page, fx(`/${lang}/${path}`), { width: 800, height: 360 });
          await noSidewaysScroll(page);
          expect(landscape.length, "charts on the page").toBeGreaterThan(0);
          expect(landscape.length).toBe(portrait.length);
          portrait.forEach((w, i) => expect(w, `chart #${i} drawn at 360×800 portrait`).toBeGreaterThan(0));
          landscape.forEach((w, i) => expect(w, `chart #${i} drawn at 800×360 landscape`).toBeGreaterThan(0));
          landscape.forEach((w, i) => expect(w, `chart #${i}: ${w}px landscape vs ${portrait[i]}px portrait`).toBeGreaterThan(portrait[i]!));
        });
      }
    });
  }
});

/** Properties a reduced-motion animation or transition may change (none of them moves anything). */
const CALM_PROPS = ["opacity", "color", "background-color", "border-color", "fill", "stroke"];

/**
 * Story 8.7 (D9): runs `action`, then `settled` (waits for its state change), while sampling
 * `document.getAnimations()` every frame from just before the action until ~400ms after it. Every
 * animation or transition observed may only change CALM_PROPS, an opacity change lasts ≤150ms, no
 * element then has a transform/translate/inset transition with a duration, and html scrolls instantly.
 */
async function expectCalmMotion(page: Page, what: string, action: () => Promise<void>, settled: () => Promise<void>) {
  await page.evaluate(() => {
    const w = window as unknown as { __motion: { what: string; props: string[]; duration: number }[]; __motionDone: Promise<void> };
    w.__motion = [];
    const kebab = (p: string) => p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const seen = new Set<Animation>();
    const sample = () => {
      for (const a of document.getAnimations()) {
        if (seen.has(a)) continue;
        seen.add(a);
        const effect = a.effect as KeyframeEffect | null;
        const props = new Set<string>();
        const transition = (a as CSSTransition).transitionProperty;
        if (transition) props.add(transition);
        else for (const k of effect?.getKeyframes() ?? []) for (const p of Object.keys(k)) if (!["offset", "computedOffset", "easing", "composite"].includes(p)) props.add(kebab(p));
        const target = effect?.target as Element | null;
        w.__motion.push({
          what: `${target?.tagName.toLowerCase() ?? "?"}.${String(target?.className ?? "")} ${(a as CSSAnimation).animationName ?? transition ?? ""}`,
          props: [...props],
          duration: Number(effect?.getComputedTiming().duration ?? 0),
        });
      }
    };
    const start = performance.now();
    w.__motionDone = new Promise((resolve) => {
      const tick = () => {
        sample();
        if (performance.now() - start < 400) requestAnimationFrame(tick);
        else resolve();
      };
      tick();
    });
  });
  await action();
  await settled();
  const r = await page.evaluate(async () => {
    const w = window as unknown as { __motion: { what: string; props: string[]; duration: number }[]; __motionDone: Promise<void> };
    await w.__motionDone;
    const moving = [...document.querySelectorAll<HTMLElement>("body, body *")]
      .map((el) => {
        const s = getComputedStyle(el);
        const props = s.transitionProperty.split(",").map((p) => p.trim());
        const durations = s.transitionDuration.split(",").map((d) => parseFloat(d));
        const bad = props.filter((p, i) => /^(all|transform|translate|inset|inset-.*|top|left|right|bottom|scale|rotate)$/.test(p) && (durations[i % durations.length] ?? 0) > 0);
        return bad.length ? `${el.tagName.toLowerCase()}.${String(el.className)}: ${bad.join(",")} ${s.transitionDuration}` : null;
      })
      .filter((x) => x !== null);
    return { motion: w.__motion, moving, scroll: getComputedStyle(document.documentElement).scrollBehavior };
  });
  const calm = new Set(CALM_PROPS);
  const bad = r.motion
    .filter((a) => a.props.length === 0 || a.props.some((p) => !calm.has(p)) || (a.props.includes("opacity") && a.duration > 150))
    .map((a) => `${a.what}: ${a.props.join(",") || "(no properties)"} ${a.duration}ms`);
  expect(bad, `animations during ${what}`).toEqual([]);
  expect(r.moving, `moving transitions after ${what}`).toEqual([]);
  expect(r.scroll, `scroll-behavior after ${what}`).toBe("auto");
}

test.describe("reduced motion, TR and EN", () => {
  for (const lang of TR_EN) {
    test.describe(`/${lang}/`, () => {
      test.use({ locale: lang, reducedMotion: "reduce", viewport: { width: 375, height: 740 } });

      test(`fixture /${lang}/currency/usd/ light reduced motion: range change, Event sheet and keyboard crosshair only fade, ≤150ms`, async ({ page }) => {
        await page.goto(fx(`/${lang}/currency/usd/`));
        const chart = page.locator("[data-rate-chart]");
        await chart.scrollIntoViewIfNeeded();
        await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
        await expect(chart).not.toHaveAttribute("aria-busy", "true");

        await expectCalmMotion(
          page,
          "range change",
          () => page.locator('input[data-chart-range][value="5Y"]').check(),
          () => expect(chart).toHaveAttribute("data-drawn-range", "5Y"),
        );

        const plot = page.locator("[data-chart-plot]");
        await plot.focus();
        await expectCalmMotion(
          page,
          "keyboard crosshair",
          async () => {
            await page.keyboard.press("End");
            await page.keyboard.press("ArrowLeft");
          },
          () => expect(plot).toHaveAttribute("data-crosshair-date", /\d{4}-\d{2}-\d{2}/),
        );

        await expectCalmMotion(
          page,
          "Event sheet open",
          () => page.locator('[data-chart-markers] a.rate-chart__marker[data-event-id="2023-06-fixture-rate-decision"]').click(),
          () => expect(page.locator("[data-event-sheet]")).toBeVisible(),
        );
      });
    });
  }
});
