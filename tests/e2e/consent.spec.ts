import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { expectNoAxeViolations, fx } from "./a11y-helpers";

// Story 8.4: the consent gate for future ad scripts. The fixture build turns ads on
// (PUBLIC_LL_FIXTURE_ADS=on in playwright.config.ts), which selects the test-only fake consent adapter
// and a stub ad script at https://ads.example/ad.js. The fake adapter is armed only when the page has
// window.__llFakeConsent === true, set here with addInitScript; every other spec sees no banner.
// ads.example and consent.example never resolve (playwright.config.ts --host-resolver-rules); the ad
// script is answered by page.route with a stub whose llAdNetwork.fill marks each slot body it fills.
// The real build (dist/, ads off) has no banner and no consent code.

const AD_ORIGIN = "https://ads.example";
const CONSENT_ORIGIN = "https://consent.example";
const LEARN_ID = "fixture-both-languages";

const STUB = `(() => {
  window.llAdNetwork = {
    fill(body, name) {
      const ad = document.createElement("p");
      ad.dataset.stubAd = name;
      ad.textContent = "Stub ad " + name;
      body.append(ad);
    },
  };
})();`;

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));

/** Arms (or not) the fake adapter, stubs the ad host and records every ad or consent request. */
async function harness(page: Page, { armed = true } = {}): Promise<{ adRequests: string[] }> {
  const adRequests: string[] = [];
  page.on("request", (req) => {
    const origin = new URL(req.url()).origin;
    if (origin === AD_ORIGIN || origin === CONSENT_ORIGIN) adRequests.push(req.url());
  });
  if (armed) {
    await page.addInitScript(() => {
      (window as unknown as { __llFakeConsent: boolean }).__llFakeConsent = true;
    });
  }
  await page.route(`${AD_ORIGIN}/**`, (route) => route.fulfill({ contentType: "application/javascript", body: STUB }));
  await page.route(`${CONSENT_ORIGIN}/**`, (route) => route.fulfill({ status: 404, body: "" }));
  return { adRequests };
}

const banner = (page: Page) => page.locator("[data-consent-banner]");

async function expectNoCookies(page: Page) {
  expect(await page.context().cookies()).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).toBe("");
}

