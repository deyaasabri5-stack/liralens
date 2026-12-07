import { expect, test, type Page } from "@playwright/test";

// Story 7.3: language switching and language precedence in four languages. Runs against the fixture
// build, where PUBLIC_LL_FIXTURE_LOCALES=ar,ru (playwright.config.ts) enables Arabic and Russian; the
// real build stays TR/EN (tests/e2e/language.spec.ts). Every row of the spec's I/O matrix that needs
// four languages has a test here. Keep FIXTURE_ORIGIN in sync with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

/** A fixture Event with a marker on USD/TRY's 5Y range (tests/e2e/event-sheet.spec.ts). */
const NORMAL = "2023-06-fixture-rate-decision";

const LANGS = [
  { code: "tr", name: "Türkçe", dir: "ltr", label: "Dil: Türkçe" },
  { code: "en", name: "English", dir: "ltr", label: "Language: English" },
  { code: "ar", name: "العربية", dir: "rtl", label: "اللغة: العربية" },
  { code: "ru", name: "Русский", dir: "ltr", label: "Язык: Русский" },
] as const;

/** Makes `navigator.languages` (and `navigator.language`) report `languages` on every page load. */
async function browserLanguages(page: Page, languages: readonly string[]) {
  await page.addInitScript((langs) => {
    Object.defineProperty(Navigator.prototype, "languages", { configurable: true, get: () => langs });
    Object.defineProperty(Navigator.prototype, "language", { configurable: true, get: () => langs[0] ?? "" });
  }, languages);
}

/** Seeds localStorage from a page that never redirects and shows no notice. */
async function seedStorage(page: Page, values: Record<string, string>) {
  await page.goto(fx("/404.html"));
  await page.evaluate((entries) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
  }, values);
}

const storageValue = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
const pathname = (page: Page) => new URL(page.url()).pathname;
const visibleNotices = (page: Page) => page.locator(".lang-notice:not([hidden])");
const switcherLink = (page: Page, code: string) => page.locator(`.lang-switcher__menu a[hreflang="${code}"]`);

/** Checks the page really is in `code`: `<html lang dir>` (rtl for Arabic), so a 404 or wrong page fails. */
async function expectPageLang(page: Page, code: string) {
  await expect(page.locator("html")).toHaveAttribute("lang", code);
  await expect(page.locator("html")).toHaveAttribute("dir", code === "ar" ? "rtl" : "ltr");
}

/** Opens the Event NORMAL from its marker on /{lang}/currency/usd/ (desktop side panel). */
async function openEventSheet(page: Page, lang: string) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(fx(`/${lang}/currency/usd/`));
  const chart = page.locator("[data-rate-chart]");
  await chart.scrollIntoViewIfNeeded();
  await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
  await page.locator('input[data-chart-range][value="5Y"]').check();
  await expect(chart).toHaveAttribute("data-drawn-range", "5Y");
  await page.locator(`[data-chart-markers] a.rate-chart__marker[data-event-id="${NORMAL}"]`).click();
  await expect(page).toHaveURL(fx(`/${lang}/events/${NORMAL}/`));
}

