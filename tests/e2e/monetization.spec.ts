import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { siteConfig } from "../../site.config";
import { AD_FORBIDDEN_ANCESTORS } from "../../scripts/check-dist.mjs";
import { expectNoAxeViolations, fx } from "./a11y-helpers";

// Story 8.3: the monetization switches. The fixture build turns both on (PUBLIC_LL_FIXTURE_ADS=on and
// PUBLIC_LL_FIXTURE_DONATIONS=on in playwright.config.ts), so the Ad slots and the footer donation link
// (fake https://donate.example URL) are checked there; the real build (dist/, both flags off) has
// neither, and no reserved gap. No ad script loads anywhere (the consent gate is Story 8.4).

const LEARN_ID = "fixture-both-languages";
const FIXTURE_DONATION_URL = "https://donate.example/lira-lens";

const LANGS = {
  tr: { label: "Reklam", caption: "Reklam", donate: "Bağış yap", newTab: "(yeni sekmede açılır)" },
  en: { label: "Advertisement", caption: "Ad", donate: "Donate", newTab: "(opens in a new tab)" },
  ar: { label: "إعلان", caption: "إعلان", donate: "تبرّع", newTab: "(يُفتح في علامة تبويب جديدة)" },
  ru: { label: "Реклама", caption: "Реклама", donate: "Поддержать проект", newTab: "(открывается в новой вкладке)" },
} as const;

/** The data components and blocks a slot must never sit in (the same list check-dist enforces). */
const FORBIDDEN = AD_FORBIDDEN_ANCESTORS.join(", ");

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));
const DIST_FIXTURES = fileURLToPath(new URL("../../dist-fixtures/", import.meta.url));

/** The text of every built script under `{dist}_astro/`. */
const builtScripts = (dist: string) =>
  readdirSync(`${dist}_astro`)
    .filter((f) => f.endsWith(".js"))
    .map((f) => readFileSync(`${dist}_astro/${f}`, "utf8"))
    .join("\n");

async function disclaimerIsLast(page: Page) {
  return page.locator("body > footer").evaluate((footer) => footer.lastElementChild?.hasAttribute("data-disclaimer") === true);
}

/** Records every request that leaves the fixture origin (none may be an ad script). */
function foreignRequests(page: Page): string[] {
  const foreign: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (url.origin !== new URL(fx("/")).origin) foreign.push(req.url());
  });
  return foreign;
}

