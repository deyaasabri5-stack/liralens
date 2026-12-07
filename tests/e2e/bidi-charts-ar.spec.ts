import { expect, test, type Locator, type Page } from "@playwright/test";

// Story 7.6: bidi isolation and charts in Arabic. Runs against the fixture build
// (PUBLIC_LL_FIXTURE_LOCALES=ar,ru in playwright.config.ts), in light and dark. One group per row of
// the spec's I/O matrix (screenshots: bidi-screenshots.spec.ts). The synthetic USD/TRY history ends
// Fri 2026-11-27, so End then ← ×3 lands on the unexplained Large Move of Tue 2026-11-24
// (large-moves.spec.ts). Keep FIXTURE_ORIGIN in sync with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const SCHEMES = ["light", "dark"] as const;

const FSI = "⁨";
const PDI = "⁩";
/** Any bidi isolate control (LRI, RLI, FSI, PDI). */
const ISOLATES = /[⁦-⁩]/;
/** An isolated run holding a digit. */
const ISOLATED_NUMBER = /⁨[^⁩]*\d[^⁩]*⁩/;
/** Eastern Arabic or Persian digits: never on a chart. */
const NON_LATIN_DIGITS = /[٠-٩۰-۹]/;

const rateChart = (page: Page) => page.locator("[data-rate-chart]");
const ratePlot = (page: Page) => page.locator("[data-chart-plot]");
const rateLabel = (page: Page) => page.locator("[data-chart-label]");
const rateLive = (page: Page) => page.locator("[data-chart-live]");

async function openRateChart(page: Page, path: string) {
  await page.goto(fx(path));
  await rateChart(page).scrollIntoViewIfNeeded();
  await expect(rateChart(page)).toHaveAttribute("data-drawn-range", "1Y");
  await expect(rateChart(page)).not.toHaveAttribute("aria-busy", "true");
  await expect(rateChart(page)).toHaveAttribute("data-large-moves", "done");
}

async function setRange(page: Page, range: string) {
  await page.locator(`input[data-chart-range][value="${range}"]`).check();
  await expect(rateChart(page)).toHaveAttribute("data-drawn-range", range);
}

async function openOutlook(page: Page, path: string) {
  await page.goto(fx(path));
  await page.locator("[data-outlook-plot]").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-outlook-chart]")).toHaveAttribute("data-outlook-state", "drawn");
}

const seriesChart = (page: Page) => page.locator('[data-series-chart][data-series="cpi-yoy"]').first();

async function openSeries(page: Page, path: string) {
  await page.goto(fx(path));
  await seriesChart(page).scrollIntoViewIfNeeded();
  await expect(seriesChart(page)).toHaveAttribute("data-series-state", "drawn");
}

const direction = (loc: Locator) => loc.first().evaluate((el) => getComputedStyle(el).direction);

/** The x-axis and y-axis tick labels of the plot `plot`, with their centres relative to the SVG. */
async function ticks(plot: Locator) {
  return plot.locator("svg").first().evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const read = (axis: string) =>
      [...svg.querySelectorAll(`[aria-label="${axis}-axis tick label"] text`)].map((t) => {
        const r = t.getBoundingClientRect();
        return { text: t.textContent ?? "", cx: r.left + r.width / 2 - box.left };
      });
    return { width: box.width, x: read("x"), y: read("y") };
  });
}

/** True when two boxes overlap. */
const intersects = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** True when `a` sits next to `b`: within 16px of it horizontally or vertically. */
function near(a: { x: number; y: number; width: number; height: number }, b: typeof a): boolean {
  const gapX = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), 0);
  const gapY = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height), 0);
  return gapX <= 16 && gapY <= 16;
}