/** Collects uncaught page errors. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

let errors: string[] = [];

test.beforeEach(({ page }) => {
  errors = trackErrors(page);
});

test.afterEach(async ({ context }) => {
  // No cookies, ever, and no script error.
  expect(await context.cookies()).toEqual([]);
  expect(errors).toEqual([]);
});

test.describe("Language switcher in four languages", () => {
  for (const from of LANGS) {
    test(`on /${from.code}/currency/usd/: four links with lang, hreflang and dir; localized name; code ${from.code.toUpperCase()}`, async ({
      page,
    }) => {
      await page.goto(fx(`/${from.code}/currency/usd/`));
      const summary = page.locator("header .lang-switcher summary");
      await expect(summary).toHaveAccessibleName(from.label);
      await expect(summary).toHaveAttribute("aria-haspopup", "true");
      await expect(summary).toHaveAttribute("aria-expanded", "false");
      await expect(summary.locator(".lang-switcher__code")).toHaveText(from.code.toUpperCase());
      await summary.click();
      await expect(summary).toHaveAttribute("aria-expanded", "true");
      const links = page.locator(".lang-switcher__menu a");
      await expect(links).toHaveCount(4);
      for (const to of LANGS) {
        const link = switcherLink(page, to.code);
        await expect(link).toHaveText(to.name);
        await expect(link).toHaveAttribute("href", `/${to.code}/currency/usd/`);
        await expect(link).toHaveAttribute("lang", to.code);
        await expect(link).toHaveAttribute("dir", to.dir);
        if (to.code === from.code) await expect(link).toHaveAttribute("aria-current", "true");
        else await expect(link).not.toHaveAttribute("aria-current", /.*/);
      }
    });

    test(`switching from /${from.code}/currency/usd/ keeps the page and remembers each language`, async ({ page }) => {
      for (const to of LANGS) {
        if (to.code === from.code) continue;
        await page.goto(fx(`/${from.code}/currency/usd/`));
        await page.locator(".lang-switcher summary").click();
        await switcherLink(page, to.code).click();
        await page.waitForURL(fx(`/${to.code}/currency/usd/`));
        await expectPageLang(page, to.code);
        expect(await storageValue(page, "ll.lang")).toBe(to.code);
      }
    });
  }

  test("an open Event sheet switches to the same Event in Arabic", async ({ page }) => {
    await openEventSheet(page, "tr");
    await page.locator(".lang-switcher summary").click();
    // Opening the menu points every link at the Event address.
    for (const to of LANGS) await expect(switcherLink(page, to.code)).toHaveAttribute("href", `/${to.code}/events/${NORMAL}/`);
    await switcherLink(page, "ar").click();
    await page.waitForURL(fx(`/ar/events/${NORMAL}/`));
    await expectPageLang(page, "ar");
    expect(await storageValue(page, "ll.lang")).toBe("ar");
  });

  test("after the Event sheet closes (Back) with the menu open, the links point at the Currency page again", async ({ page }) => {
    await openEventSheet(page, "tr");
    await page.locator(".lang-switcher summary").click();
    await expect(switcherLink(page, "ru")).toHaveAttribute("href", `/ru/events/${NORMAL}/`);
    await page.goBack();
    await expect(page).toHaveURL(fx("/tr/currency/usd/"));
    await expect(page.locator("[data-event-sheet]")).toBeHidden();
    await expect(page.locator(".lang-switcher__menu")).toBeVisible();
    await switcherLink(page, "ru").hover();
    await expect(switcherLink(page, "ru")).toHaveAttribute("href", "/ru/currency/usd/");
    await switcherLink(page, "ru").click();
    await page.waitForURL(fx("/ru/currency/usd/"));
    await expectPageLang(page, "ru");
  });

  test("an Events-list filter set while the menu is open carries over", async ({ page }) => {
    await page.goto(fx("/en/events/"));
    await page.locator(".lang-switcher summary").click();
    await expect(switcherLink(page, "ru")).toHaveAttribute("href", "/ru/events/");
    await page.evaluate(() => history.replaceState(null, "", "/en/events/?type=tcmb-decision"));
    await switcherLink(page, "ru").click();
    await page.waitForURL(fx("/ru/events/?type=tcmb-decision"));
    await expectPageLang(page, "ru");
  });

  test("query string and hash carry over to the other language", async ({ page }) => {
    await page.goto(fx("/en/events/?type=tcmb-decision#main"));
    await page.locator(".lang-switcher summary").click();
    await switcherLink(page, "ru").click();
    await page.waitForURL(fx("/ru/events/?type=tcmb-decision#main"));
    await expectPageLang(page, "ru");
  });

  test("not-found pages keep each language's Home", async ({ page }) => {
    for (const path of ["/404.html", "/ar/404.html", "/ru/404.html"]) {
      await page.goto(fx(path));
      await page.locator(".lang-switcher summary").click();
      for (const to of LANGS) await expect(switcherLink(page, to.code), path).toHaveAttribute("href", `/${to.code}/`);
    }
  });
});

test.describe("root language precedence", () => {
  test("remembered: ll.lang=ru with a Turkish browser lands on /ru/", async ({ page }) => {
    await browserLanguages(page, ["tr-TR"]);
    await seedStorage(page, { "ll.lang": "ru" });
    await page.goto(fx("/"));
    await page.waitForURL(fx("/ru/"));
  });

  for (const [languages, expected] of [
    [["ar-SA"], "/ar/"],
    [["ru-RU"], "/ru/"],
    [["de-DE"], "/tr/"],
  ] as const) {
    test(`first visit with browser ${languages.join(",")} lands on ${expected}`, async ({ page }) => {
      await browserLanguages(page, languages);
      await page.goto(fx("/"));
      await page.waitForURL(fx(expected));
      expect(await storageValue(page, "ll.lang")).toBeNull();
    });
  }

  test("without JS / stays put and lists four language links in main", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(fx("/"));
    expect(pathname(page)).toBe("/");
    const links = page.getByRole("main").getByRole("link");
    await expect(links).toHaveCount(4);
    for (const l of LANGS) {
      const link = page.getByRole("main").getByRole("link", { name: l.name, exact: true });
      await expect(link).toHaveAttribute("href", `/${l.code}/`);
      await expect(link).toHaveAttribute("lang", l.code);
      await expect(link).toHaveAttribute("hreflang", l.code);
      await expect(link).toHaveAttribute("dir", l.dir);
    }
    expect(await context.cookies()).toEqual([]);
    await context.close();
  });
});

