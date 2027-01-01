import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 1.10: language memory, the root language picker, the Language switcher and the switch
// suggestion. Every row of the spec's I/O matrix has a test here.

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));

/** Makes `navigator.languages` (and `navigator.language`) report `languages` on every page load. */
async function browserLanguages(page: Page, languages: readonly string[]) {
  await page.addInitScript((langs) => {
    Object.defineProperty(Navigator.prototype, "languages", { configurable: true, get: () => langs });
    Object.defineProperty(Navigator.prototype, "language", { configurable: true, get: () => langs[0] ?? "" });
  }, languages);
}

/** Seeds localStorage from a page that never redirects and shows no notice. */
async function seedStorage(page: Page, values: Record<string, string>) {
  await page.goto("/404.html");
  await page.evaluate((entries) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
  }, values);
}

const storageValue = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

/** The visible switch-suggestion notices. */
const visibleNotices = (page: Page) => page.locator(".lang-notice:not([hidden])");

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/** Fails the test on any uncaught page error. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test.afterEach(async ({ context }) => {
  // No cookies, ever.
  expect(await context.cookies()).toEqual([]);
});

test.describe("root language picker", () => {
  test("remembered: ll.lang=en with a Turkish browser lands on /en/", async ({ page }) => {
    await browserLanguages(page, ["tr-TR"]);
    await seedStorage(page, { "ll.lang": "en" });
    await page.goto("/");
    await page.waitForURL("/en/");
  });

  for (const [languages, expected] of [
    [["en-US"], "/en/"],
    [["de-DE", "en"], "/en/"],
    [["de-DE"], "/tr/"],
    [["tr-TR"], "/tr/"],
  ] as const) {
    test(`browser ${languages.join(",")} with no storage lands on ${expected}`, async ({ page }) => {
      await browserLanguages(page, languages);
      await page.goto("/");
      await page.waitForURL(expected);
      expect(await storageValue(page, "ll.lang")).toBeNull();
    });
  }

  test("has no Language switcher and no notice", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator(".lang-switcher")).toHaveCount(0);
    await expect(page.locator(".lang-notice")).toHaveCount(0);
    expect(await context.cookies()).toEqual([]);
    await context.close();
  });

  test("without JS it stays on / and shows plain links to /tr/ and /en/ in main", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");
    expect(new URL(page.url()).pathname).toBe("/");
    for (const [code, name] of [
      ["tr", "Türkçe"],
      ["en", "English"],
    ] as const) {
      const link = page.getByRole("main").getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", `/${code}/`);
      await expect(link).toHaveAttribute("lang", code);
      await expect(link).toHaveAttribute("hreflang", code);
    }
    await page.getByRole("main").getByRole("link", { name: "English", exact: true }).click();
    await page.waitForURL("/en/");
    await context.close();
  });

  test("clicking a picker link remembers the language", async ({ page }) => {
    // Serve the root script without its redirect, so the picker stays on screen to be clicked.
    await page.route("**/_astro/index.astro_astro_type_script_*.js", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace("location.replace(", "void(");
      await route.fulfill({ response, body });
    });
    await browserLanguages(page, ["tr-TR"]);
    await page.goto("/");
    await page.getByRole("main").getByRole("link", { name: "English", exact: true }).click();
    await page.waitForURL("/en/");
    expect(await storageValue(page, "ll.lang")).toBe("en");
  });
});

