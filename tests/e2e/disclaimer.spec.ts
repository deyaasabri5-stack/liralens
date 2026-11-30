import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 1.11: the SPK "genel niteliktedir" Disclaimer is the last element of every page.

const PAGES = ["/tr/", "/en/", "/", "/404.html", "/tr/404.html", "/en/404.html"] as const;
const TR_LEAD = "Burada yer alan bilgiler genel niteliktedir.";
const EN_LEAD = "The information here is general in nature.";

/** On `/`, block the redirect script so the page stays as a no-JS visitor sees it. */
async function open(page: Page, path: string) {
  if (path === "/") await page.route("**/_astro/index.astro_astro_type_script_*.js", (route) => route.abort());
  await page.goto(path);
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

for (const path of PAGES) {
  test.describe(`${path} Disclaimer`, () => {
    test("is present once, last in the footer, with the Turkish text in a lang=tr block", async ({ page }) => {
      await open(page, path);
      await expect(page.locator("[data-disclaimer]")).toHaveCount(1);
      const isLast = await page.evaluate(() => {
        const footer = document.querySelector("footer")!;
        const d = document.querySelector("[data-disclaimer]")!;
        const bodyChildren = [...document.body.children].filter((el) => el.tagName !== "SCRIPT");
        return d.parentElement === footer && footer.lastElementChild === d && bodyChildren.at(-1) === footer;
      });
      expect(isLast).toBe(true);
      const tr = page.locator('[data-disclaimer] > [lang="tr"]');
      await expect(tr).toHaveCount(1);
      await expect(tr).toHaveAttribute("dir", "ltr");
      await expect(tr).toContainText(TR_LEAD);
      await expect(tr).toBeVisible();
    });

    test("is caption size in text-secondary, fully shown", async ({ page }) => {
      await open(page, path);
      const style = await page.locator("[data-disclaimer]").evaluate((el) => {
        const s = getComputedStyle(el);
        const root = getComputedStyle(document.documentElement);
        const probe = document.createElement("span");
        probe.style.color = "var(--color-text-secondary)";
        el.append(probe);
        const secondary = getComputedStyle(probe).color;
        probe.remove();
        return {
          size: s.fontSize,
          caption: root.getPropertyValue("--type-caption-size").trim(),
          color: s.color,
          secondary,
          clipped: el.scrollHeight > el.clientHeight + 1,
        };
      });
      expect(style.size).toBe(style.caption);
      expect(style.color).toBe(style.secondary);
      expect(style.clipped).toBe(false);
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await open(page, path);
        await expectNoAxeViolations(page);
      });
    }

    test("no sideways scroll at 320px", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await open(page, path);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });

    test("phone 390×844: scrolled to the bottom, it sits fully above the Navigation bar", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page, path);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const r = await page.evaluate(() => {
        const d = document.querySelector("[data-disclaimer]")!.getBoundingClientRect();
        const nav = document.querySelector("nav")!.getBoundingClientRect();
        return { bottom: d.bottom, navTop: nav.top };
      });
      expect(r.bottom).toBeLessThanOrEqual(r.navTop);
    });
  });
}

test("the English page shows the English translation after the Turkish text", async ({ page }) => {
  await page.goto("/en/");
  const blocks = page.locator("[data-disclaimer] > div");
  await expect(blocks).toHaveCount(2);
  await expect(blocks.nth(0)).toHaveAttribute("lang", "tr");
  await expect(blocks.nth(1)).toHaveAttribute("lang", "en");
  await expect(blocks.nth(1)).toContainText(EN_LEAD);
  await expect(page.locator("[data-disclaimer]")).toHaveAttribute("aria-label", "Disclaimer");
  await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
});

test("the Turkish page shows only the Turkish text", async ({ page }) => {
  await page.goto("/tr/");
  await expect(page.locator("[data-disclaimer] > div")).toHaveCount(1);
  await expect(page.locator("[data-disclaimer]")).toHaveAttribute("aria-label", "Yasal uyarı");
  await expect(page.locator("[data-disclaimer]")).not.toContainText(EN_LEAD);
});