test.describe("fixture build: consent gate (armed fake adapter)", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("Fixture, idle: the banner shows above the Navigation bar, takes no focus, loads no ad and sets no cookie", async ({ page }) => {
    const { adRequests } = await harness(page);
    await page.goto(fx("/en/"));
    await expect(banner(page)).toBeVisible();
    await expect(page.getByRole("region", { name: "Advertising cookies", exact: true })).toBeVisible();

    // Above the fixed bar, not overlapping it, and below it in stacking order.
    const b = (await banner(page).boundingBox())!;
    const nav = (await page.locator(".nav-bar").boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(nav.y + 0.5);
    expect(Number(await banner(page).evaluate((el) => getComputedStyle(el).zIndex))).toBeLessThan(
      Number(await page.locator(".nav-bar").evaluate((el) => getComputedStyle(el).zIndex)),
    );

    // Reject and Accept: equal size, each at least 44×44.
    const reject = (await page.locator("[data-consent-reject]").boundingBox())!;
    const accept = (await page.locator("[data-consent-accept]").boundingBox())!;
    expect(Math.abs(reject.width - accept.width)).toBeLessThan(1);
    expect(Math.abs(reject.height - accept.height)).toBeLessThan(1);
    expect(reject.width).toBeGreaterThanOrEqual(44);
    expect(reject.height).toBeGreaterThanOrEqual(44);

    // The banner never takes focus, and it is the page's last element.
    expect(await page.evaluate(() => document.activeElement?.closest("[data-consent-banner]") ?? null)).toBeNull();
    expect(await page.evaluate(() => document.body.lastElementChild?.hasAttribute("data-consent-banner"))).toBe(true);

    await page.waitForLoadState("networkidle");
    expect(adRequests).toEqual([]);
    await expectNoCookies(page);
    expect(await page.evaluate(() => localStorage.getItem("ll.consent"))).toBeNull();
  });

  test("scrolled to the bottom, the Disclaimer clears the banner", async ({ page }) => {
    await harness(page);
    await page.goto(fx("/en/"));
    await expect(banner(page)).toBeVisible();
    // The gate keeps --consent-reserve equal to the banner's height.
    await expect
      .poll(async () => {
        const reserve = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--consent-reserve")));
        return reserve >= (await banner(page).boundingBox())!.height - 1;
      })
      .toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect
      .poll(async () => {
        const d = (await page.locator("[data-disclaimer]").boundingBox())!;
        const b = (await banner(page).boundingBox())!;
        return d.y + d.height <= b.y + 0.5;
      })
      .toBe(true);
  });

  test("Tab reaches Reject then Accept after the page content, with visible focus rings", async ({ page }) => {
    await harness(page);
    await page.goto(fx("/en/"));
    await expect(banner(page)).toBeVisible();
    // Focus the last focusable element before the banner, then Tab into it.
    await page.evaluate(() => {
      const focusable = [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter(
        (el) => !el.closest("[data-consent-banner]") && el.offsetParent !== null && !(el as HTMLButtonElement).disabled,
      );
      focusable.at(-1)!.focus();
    });
    for (const which of ["data-consent-reject", "data-consent-accept"]) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate((attr) => document.activeElement?.hasAttribute(attr) ?? false, which)).toBe(true);
      const outline = await page.evaluate(() => {
        const s = getComputedStyle(document.activeElement!);
        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
      });
      expect(outline.style).not.toBe("none");
      expect(outline.width).toBeGreaterThan(0);
    }
  });

  test("Reject: the banner goes, no ad loads and no cookie is set, here and on the next page", async ({ page }) => {
    const { adRequests } = await harness(page);
    await page.goto(fx("/en/"));
    await page.locator("[data-consent-reject]").click();
    await expect(banner(page)).toBeHidden();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--consent-reserve").trim())).toBe("0px");
    await expectNoCookies(page);
    expect(await page.evaluate(() => localStorage.getItem("ll.consent"))).toBe("denied");

    await page.goto(fx(`/en/learn/${LEARN_ID}/`));
    await expect(banner(page)).toBeHidden();
    await page.waitForLoadState("networkidle");
    expect(adRequests).toEqual([]);
    expect(await page.locator("[data-stub-ad]").count()).toBe(0);
    await expectNoCookies(page);
  });

  test("Close without choosing: the banner comes back on reload and on the next page; no ad loads", async ({ page }) => {
    const { adRequests } = await harness(page);
    await page.goto(fx("/en/"));
    await expect(banner(page)).toBeVisible();
    await page.reload();
    await expect(banner(page)).toBeVisible();
    await page.goto(fx("/tr/"));
    await expect(banner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(adRequests).toEqual([]);
    await expectNoCookies(page);
  });

  test("Accept: the stub ad script is requested once, after the click, and fills only the named Ad slot bodies", async ({ page }) => {
    const { adRequests } = await harness(page);
    await page.goto(fx("/en/"));
    await expect(banner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(adRequests).toEqual([]);

    await page.locator("[data-consent-accept]").click();
    await expect(banner(page)).toBeHidden();
    await expect(page.locator("[data-stub-ad]")).toHaveCount(await page.locator("[data-ad-slot] > [data-ad-slot-body]").count());
    await expect(page.locator("[data-stub-ad]")).toHaveCount(1);
    expect(await page.locator("[data-stub-ad]").evaluate((el) => el.parentElement?.matches("[data-ad-slot='home-after-teasers'] > [data-ad-slot-body]"))).toBe(true);
    expect(adRequests).toEqual([`${AD_ORIGIN}/ad.js`]);
    expect(await page.locator(`script[src="${AD_ORIGIN}/ad.js"]`).count()).toBe(1);
    await expectNoCookies(page);

    // The stored choice: the next page loads the ad without asking.
    await page.goto(fx(`/en/learn/${LEARN_ID}/`));
    await expect(banner(page)).toBeHidden();
    await expect(page.locator("[data-ad-slot='learn-after-body'] [data-stub-ad]")).toHaveCount(1);
    expect(adRequests).toEqual([`${AD_ORIGIN}/ad.js`, `${AD_ORIGIN}/ad.js`]);
    await expectNoCookies(page);
  });

  for (const lang of ["tr", "en", "ar", "ru"]) {
    test(`axe: no violations on /${lang}/ with the banner open`, async ({ page }) => {
      await harness(page);
      await page.goto(fx(`/${lang}/`));
      await expect(banner(page)).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }
});

test.describe("fixture build: unarmed fake adapter", () => {
  test("Fixture, unarmed: no banner shows and no ad loads", async ({ page }) => {
    const { adRequests } = await harness(page, { armed: false });
    await page.goto(fx("/en/"));
    await expect(banner(page)).toHaveCount(1);
    await expect(banner(page)).toBeHidden();
    await page.waitForLoadState("networkidle");
    expect(adRequests).toEqual([]);
    await expectNoCookies(page);
  });
});

test.describe("real build: ads off", () => {
  test("no consent banner on any page", async ({ page }) => {
    for (const path of ["/tr/", "/en/", "/tr/learn/", "/en/currency/usd/"]) {
      await page.goto(path);
      await expect(page.locator("[data-consent-banner]"), path).toHaveCount(0);
      expect(await page.locator("script[src]").evaluateAll((els) => els.map((el) => (el as HTMLScriptElement).src).filter((src) => !src.startsWith(location.origin)))).toEqual([]);
    }
  });

  test("no consent or ad code in dist/_astro, and no page loads the gate", () => {
    const js = readdirSync(`${DIST}_astro`)
      .filter((f) => f.endsWith(".js"))
      .map((f) => readFileSync(`${DIST}_astro/${f}`, "utf8"))
      .join("\n");
    for (const marker of ["llAdNetwork", "ll.consent", "__llFakeConsent", "data-consent", "consent-banner", "ads.example", "consent.example"]) {
      expect(js.includes(marker), marker).toBe(false);
    }
    const html = readFileSync(`${DIST}tr/index.html`, "utf8");
    expect(html).not.toMatch(/ConsentGate|data-consent/);
  });

  test("the fixture build's scripts do carry the fake adapter (so the check above is meaningful)", () => {
    const dir = fileURLToPath(new URL("../../dist-fixtures/_astro/", import.meta.url));
    const js = readdirSync(dir)
      .filter((f) => f.endsWith(".js"))
      .map((f) => readFileSync(`${dir}${f}`, "utf8"))
      .join("\n");
    for (const marker of ["__llFakeConsent", "ll.consent", "llAdNetwork"]) expect(js.includes(marker), marker).toBe(true);
  });
});