test.describe("deep links and the switch-suggestion notice", () => {
  test("ll.lang=tr on /en/ stays on /en/ and shows the Turkish notice", async ({ page }) => {
    await browserLanguages(page, ["en-US"]);
    await seedStorage(page, { "ll.lang": "tr" });
    await page.goto("/en/");
    await page.waitForLoadState("load");
    expect(new URL(page.url()).pathname).toBe("/en/");
    const notice = visibleNotices(page);
    await expect(notice).toHaveCount(1);
    await expect(notice).toHaveAttribute("role", "status");
    await expect(notice).toHaveAttribute("lang", "tr");
    const link = notice.getByRole("link", { name: "Bu sayfa Türkçe de mevcut" });
    await expect(link).toHaveAttribute("href", "/tr/");
    const dismiss = notice.getByRole("button", { name: "Kapat" });
    await expect(dismiss).toBeVisible();
    const b = await dismiss.boundingBox();
    expect(b!.width).toBeGreaterThanOrEqual(44);
    expect(b!.height).toBeGreaterThanOrEqual(44);
    // The notice sits between the header and main.
    const order = await page.evaluate(() => {
      const n = document.querySelector(".lang-notice:not([hidden])")!;
      const header = document.querySelector("header")!;
      const main = document.querySelector("main")!;
      return {
        afterHeader: !!(header.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING),
        beforeMain: !!(main.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING),
      };
    });
    expect(order).toEqual({ afterHeader: true, beforeMain: true });
  });

  test("the browser language is suggested when nothing is stored", async ({ page }) => {
    await browserLanguages(page, ["en-US"]);
    await page.goto("/tr/");
    await expect(visibleNotices(page)).toHaveCount(1);
    await expect(visibleNotices(page).getByRole("link", { name: "This page is also in English" })).toHaveAttribute("href", "/en/");
    await expect(visibleNotices(page).getByRole("button", { name: "Dismiss" })).toBeVisible();
    // Visiting a page stores nothing.
    expect(await storageValue(page, "ll.lang")).toBeNull();
  });

  test("match: ll.lang=en on /en/ shows no notice", async ({ page }) => {
    await browserLanguages(page, ["tr-TR"]);
    await seedStorage(page, { "ll.lang": "en" });
    await page.goto("/en/");
    await page.waitForLoadState("load");
    await expect(visibleNotices(page)).toHaveCount(0);
  });

  test("no notice without JS", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, locale: "en-US" });
    const page = await context.newPage();
    await page.goto("/tr/");
    // One hidden notice per other enabled language.
    await expect(page.locator(".lang-notice")).toHaveCount(3);
    await expect(visibleNotices(page)).toHaveCount(0);
    await context.close();
  });

  test("dismiss: the notice goes, stays gone after reload, and ll.langNoticeDismissed=1", async ({ page }) => {
    await browserLanguages(page, ["en-US"]);
    await page.goto("/tr/");
    await visibleNotices(page).getByRole("button", { name: "Dismiss" }).click();
    await expect(visibleNotices(page)).toHaveCount(0);
    expect(await storageValue(page, "ll.langNoticeDismissed")).toBe("1");
    await page.reload();
    await page.waitForLoadState("load");
    await expect(visibleNotices(page)).toHaveCount(0);
  });

  test("clicking the notice link remembers the language", async ({ page }) => {
    await browserLanguages(page, ["en-US"]);
    await page.goto("/tr/");
    await visibleNotices(page).getByRole("link").click();
    await page.waitForURL("/en/");
    expect(await storageValue(page, "ll.lang")).toBe("en");
    await expect(visibleNotices(page)).toHaveCount(0);
  });
});