for (const scheme of SCHEMES) {
  test.describe(`Bidi and charts in Arabic (${scheme})`, () => {
    test.use({ colorScheme: scheme });

    test("Change badge: arrow and percent are one LTR unit, the arrow is hidden, the name is the Arabic phrase", async ({ page }) => {
      await page.goto(fx("/ar/currency/usd/"));
      const badge = page.locator(".change-badge");
      const unit = badge.locator("bdi[dir=ltr]");
      await expect(unit).toHaveCount(1);
      await expect(unit.locator(".change-badge__arrow")).toHaveText("▲");
      await expect(unit.locator(".change-badge__arrow")).toHaveAttribute("aria-hidden", "true");
      await expect(unit.locator(".change-badge__percent")).toHaveText("+2.1%");
      const name = (await badge.getAttribute("aria-label")) ?? "";
      expect(name).toMatch(/[؀-ۿ]/);
      expect(name).toContain(`${FSI}USD/TRY${PDI}`);
      expect(name).toContain(`${FSI}2.1%${PDI}`);
      // Flat: no arrow, still one LTR unit.
      await page.goto(fx("/ar/currency/eur/"));
      const eur = page.locator(".change-badge");
      await expect(eur).toHaveAttribute("data-change", "flat");
      await expect(eur.locator(".change-badge__arrow")).toHaveCount(0);
      await expect(eur.locator("bdi[dir=ltr] .change-badge__percent")).toHaveText("0.0%");
      // A falling pair shows U+2212.
      await page.goto(fx("/ar/currency/gbp/"));
      await expect(page.locator(".change-badge bdi[dir=ltr] .change-badge__percent")).toHaveText("−2.3%");
    });

    test("captions: Rate header, basket, converter (differing dates, derived notes), stale banner, survey, upcoming, teasers, Learn credits", async ({ page }) => {
      // Home: Rate header caption, the converter's static render and the teaser cards.
      await page.goto(fx("/ar/"));
      const caption = page.locator("[data-rate-caption]").first();
      await expect(caption.locator("bdi")).toHaveText(["TCMB EVDS", "27 نوفمبر 2026"]);
      await expect(page.locator(".rate-header__pair bdi").first()).toHaveText("USD/TRY");
      await expect(page.locator(".rate-header__value bdi").first()).toHaveText("34.7140");
      await expect(page.locator("[data-result]")).toHaveText(`${FSI}1.00 USD${PDI} = ${FSI}34.71 TRY${PDI}`);
      for (const card of await page.locator(".home-teaser__caption").all()) {
        await expect(card.locator("time bdi")).toHaveCount(1);
        await expect(card.locator("bdi[data-teaser-source]")).toHaveCount(1);
      }

      // Converter USD → SAR: two legs with different Rate Dates, each caption part isolated; the
      // through-TRY note isolates the pair codes.
      await page.evaluate(() => localStorage.setItem("ll.lastPair", "USD/SAR"));
      await page.reload();
      await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
      const convCaption = (await page.locator("[data-caption]").textContent()) ?? "";
      expect(convCaption).toContain(`${FSI}27 نوفمبر 2026${PDI}`);
      expect(convCaption).toContain(`${FSI}26 نوفمبر 2026${PDI}`);
      expect(convCaption).toContain(`${FSI}1 USD${PDI}`);
      await expect(page.locator("[data-result]")).toHaveText(new RegExp(`^${FSI}1\\.00 USD${PDI} = ${FSI}[0-9.,]+ SAR${PDI}$`));
      const notes = (await page.locator("[data-notes]").textContent()) ?? "";
      expect(notes).toContain(`${FSI}USD/TRY${PDI}`);
      expect(notes).toContain(`${FSI}SAR/TRY${PDI}`);

      // GBP → JOD: the ECB "calculated" note isolates each input.
      await page.evaluate(() => localStorage.setItem("ll.lastPair", "GBP/JOD"));
      await page.reload();
      await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
      await expect(page.locator("[data-notes]")).toContainText(`${FSI}ECB EUR/GBP${PDI}`);

      // Currency pages: GBP derived caption, basket caption.
      await page.goto(fx("/ar/currency/gbp/"));
      await expect(page.locator("[data-derived=calculated]")).toContainText(`${FSI}ECB EUR/GBP${PDI}`);
      await expect(page.locator("[data-rate-caption] bdi")).toHaveText(["ECB", "27 نوفمبر 2026"]);
      await page.goto(fx("/ar/currency/basket/"));
      await expect(page.locator("[data-basket-caption]")).toContainText(`${FSI}50% USD${PDI}`);

      // Stale banner (AED is built stale; the browser judges at the build clock).
      await page.clock.setFixedTime(new Date("2026-11-30T09:00:00+03:00"));
      await page.goto(fx("/ar/currency/aed/"));
      await expect(page.locator("[data-stale-text]").first()).toContainText(`${FSI}27 أكتوبر 2026${PDI}`);

      // Survey panel.
      await page.goto(fx("/ar/outlook/usd/"));
      await expect(page.locator("[data-survey-sentence]")).toContainText(`${FSI}42.50${PDI}`);
      await expect(page.locator("[data-survey-target]")).toHaveText(ISOLATED_NUMBER);
      await expect(page.locator("[data-survey-caption] bdi")).toHaveCount(1);

      // What's Ahead rows: date and source label isolated.
      await page.goto(fx("/ar/ahead/"));
      const row = page.locator("[data-upcoming-row]").first();
      await expect(row.locator("time bdi")).toHaveCount(1);
      await expect(row.locator("[data-official-link] bdi")).toHaveCount(1);

      // Learn credits: the outlet in a <bdi>, the accessed date isolated.
      await page.goto(fx("/ar/learn/what-is-inflation/"));
      const sources = page.locator("[data-learn-sources]");
      await expect(sources.locator(".learn-sources__accessed").first()).toHaveText(ISOLATED_NUMBER);
      const outlets = sources.locator(".event-sources__outlet:not(.learn-sources__accessed)");
      for (const outlet of await outlets.all()) await expect(outlet.locator("bdi")).toHaveCount(1);
    });

    test("chart plots: dir=ltr, time left to right, y-axis on the same side as /en/, Western digits", async ({ page }) => {
      const cases: { path: string; en: string; plot: (p: Page) => Locator; open: (p: Page, path: string) => Promise<void> }[] = [
        { path: "/ar/currency/usd/", en: "/en/currency/usd/", plot: ratePlot, open: openRateChart },
        { path: "/ar/outlook/usd/", en: "/en/outlook/usd/", plot: (p) => p.locator("[data-outlook-plot]"), open: openOutlook },
        {
          path: "/ar/learn/what-is-inflation/",
          en: "/en/learn/what-is-inflation/",
          plot: (p) => seriesChart(p).locator("[data-series-plot]"),
          open: openSeries,
        },
      ];
      for (const c of cases) {
        await c.open(page, c.en);
        const en = await ticks(c.plot(page));
        await c.open(page, c.path);
        await expect(c.plot(page)).toHaveAttribute("dir", "ltr");
        const ar = await ticks(c.plot(page));
        expect(ar.x.length, c.path).toBeGreaterThan(1);
        expect(ar.x[0]!.cx, c.path).toBeLessThan(ar.x.at(-1)!.cx);
        expect(ar.y.length, c.path).toBeGreaterThan(0);
        const side = (t: typeof ar) => (t.y.every((y) => y.cx < t.width / 2) ? "left" : t.y.every((y) => y.cx > t.width / 2) ? "right" : "mixed");
        expect(side(ar), c.path).toBe(side(en));
        for (const tick of [...ar.x, ...ar.y]) {
          expect(tick.text, c.path).toMatch(/\d/);
          expect(tick.text, c.path).not.toMatch(NON_LATIN_DIGITS);
          expect(tick.text, c.path).not.toMatch(ISOLATES);
        }
      }
    });

    test("keyboard: ← is earlier and → later on the History and Learn charts; [ and ] step Events", async ({ page }) => {
      await openRateChart(page, "/ar/currency/usd/");
      await ratePlot(page).focus();
      await page.keyboard.press("End");
      await expect(ratePlot(page)).toHaveAttribute("data-crosshair-date", "2026-11-27");
      await page.keyboard.press("ArrowLeft");
      await expect(ratePlot(page)).toHaveAttribute("data-crosshair-date", "2026-11-26");
      await page.keyboard.press("ArrowRight");
      await expect(ratePlot(page)).toHaveAttribute("data-crosshair-date", "2026-11-27");
      await setRange(page, "5Y");
      await ratePlot(page).focus();
      await page.keyboard.press("Home");
      await page.keyboard.press("]");
      await expect(ratePlot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
      await page.keyboard.press("]");
      await expect(ratePlot(page)).toHaveAttribute("data-crosshair-date", "2024-08-05");
      await page.keyboard.press("[");
      await expect(ratePlot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");

      await openSeries(page, "/ar/learn/what-is-inflation/");
      const plot = seriesChart(page).locator("[data-series-plot]");
      await plot.focus();
      await page.keyboard.press("End");
      const last = (await plot.getAttribute("data-crosshair-date")) ?? "";
      await page.keyboard.press("ArrowLeft");
      const earlier = (await plot.getAttribute("data-crosshair-date")) ?? "";
      expect(earlier < last).toBe(true);
      await page.keyboard.press("ArrowRight");
      await expect(plot).toHaveAttribute("data-crosshair-date", last);
      // The Learn crosshair label also reads in the page direction, values isolated.
      const label = seriesChart(page).locator("[data-series-label]");
      await expect(label).toHaveAttribute("dir", "rtl");
      await expect(label.locator(".series-chart__label-line").first()).toHaveText(new RegExp(`^${FSI}.*${PDI}$`));
      // Inside the plot, next to the dot and never over it.
      const labelBox = (await label.boundingBox())!;
      const dotBox = (await seriesChart(page).locator("[data-series-crosshair-dot]").boundingBox())!;
      const plotBox = (await plot.boundingBox())!;
      expect(intersects(labelBox, dotBox)).toBe(false);
      expect(near(labelBox, dotBox)).toBe(true);
      expect(labelBox.x).toBeGreaterThanOrEqual(plotBox.x - 1);
      expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(plotBox.x + plotBox.width + 1);
      expect(labelBox.y).toBeGreaterThanOrEqual(plotBox.y - 1);
      expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(plotBox.y + plotBox.height + 1);
    });

    test("RTL text parts: summary, table (Event column الحدث), Events in this range, Outlook explanation", async ({ page }) => {
      await openRateChart(page, "/ar/currency/usd/");
      await setRange(page, "5Y");
      expect(await direction(page.locator("[data-chart-summary]"))).toBe("rtl");
      await expect(page.locator("[data-chart-summary]")).toHaveText(ISOLATED_NUMBER);
      await page.locator("[data-chart-table-toggle]").click();
      const table = page.locator("[data-chart-table] table");
      await expect(table).toBeVisible();
      expect(await direction(table.locator("caption"))).toBe("rtl");
      expect(await direction(table.locator("th").first())).toBe("rtl");
      await expect(table.locator("thead th").last()).toHaveText("الحدث");
      const eventCell = table.locator("td.rate-chart__cell--event").filter({ hasText: "الحدث:" }).first();
      await expect(eventCell).toBeVisible();
      expect(await direction(eventCell)).toBe("rtl");
      // Lone-value cells hold a <bdi> and no isolate characters (copy-safe).
      const lastRow = table.locator("tbody tr").last();
      await expect(lastRow.locator("th > bdi")).toHaveCount(1);
      for (const cell of await lastRow.locator("th, td:not(.rate-chart__cell--event)").allTextContents()) expect(cell).not.toMatch(ISOLATES);
      expect(await direction(page.locator("[data-events-in-range]"))).toBe("rtl");
      // A cluster's list reads RTL (dates isolated) and opens next to its button, inside the layer.
      const cluster = page.locator(".rate-chart__cluster").first();
      await cluster.click();
      const list = page.locator(".rate-chart__cluster-list:visible");
      await expect(list).toHaveAttribute("dir", "rtl");
      await expect(list.locator("a").first()).toHaveText(new RegExp(`^${FSI}[^${PDI}]*\\d[^${PDI}]*${PDI} · `));
      const listBox = (await list.boundingBox())!;
      const buttonBox = (await cluster.boundingBox())!;
      const layerBox = (await page.locator("[data-chart-markers]").boundingBox())!;
      expect(listBox.x).toBeGreaterThanOrEqual(layerBox.x - 1);
      expect(listBox.x + listBox.width).toBeLessThanOrEqual(layerBox.x + layerBox.width + 1);
      const centre = buttonBox.x + buttonBox.width / 2;
      expect(centre).toBeGreaterThanOrEqual(listBox.x - 1);
      expect(centre).toBeLessThanOrEqual(listBox.x + listBox.width + 1);
      await page.keyboard.press("Escape");
      await expect(page.locator(".events-in-range__date bdi").first()).toHaveText(/\d/);

      await openOutlook(page, "/ar/outlook/usd/");
      expect(await direction(page.locator("[data-outlook-explanation]"))).toBe("rtl");
      expect(await direction(page.locator("[data-outlook-summary]"))).toBe("rtl");
    });

    for (const lang of ["ar", "ru"] as const) {
      test(`crosshair (${lang}): label in the page direction beside the dot; live region order; unexplained Large Move`, async ({ page }) => {
        const dir = lang === "ar" ? "rtl" : "ltr";
        const noExplanation = lang === "ar" ? "لم يُسجَّل تفسير لهذه الحركة بعد." : "Объяснение этого движения пока не записано.";
        await openRateChart(page, `/${lang}/currency/usd/`);
        await ratePlot(page).focus();
        await page.keyboard.press("End");
        for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
        await expect(ratePlot(page)).toHaveAttribute("data-crosshair-date", "2026-11-24");
        await expect(rateLabel(page)).toBeVisible();
        await expect(rateLabel(page)).toHaveAttribute("dir", dir);
        expect(await direction(rateLabel(page))).toBe(dir);
        const lines = rateLabel(page).locator(".rate-chart__label-line");
        if (lang === "ar") {
          for (let i = 0; i < 3; i++) await expect(lines.nth(i)).toHaveText(new RegExp(`^${FSI}.*${PDI}$`));
        } else {
          for (const text of await lines.allTextContents()) expect(text).not.toMatch(ISOLATES);
        }
        await expect(lines.last()).toHaveText(noExplanation);
        const labelBox = (await rateLabel(page).boundingBox())!;
        const dotBox = (await page.locator("[data-chart-crosshair-dot]").boundingBox())!;
        expect(intersects(labelBox, dotBox)).toBe(false);
        expect(near(labelBox, dotBox)).toBe(true);
        const plotBox = (await ratePlot(page).boundingBox())!;
        expect(labelBox.x).toBeGreaterThanOrEqual(plotBox.x - 1);
        expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(plotBox.x + plotBox.width + 1);

        // Polite, atomic; date, Rate with unit, change, source, then the no-explanation sentence.
        const live = rateLive(page);
        await expect(live).toHaveAttribute("aria-live", "polite");
        await expect(live).toHaveAttribute("aria-atomic", "true");
        await expect(live).toContainText(noExplanation);
        const text = (await live.textContent()) ?? "";
        const pos = (re: RegExp) => text.search(re);
        const date = pos(/24 (نوفمبر|нояб)/);
        const rate = pos(/\d+[.,]\d{4}/);
        const change = pos(/\d[.,]\d\s?%|%\d/);
        const source = pos(/TCMB EVDS/);
        expect(date).toBeGreaterThanOrEqual(0);
        expect(date).toBeLessThan(rate);
        expect(rate).toBeLessThan(change);
        expect(change).toBeLessThan(source);
        expect(source).toBeLessThan(text.indexOf(noExplanation));
        if (lang === "ar") expect(text).toContain(`${FSI}TCMB EVDS${PDI}`);
        else expect(text).not.toMatch(ISOLATES);

        // An Event day: the Event sits between the change and the source.
        await setRange(page, "5Y");
        await ratePlot(page).focus();
        await page.keyboard.press("Home");
        await page.keyboard.press("]");
        await expect(ratePlot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
        const eventWord = lang === "ar" ? "الحدث:" : "событие:";
        await expect(live).toContainText(eventWord);
        const withEvent = (await live.textContent()) ?? "";
        expect(withEvent.indexOf(eventWord)).toBeLessThan(withEvent.search(/TCMB EVDS/));
        expect(withEvent.search(/\d[.,]\d\s?%|%\d/)).toBeLessThan(withEvent.indexOf(eventWord));
      });

      test(`crosshair (${lang}): a tap places it and announces at touch end`, async ({ browser }) => {
        const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 }, colorScheme: scheme });
        const page = await context.newPage();
        await openRateChart(page, `/${lang}/currency/usd/`);
        const box = (await ratePlot(page).boundingBox())!;
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await expect(rateLabel(page)).toBeVisible();
        await expect(rateLabel(page)).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
        await expect(rateLive(page)).toHaveText(/TCMB EVDS/);
        const labelBox = (await rateLabel(page).boundingBox())!;
        const dotBox = (await page.locator("[data-chart-crosshair-dot]").boundingBox())!;
        expect(intersects(labelBox, dotBox)).toBe(false);
        if (lang === "ar") await expect(rateLive(page)).toHaveText(ISOLATED_NUMBER);
        await context.close();
      });
    }

    test("Outlook: the band label reads RTL with isolated numbers inside the plot; the No-Change value is isolated", async ({ page }) => {
      await openOutlook(page, "/ar/outlook/usd/");
      const svg = page.locator("[data-outlook-plot] svg").first();
      const label = svg.locator(".outlook-chart__label text").first();
      await expect(label).toHaveText(ISOLATED_NUMBER);
      expect(await label.evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
      const box = (await label.boundingBox())!;
      const svgBox = (await svg.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(svgBox.x);
      expect(box.x + box.width).toBeLessThanOrEqual(svgBox.x + svgBox.width + 1);
      // Right side of the plot, as in LTR.
      expect(box.x + box.width).toBeGreaterThan(svgBox.x + svgBox.width / 2);
      await expect(page.locator("[data-outlook-summary]")).toContainText(`${FSI}34.7140${PDI}`);

      // The same edge in LTR, for the position: the right edges match within a few pixels.
      await openOutlook(page, "/en/outlook/usd/");
      const enBox = (await page.locator("[data-outlook-plot] svg .outlook-chart__label text").first().boundingBox())!;
      expect(Math.abs(enBox.x + enBox.width - (box.x + box.width))).toBeLessThan(4);
    });

    for (const lang of ["ar", "ru"] as const) {
      test(`converter (${lang}): localized announcement after ~500ms; invalid input keeps the last result`, async ({ page }) => {
        await page.goto(fx(`/${lang}/`));
        const root = page.locator("[data-converter]");
        await expect(root).toHaveAttribute("data-ready", "true");
        const top = page.locator('[data-field="top"] [data-amount]');
        const live = page.locator("[data-live]");
        await expect(live).toHaveAttribute("aria-live", "polite");
        await top.fill("2500");
        if (lang === "ar") {
          await expect(live).toHaveText(new RegExp(`^${FSI}2,500\\.00 USD${PDI} = ${FSI}[0-9.,]+ TRY${PDI}، ${FSI}TCMB EVDS${PDI}، ${FSI}27 نوفمبر 2026${PDI}$`));
        } else {
          await expect(live).toHaveText(/^2\s500,00 USD = [0-9\s,]+ TRY, TCMB EVDS, 27 нояб\. 2026 г\.$/);
        }
        const result = (await page.locator("[data-result]").textContent()) ?? "";
        await top.fill("abc");
        const error = page.locator("#converter-top-error");
        await expect(error).toBeVisible();
        await expect(error).toHaveText(lang === "ar" ? `أدخل رقمًا مثل ${FSI}2,500.50${PDI}` : /^Введите число, например 2\s500,50$/);
        await expect(top).toHaveAttribute("aria-invalid", "true");
        await expect(top).toHaveAttribute("aria-describedby", "converter-top-error");
        await expect(page.locator("[data-result]")).toHaveText(result);
      });
    }
  });
}
