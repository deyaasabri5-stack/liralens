import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { expectReflow, fx, minTarget, openInMode, real } from "./a11y-helpers";

// The Events tab (2026-12-08, at the owner's request: the past events are the site's "news"): in the
// main nav after Charts and before What's Ahead, only while the language's Events list shows an Event,
// and current on the Events list and on every Event page. The real build (TR/EN, 27 Events, no Learn
// Article yet) shows Home · Charts · Events · Ahead; the fixture build (TR/EN/AR/RU, Learn built) shows
// all five tabs. Both on the phone bottom bar and the desktop header links, keyboard order = visual
// order (mirrored in Arabic), 44×44 targets and no sideways scroll at 320px and at 200% text.

type Dict = Record<string, string>;
const load = (lang: string): Dict => JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));
const [tr, en, ar, ru] = ["tr", "en", "ar", "ru"].map(load) as [Dict, Dict, Dict, Dict];
const DICT: Record<string, Dict> = { tr, en, ar, ru };
const labelsOf = (d: Dict, ids: readonly string[]) => ids.map((id) => d[`Nav.${id}`]!);

const BUILD_CASES = [
  { name: "real", url: real, langs: ["tr", "en"], ids: ["home", "charts", "events", "ahead"], event: "2024-12-tcmb-rate-cut" },
  { name: "fixture", url: fx, langs: ["tr", "en", "ar", "ru"], ids: ["home", "charts", "events", "ahead", "learn"], event: "2023-06-fixture-rate-decision" },
] as const;

const navOf = (page: Page, lang: string) => page.getByRole("navigation", { name: DICT[lang]!["Nav.main"]! });

test("the agent-written labels: Events / Olaylar / الأحداث / События", () => {
  expect([en, tr, ar, ru].map((d) => d["Nav.events"])).toEqual(["Events", "Olaylar", "الأحداث", "События"]);
});

for (const build of BUILD_CASES) {
  for (const lang of build.langs) {
    const d = DICT[lang]!;
    const label = d["Nav.events"]!;
    const listPath = `/${lang}/events/`;

    test.describe(`${build.name} build /${lang}/ Events tab`, () => {
      test.use({ locale: lang });

      for (const width of [320, 1280]) {
        test(`${width}px: the tabs are ${build.ids.join(" · ")}, Events not current on Home`, async ({ page }) => {
          await page.setViewportSize({ width, height: 800 });
          await page.goto(build.url(`/${lang}/`));
          const nav = navOf(page, lang);
          await expect(nav.locator(".nav-bar__label")).toHaveText(labelsOf(d, build.ids));
          const tab = nav.getByRole("link", { name: label, exact: true });
          await expect(tab).toHaveAttribute("href", listPath);
          await expect(tab).not.toHaveAttribute("aria-current", /.*/);
          await expect(tab.locator("svg.icon--history")).toHaveCount(1);
          if (width < 768) await expect(tab.locator("svg")).toBeVisible();
          else await expect(tab.locator("svg")).toBeHidden();
        });

        test(`${width}px: Events is the one current tab on the list and on an Event page, with the 2px indicator`, async ({ page }) => {
          await page.setViewportSize({ width, height: 800 });
          for (const at of [listPath, `/${lang}/events/${build.event}/`]) {
            await page.goto(build.url(at));
            const nav = navOf(page, lang);
            const tab = nav.getByRole("link", { name: label, exact: true });
            await expect(tab, at).toHaveAttribute("aria-current", "page");
            await expect(nav.locator("[aria-current]"), at).toHaveCount(1);
            const border = await tab.evaluate((el) => {
              const s = getComputedStyle(el);
              return { top: s.borderTopWidth, bottom: s.borderBottomWidth, topColor: s.borderTopColor, bottomColor: s.borderBottomColor, color: s.color };
            });
            if (width < 768) expect([border.top, border.topColor]).toEqual(["2px", border.color]);
            else expect([border.bottom, border.bottomColor]).toEqual(["2px", border.color]);
          }
        });

        test(`${width}px: every tab is at least 44×44 and the keyboard reaches them in visual order`, async ({ page }) => {
          await page.setViewportSize({ width, height: 800 });
          await page.goto(build.url(`/${lang}/`));
          const links = navOf(page, lang).getByRole("link");
          await minTarget(links, 44, "nav tab");
          // Tab from the wordmark: the nav links come next, in DOM order.
          await page.locator(".wordmark").focus();
          const reached: string[] = [];
          for (let i = 0; i < build.ids.length; i++) {
            await page.keyboard.press("Tab");
            reached.push(await page.evaluate(() => document.activeElement?.querySelector(".nav-bar__label")?.textContent ?? ""));
          }
          expect(reached).toEqual(labelsOf(d, build.ids));
          // Visual order follows reading direction: left to right, or right to left in Arabic.
          const xs = await links.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
          const sorted = [...xs].sort((a, b) => (lang === "ar" ? b - a : a - b));
          if (width < 768) expect(xs).toEqual(sorted);
          else {
            // Desktop links may wrap to a second row; within the first row they still follow the direction.
            const tops = await links.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
            const firstRow = xs.filter((_, i) => tops[i] === tops[0]);
            expect(firstRow).toEqual([...firstRow].sort((a, b) => (lang === "ar" ? b - a : a - b)));
          }
        });

        if (width === 320) {
          test("320px: each label wraps between words only, never mid-word", async ({ page }) => {
            await page.setViewportSize({ width, height: 740 });
            await page.goto(build.url(`/${lang}/`));
            const broken = await navOf(page, lang)
              .locator(".nav-bar__label")
              .evaluateAll((els) =>
                els.flatMap((el) => {
                  const text = el.firstChild;
                  if (!text || text.nodeType !== Node.TEXT_NODE) return [];
                  const s = text.textContent ?? "";
                  const out: string[] = [];
                  for (const m of s.matchAll(/\S+/g)) {
                    const r = document.createRange();
                    r.setStart(text, m.index);
                    r.setEnd(text, m.index + m[0].length);
                    const lines = new Set([...r.getClientRects()].map((q) => Math.round(q.top)));
                    if (lines.size > 1) out.push(m[0]);
                  }
                  return out;
                }),
              );
            expect(broken).toEqual([]);
          });
        }
      }

      for (const mode of ["320px", "200% text"] as const) {
        for (const at of [listPath, `/${lang}/events/${build.event}/`]) {
          test(`${mode}: ${at} reflows with the current Events tab in the bar`, async ({ page }) => {
            await openInMode(page, build.url(at), mode);
            await expect(navOf(page, lang).getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
            await expectReflow(page);
          });
        }
      }
    });
  }
}

test("real build: the footer's first link is Sources & Method on every kind of page", async ({ page }) => {
  for (const [lang, path] of [
    ["en", "/en/"],
    ["tr", "/tr/events/"],
    ["en", "/en/events/2024-12-tcmb-rate-cut/"],
    ["tr", "/tr/currency/usd/"],
    ["en", "/en/ahead/"],
    ["tr", "/tr/lira/"],
  ] as const) {
    await page.goto(real(path));
    const first = page.locator("footer [data-footer-link]").first();
    await expect(first, path).toHaveAttribute("data-footer-link", "sources");
    await expect(first, path).toHaveText(DICT[lang]!["Footer.sources"]!);
    await expect(first, path).toHaveAttribute("href", `/${lang}/sources/`);
  }
});