test.describe("Language switcher", () => {
  test("sits in the header after the nav with the localized name and the upper-case code", async ({ page }) => {
    for (const [path, name, code] of [
      ["/tr/", "Dil: Türkçe", "TR"],
      ["/en/", "Language: English", "EN"],
    ] as const) {
      await page.goto(path);
      const summary = page.locator("header .lang-switcher summary");
      await expect(summary).toHaveAccessibleName(name);
      await expect(summary).toHaveAttribute("aria-haspopup", "true");
      await expect(summary).toHaveAttribute("aria-expanded", "false");
      await expect(summary.locator(".lang-switcher__code")).toHaveText(code);
      await expect(summary.locator("svg")).toHaveAttribute("aria-hidden", "true");
      const afterNav = await page.evaluate(() => {
        const nav = document.querySelector("header nav")!;
        const sw = document.querySelector("header .lang-switcher")!;
        return !!(nav.compareDocumentPosition(sw) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      expect(afterNav).toBe(true);
    }
  });

  test("lists every enabled language as a real link, named in its own language", async ({ page }) => {
    await page.goto("/tr/");
    await page.locator(".lang-switcher summary").click();
    await expect(page.locator(".lang-switcher summary")).toHaveAttribute("aria-expanded", "true");
    const links = page.locator(".lang-switcher__menu a");
    await expect(links).toHaveCount(4);
    const tr = links.filter({ hasText: "Türkçe" });
    const en = links.filter({ hasText: "English" });
    await expect(tr).toHaveAttribute("href", "/tr/");
    await expect(tr).toHaveAttribute("aria-current", "true");
    await expect(en).toHaveAttribute("href", "/en/");
    await expect(en).not.toHaveAttribute("aria-current", /.*/);
    const ar = links.filter({ hasText: "العربية" });
    const ru = links.filter({ hasText: "Русский" });
    await expect(ar).toHaveAttribute("href", "/ar/");
    await expect(ru).toHaveAttribute("href", "/ru/");
    for (const [link, code] of [
      [tr, "tr"],
      [en, "en"],
      [ar, "ar"],
      [ru, "ru"],
    ] as const) {
      await expect(link).toHaveAttribute("lang", code);
      await expect(link).toHaveAttribute("hreflang", code);
      await expect(link).toHaveAttribute("dir", code === "ar" ? "rtl" : "ltr");
      const b = await link.boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(44);
      expect(b!.width).toBeGreaterThanOrEqual(44);
    }
    const s = await page.locator(".lang-switcher summary").boundingBox();
    expect(s!.width).toBeGreaterThanOrEqual(44);
    expect(s!.height).toBeGreaterThanOrEqual(44);
  });

  test("the menu is a surface with a border and the overlay shadow, anchored to the inline end", async ({ page }) => {
    await page.goto("/en/");
    await page.locator(".lang-switcher summary").click();
    const menu = page.locator(".lang-switcher__menu");
    const style = await menu.evaluate((el) => {
      const s = getComputedStyle(el);
      return { shadow: s.boxShadow, border: s.borderTopStyle, bg: s.backgroundColor };
    });
    expect(style.shadow).not.toBe("none");
    expect(style.border).toBe("solid");
    expect(style.bg).toBe("rgb(255, 255, 255)");
    const m = await menu.boundingBox();
    const d = await page.locator(".lang-switcher").boundingBox();
    expect(m!.x + m!.width).toBeCloseTo(d!.x + d!.width, 0);
  });

  test("switch: picking English on /tr/ goes to /en/, remembers it and shows no notice", async ({ page }) => {
    await browserLanguages(page, ["tr-TR"]);
    await page.goto("/tr/");
    await page.locator(".lang-switcher summary").click();
    await page.locator(".lang-switcher__menu").getByRole("link", { name: "English" }).click();
    await page.waitForURL("/en/");
    expect(await storageValue(page, "ll.lang")).toBe("en");
    await page.waitForLoadState("load");
    await expect(visibleNotices(page)).toHaveCount(0);
  });

  test("Esc closes the menu and returns focus to the summary", async ({ page }) => {
    await page.goto("/en/");
    const summary = page.locator(".lang-switcher summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(summary).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(page.locator(".lang-switcher__menu a").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".lang-switcher")).not.toHaveAttribute("open", /.*/);
    await expect(summary).toHaveAttribute("aria-expanded", "false");
    await expect(summary).toBeFocused();
  });

  test("Esc also closes a menu opened with the mouse", async ({ page }) => {
    await page.goto("/en/");
    const summary = page.locator(".lang-switcher summary");
    await summary.click();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Escape");
    await expect(page.locator(".lang-switcher__menu")).toBeHidden();
    await expect(summary).toHaveAttribute("aria-expanded", "false");
    await expect(summary).toBeFocused();
  });

  test("desktop: the switcher ends the header row, right after the nav", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/en/");
    const inner = await page.locator(".site-header__inner").evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return { right: r.right - parseFloat(s.paddingRight), gap: parseFloat(s.columnGap) };
    });
    const sw = (await page.locator(".lang-switcher").boundingBox())!;
    const nav = (await page.locator(".nav-bar").boundingBox())!;
    const space4 = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-4")));
    expect(inner.gap).toBe(space4);
    expect(Math.abs(sw.x + sw.width - inner.right)).toBeLessThanOrEqual(1);
    expect(Math.abs(sw.x - (nav.x + nav.width) - space4)).toBeLessThanOrEqual(1);
  });

  test("a click outside closes the menu", async ({ page }) => {
    await page.goto("/en/");
    const summary = page.locator(".lang-switcher summary");
    await summary.click();
    await expect(page.locator(".lang-switcher__menu")).toBeVisible();
    await page.locator("main h1").click();
    await expect(page.locator(".lang-switcher__menu")).toBeHidden();
    await expect(summary).toHaveAttribute("aria-expanded", "false");
  });

  test("summary and links use the shell focus ring", async ({ page }) => {
    await page.goto("/en/");
    const summary = page.locator(".lang-switcher summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    const ring = (sel: string) =>
      page.locator(sel).first().evaluate((el) => {
        const s = getComputedStyle(el);
        return { style: s.outlineStyle, width: s.outlineWidth };
      });
    expect(await ring(".lang-switcher summary")).toEqual({ style: "solid", width: "2px" });
    await page.keyboard.press("Tab");
    expect(await ring(".lang-switcher__menu a")).toEqual({ style: "solid", width: "2px" });
  });

  test("works without JS: the details opens and the link goes to /en/", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/tr/");
    // Without the script there is no aria-expanded to go stale.
    await expect(page.locator(".lang-switcher summary")).not.toHaveAttribute("aria-expanded", /.*/);
    await page.locator(".lang-switcher summary").click();
    await expect(page.locator(".lang-switcher")).toHaveAttribute("open", "");
    await page.locator(".lang-switcher__menu").getByRole("link", { name: "English" }).click();
    await page.waitForURL("/en/");
    await context.close();
  });

  test("on every not-found page the links go to each language's Home, with no notice", async ({ page }) => {
    for (const path of ["/404.html", "/tr/404.html", "/en/404.html"]) {
      await page.goto(path);
      await expect(page.locator(".lang-switcher__menu a[hreflang=tr]"), path).toHaveAttribute("href", "/tr/");
      await expect(page.locator(".lang-switcher__menu a[hreflang=en]"), path).toHaveAttribute("href", "/en/");
      await expect(page.locator(".lang-notice"), path).toHaveCount(0);
    }
  });

  test("at 320px with the menu open there is no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const path of ["/tr/", "/en/", "/404.html", "/tr/404.html", "/en/404.html"]) {
      await page.goto(path);
      await page.locator(".lang-switcher summary").click();
      await expect(page.locator(".lang-switcher__menu")).toBeVisible();
      const r = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        menuRight: document.querySelector(".lang-switcher__menu")!.getBoundingClientRect().right,
        menuLeft: document.querySelector(".lang-switcher__menu")!.getBoundingClientRect().left,
      }));
      expect(r.scrollWidth, path).toBeLessThanOrEqual(r.clientWidth);
      expect(r.menuRight).toBeLessThanOrEqual(320);
      expect(r.menuLeft).toBeGreaterThanOrEqual(0);
    }
  });
});