test.describe("fixture build: ads and donations on", () => {
  for (const [lang, c] of Object.entries(LANGS)) {
    for (const [where, path, name] of [
      ["Home", `/${lang}/`, "home-after-teasers"],
      ["Learn Article", `/${lang}/learn/${LEARN_ID}/`, "learn-after-body"],
    ] as const) {
      test(`${lang} ${where}: one labelled Ad slot at its named position, with a reserved body`, async ({ page }) => {
        const foreign = foreignRequests(page);
        await page.goto(fx(path));
        const slots = page.locator("[data-ad-slot]");
        await expect(slots).toHaveCount(1);
        const slot = slots.first();
        await expect(slot).toHaveAttribute("data-ad-slot", name);
        expect(await slot.evaluate((el) => el.tagName)).toBe("ASIDE");
        await expect(page.getByRole("complementary", { name: c.label, exact: true })).toHaveCount(1);
        await expect(slot.locator(".ad-slot__caption")).toHaveText(c.caption);
        await expect(slot.locator(".ad-slot__caption")).toBeVisible();

        // The body is empty and keeps its reserved height before any ad loads.
        const body = slot.locator("[data-ad-slot-body]");
        expect(await body.evaluate((el) => el.childElementCount)).toBe(0);
        expect((await body.boundingBox())!.height).toBeGreaterThanOrEqual(250);

        // Inside <main>, never inside a data component, and nothing in it animates.
        expect(await slot.evaluate((el) => el.closest("main") !== null)).toBe(true);
        expect(await slot.evaluate((el, sel) => el.parentElement?.closest(sel) ?? null, FORBIDDEN)).toBeNull();
        expect(await slot.evaluate((el) => [el, ...el.querySelectorAll("*")].every((n) => getComputedStyle(n).animationName === "none"))).toBe(true);

        // Its named position.
        if (name === "home-after-teasers") {
          expect(await slot.evaluate((el) => el.nextElementSibling?.hasAttribute("data-home-links") ?? true)).toBe(true);
          const teasers = page.locator("[data-home-teasers]");
          if ((await teasers.count()) > 0) expect(await slot.evaluate((el) => el.previousElementSibling?.hasAttribute("data-home-teasers"))).toBe(true);
        } else {
          expect(await slot.evaluate((el) => el.closest("[data-learn-article]") !== null)).toBe(true);
          expect(await slot.evaluate((el) => el.nextElementSibling?.classList.contains("learn-article__sources"))).toBe(true);
          expect(
            await page.locator("[data-report-error]").evaluate((el) => el.closest(".learn-page")?.lastElementChild === el.parentElement),
          ).toBe(true);
        }

        expect(await disclaimerIsLast(page)).toBe(true);
        // Only the (unresolvable) Umami beacon of the analytics fixture switch may leave the site: no ad script.
        expect(foreign.filter((u) => new URL(u).origin !== siteConfig.umami.origin)).toEqual([]);
      });
    }

    test(`${lang}: the footer donation link opens the donation address in a new tab`, async ({ page }) => {
      await page.goto(fx(`/${lang}/`));
      const link = page.locator("[data-footer-donation]");
      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute("href", FIXTURE_DONATION_URL);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link.locator(".visually-hidden")).toHaveText(c.newTab);
      await expect(link).toContainText(c.donate);
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // Right after About (when About is built for this language), inside the footer list.
      const about = page.locator('[data-footer-link="about"]');
      if ((await about.count()) > 0) {
        expect(await link.evaluate((el) => el.closest("li")?.previousElementSibling?.querySelector('[data-footer-link="about"]') !== null)).toBe(true);
      }
      expect(await disclaimerIsLast(page)).toBe(true);
    });
  }

  for (const path of ["/tr/", "/en/", `/en/learn/${LEARN_ID}/`, "/ar/", `/ru/learn/${LEARN_ID}/`]) {
    test(`axe: no violations on ${path} with the slot and the donation link`, async ({ page }) => {
      await page.goto(fx(path));
      await expect(page.locator("[data-ad-slot]")).toHaveCount(1);
      await expect(page.locator("[data-footer-donation]")).toHaveCount(1);
      await expectNoAxeViolations(page);
    });
  }
});

test.describe("built scripts: the fixture donation URL", () => {
  // site.config.ts folds the fixture branch away through astro.config.mjs's __LL_FIXTURE_DONATIONS__.
  test("the real build's scripts never carry it", () => {
    expect(builtScripts(DIST).includes("donate.example")).toBe(false);
  });

  test("the fixture build's scripts carry it (so the check above is meaningful)", () => {
    expect(builtScripts(DIST_FIXTURES)).toContain(FIXTURE_DONATION_URL);
  });
});

test.describe("real build: ads and donations off", () => {
  // The real build publishes no Learn Article yet (every Article is an unreviewed draft), so the
  // learn-after-body position is checked here through the Learn index only; the fixture tests above
  // cover a built Article. When a real Article is published, add its path to this list.
  for (const path of ["/tr/", "/en/", "/tr/learn/", "/en/learn/"]) {
    test(`${path}: no Ad slot, no donation link, no consent banner, no reserved gap`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("[data-ad-slot], .ad-slot, [data-ad-slot-body]")).toHaveCount(0);
      await expect(page.locator("[data-footer-donation]")).toHaveCount(0);
      await expect(page.locator("[data-consent-banner]")).toHaveCount(0);
      await expect(page.locator("aside")).toHaveCount(0);
      const teasers = page.locator("[data-home-teasers]");
      const links = page.locator("[data-home-links]");
      if ((await teasers.count()) > 0 && (await links.count()) > 0) {
        expect(await teasers.evaluate((el) => el.nextElementSibling?.hasAttribute("data-home-links"))).toBe(true);
      }
      expect(await disclaimerIsLast(page)).toBe(true);
    });
  }
});