test.describe("deep links and the switch suggestion", () => {
  test("an Arabic browser on /tr/currency/usd/ stays there and sees the Arabic suggestion", async ({ page }) => {
    await browserLanguages(page, ["ar-SA"]);
    await page.goto(fx("/tr/currency/usd/"));
    await page.waitForLoadState("load");
    expect(pathname(page)).toBe("/tr/currency/usd/");
    const notice = visibleNotices(page);
    await expect(notice).toHaveCount(1);
    await expect(notice).toHaveAttribute("role", "status");
    await expect(notice).toHaveAttribute("lang", "ar");
    await expect(notice).toHaveAttribute("dir", "rtl");
    const link = notice.getByRole("link", { name: "هذه الصفحة متاحة أيضًا بالعربية" });
    await expect(link).toHaveAttribute("href", "/ar/currency/usd/");
    await link.click();
    await page.waitForURL(fx("/ar/currency/usd/"));
    await expectPageLang(page, "ar");
    expect(await storageValue(page, "ll.lang")).toBe("ar");
    await page.waitForLoadState("load");
    await expect(visibleNotices(page)).toHaveCount(0);
  });

  for (const l of LANGS) {
    test(`ll.lang=ru never redirects /${l.code}/currencies/`, async ({ page }) => {
      await browserLanguages(page, ["ar-SA"]);
      await seedStorage(page, { "ll.lang": "ru" });
      await page.goto(fx(`/${l.code}/currencies/`));
      await page.waitForLoadState("load");
      expect(pathname(page)).toBe(`/${l.code}/currencies/`);
      await expect(visibleNotices(page)).toHaveCount(l.code === "ru" ? 0 : 1);
      if (l.code !== "ru") await expect(visibleNotices(page)).toHaveAttribute("lang", "ru");
    });
  }

  test("dismiss: the 44px X hides it, ll.langNoticeDismissed=1, and later pages show none", async ({ page }) => {
    await browserLanguages(page, ["ru-RU"]);
    await page.goto(fx("/en/currency/usd/"));
    const notice = visibleNotices(page);
    await expect(notice).toHaveAttribute("lang", "ru");
    const dismiss = notice.getByRole("button", { name: "Закрыть" });
    const b = (await dismiss.boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
    await dismiss.click();
    await expect(visibleNotices(page)).toHaveCount(0);
    expect(await storageValue(page, "ll.langNoticeDismissed")).toBe("1");
    for (const path of ["/en/currency/usd/", "/tr/", "/ar/currencies/"]) {
      await page.goto(fx(path));
      await page.waitForLoadState("load");
      await expect(visibleNotices(page), path).toHaveCount(0);
    }
  });

  test("the suggestion link follows an open Event sheet", async ({ page }) => {
    await browserLanguages(page, ["ru-RU"]);
    await openEventSheet(page, "en");
    await visibleNotices(page).getByRole("link").click();
    await page.waitForURL(fx(`/ru/events/${NORMAL}/`));
    await expectPageLang(page, "ru");
  });
});

test.describe("blocked storage", () => {
  test("a throwing localStorage getter: AR and RU switching, the notice and its dismissal work without errors", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });
    await browserLanguages(page, ["ru-RU"]);
    await page.goto(fx("/"));
    await page.waitForURL(fx("/ru/"));
    await page.goto(fx("/ar/currency/usd/"));
    await expect(visibleNotices(page)).toHaveAttribute("lang", "ru");
    await visibleNotices(page).getByRole("button", { name: "Закрыть" }).click();
    await expect(visibleNotices(page)).toHaveCount(0);
    await page.locator(".lang-switcher summary").click();
    await switcherLink(page, "ru").click();
    await page.waitForURL(fx("/ru/currency/usd/"));
    await expectPageLang(page, "ru");
    await page.locator(".lang-switcher summary").click();
    await switcherLink(page, "ar").click();
    await page.waitForURL(fx("/ar/currency/usd/"));
    await expectPageLang(page, "ar");
  });
});