test.describe("accessibility", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 375, height: 800 },
    ]) {
      test(`${scheme} ${viewport.width}px: zero axe violations with the notice shown and the menu open`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize(viewport);
        await browserLanguages(page, ["en-US"]);
        await page.goto("/tr/");
        await expect(visibleNotices(page)).toHaveCount(1);
        await expectNoAxeViolations(page);
        await page.locator(".lang-switcher summary").click();
        await expect(page.locator(".lang-switcher__menu")).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }
  }
});

test.describe("blocked or corrupt storage", () => {
  test("a throwing localStorage getter: root uses the browser language, notice and switcher still work", async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });
    await browserLanguages(page, ["en-US"]);
    await page.goto("/");
    await page.waitForURL("/en/");
    await page.goto("/tr/");
    await expect(visibleNotices(page)).toHaveCount(1);
    await visibleNotices(page).getByRole("button", { name: "Dismiss" }).click();
    await expect(visibleNotices(page)).toHaveCount(0);
    await page.locator(".lang-switcher summary").click();
    await page.locator(".lang-switcher__menu").getByRole("link", { name: "English" }).click();
    await page.waitForURL("/en/");
    expect(errors).toEqual([]);
  });

  test("a throwing setItem: switching still navigates without errors", async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    });
    await browserLanguages(page, ["tr-TR"]);
    await page.goto("/tr/");
    await page.locator(".lang-switcher summary").click();
    await page.locator(".lang-switcher__menu").getByRole("link", { name: "English" }).click();
    await page.waitForURL("/en/");
    expect(await storageValue(page, "ll.lang")).toBeNull();
    expect(errors).toEqual([]);
  });

  test("an Arabic browser: / lands on /ar/ and an English page suggests Arabic", async ({ page }) => {
    const errors = trackErrors(page);
    await browserLanguages(page, ["ar-SA"]);
    await page.goto("/");
    await page.waitForURL("/ar/");
    await page.waitForLoadState("load");
    await expect(visibleNotices(page)).toHaveCount(0);
    await page.goto("/en/");
    await expect(visibleNotices(page)).toHaveAttribute("lang", "ar");
    expect(errors).toEqual([]);
  });

  test('ll.lang="ar" is honoured over the browser language', async ({ page }) => {
    await browserLanguages(page, ["en-US"]);
    await seedStorage(page, { "ll.lang": "ar" });
    await page.goto("/");
    await page.waitForURL("/ar/");
  });

  for (const value of ["xx", "de"]) {
    test(`ll.lang="${value}" is ignored: root falls back to the browser language`, async ({ page }) => {
      const errors = trackErrors(page);
      await browserLanguages(page, ["en-US"]);
      await seedStorage(page, { "ll.lang": value, "ll.lastPair": "garbage" });
      await page.goto("/");
      await page.waitForURL("/en/");
      await page.goto("/tr/");
      await expect(visibleNotices(page)).toHaveAttribute("lang", "en");
      expect(errors).toEqual([]);
    });
  }
});

test.describe("built HTML", () => {
  /** Every .html file under dist/. */
  function htmlFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) return htmlFiles(full);
      return entry.endsWith(".html") ? [full] : [];
    });
  }

  test("has no inline script bodies (CSP script-src 'self')", () => {
    const files = htmlFiles(DIST);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const html = readFileSync(file, "utf8");
      for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        // Inline data (Story 1.14) is never executed: only type="application/json" may have a body.
        if (/\btype="application\/json"/.test(m[1]!)) continue;
        expect(m[1], `${relative(DIST, file)}: script without src`).toMatch(/\bsrc=/);
        expect(m[2]!.trim(), `${relative(DIST, file)}: inline script body`).toBe("");
      }
    }
  });

  test("every internal href points to a built page or file", () => {
    for (const file of htmlFiles(DIST)) {
      const html = readFileSync(file, "utf8");
      for (const m of html.matchAll(/\bhref="(\/[^"#?]*)/g)) {
        const path = m[1]!;
        const target = path.endsWith("/") ? join(DIST, path, "index.html") : join(DIST, path);
        expect(existsSync(target), `${relative(DIST, file)} links to ${path}`).toBe(true);
      }
    }
  });

  test("every page that can be indexed has all four hreflang languages", () => {
    for (const file of htmlFiles(DIST)) {
      const html = readFileSync(file, "utf8");
      if (/name="robots" content="noindex/.test(html)) continue;
      for (const code of ["tr", "en", "ar", "ru"]) expect(html, relative(DIST, file)).toContain(`hreflang="${code}"`);
    }
  });
});
