import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";

// The accessible page shell (Story 1.9): skip link, header + wordmark, the one Navigation bar,
// main and footer, plus keyboard, reflow, sticky/fixed and axe checks on every page template.

const PAGES = ["/tr/", "/en/", "/", "/404.html", "/tr/404.html", "/en/404.html"] as const;
const PHONE = { width: 375, height: 800 };
const DESKTOP = { width: 1280, height: 800 };

/** The wordmark's home link per page: the page's own language, or the default one. */
const HOME_OF: Record<(typeof PAGES)[number], string> = {
  "/tr/": "/tr/",
  "/en/": "/en/",
  "/": `/${siteConfig.locales.default}/`,
  "/404.html": `/${siteConfig.locales.default}/`,
  "/tr/404.html": "/tr/",
  "/en/404.html": "/en/",
};

const FOCUS_RING = { light: "rgb(0, 121, 107)", dark: "rgb(77, 208, 190)" } as const;

/** Bounding box of `selector`, failing when it is not rendered. */
async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  expect(b, `${selector} is rendered`).not.toBeNull();
  return b!;
}

async function position(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => getComputedStyle(el).position);
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/**
 * Language pages carry the switch-suggestion notice container between header and main (Story 1.10);
 * not-found pages never do (Story 1.12).
 */
const BODY_ORDER: Record<(typeof PAGES)[number], string[]> = {
  "/tr/": ["a", "header", "div", "main", "footer"],
  "/en/": ["a", "header", "div", "main", "footer"],
  "/": ["a", "header", "main", "footer"],
  "/404.html": ["a", "header", "main", "footer"],
  "/tr/404.html": ["a", "header", "main", "footer"],
  "/en/404.html": ["a", "header", "main", "footer"],
};

for (const path of PAGES) {
  test.describe(`${path} shell`, () => {
    // With JavaScript, / redirects to a language home (Story 1.10). Blocking its script leaves the
    // page as a no-JS visitor sees it, while tests can still evaluate in it.
    if (path === "/") {
      test.beforeEach(async ({ page }) => {
        await page.route("**/_astro/index.astro_astro_type_script_*.js", (route) => route.abort());
      });
    }

    test("has exactly one header, labelled nav, main#main and footer, in that order", async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("header")).toHaveCount(1);
      await expect(page.locator("nav")).toHaveCount(1);
      await expect(page.locator("nav[aria-label]")).toHaveCount(1);
      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.locator("main#main[tabindex='-1']")).toHaveCount(1);
      await expect(page.locator("footer")).toHaveCount(1);
      const order = await page.evaluate(() =>
        [...document.body.children].filter((el) => el.tagName !== "SCRIPT").map((el) => el.tagName.toLowerCase()),
      );
      expect(order).toEqual(BODY_ORDER[path]);
      await expect(page.locator("header nav")).toHaveCount(1);
    });

    test("the first focusable element is the skip link, then wordmark, then the nav", async ({ page }) => {
      await page.goto(path);
      await page.keyboard.press("Tab");
      await expect(page.locator(".skip-link")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.locator(".wordmark")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.locator("nav a").first()).toBeFocused();
    });

    test("the wordmark is the literal text, not a heading, linking to the home page", async ({ page }) => {
      await page.goto(path);
      const wordmark = page.locator("header .wordmark");
      await expect(wordmark).toHaveText("Lira Lens");
      await expect(wordmark).toHaveAttribute("href", HOME_OF[path]);
      await expect(page.locator("header :is(h1, h2, h3, h4, h5, h6)")).toHaveCount(0);
      const decoration = await wordmark.evaluate((el) => getComputedStyle(el).textDecorationLine);
      expect(decoration).toBe("none");
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`has no WCAG 2.1 A/AA violations in ${scheme} mode (desktop and phone)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize(DESKTOP);
        await page.goto(path);
        await expectNoAxeViolations(page);
        await page.setViewportSize(PHONE);
        await page.goto(path);
        await expectNoAxeViolations(page);
      });
    }

    test("reflows at 320px with text-spacing overrides and doubled text sizes", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      await page.addStyleTag({
        content: `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
p { margin-block-end: 2em !important; }`,
      });
      await page.evaluate(() => {
        const root = document.documentElement;
        const style = getComputedStyle(root);
        for (const name of ["rate-hero", "title-1", "title-2", "body", "label", "caption"]) {
          const prop = `--type-${name}-size`;
          const value = style.getPropertyValue(prop).trim();
          if (!value) throw new Error(`missing token ${prop}`);
          root.style.setProperty(prop, `calc(2 * ${value})`);
        }
      });
      const result = await page.evaluate(() => {
        const doc = document.documentElement;
        const overflowing = [...document.querySelectorAll<HTMLElement>("body, body *")]
          .filter((el) => el.scrollWidth > el.clientWidth && el.clientWidth > 0)
          .map((el) => `${el.tagName.toLowerCase()}.${el.className} ${el.scrollWidth}>${el.clientWidth}`);
        return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, overflowing };
      });
      expect(result.scrollWidth).toBeLessThanOrEqual(result.clientWidth);
      expect(result.overflowing).toEqual([]);
      // The skip link still fits when focused.
      await page.keyboard.press("Tab");
      const skip = await box(page, ".skip-link");
      expect(skip.x + skip.width).toBeLessThanOrEqual(320);
    });
  });
}

test.describe("skip link", () => {
  test("first Tab on /tr/ shows it in Turkish and Enter moves focus to main", async ({ page }) => {
    await page.goto("/tr/");
    const skip = page.locator(".skip-link");
    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await expect(skip).toHaveText("İçeriğe geç");
    await expect(skip).toHaveAttribute("href", "#main");
    expect(await skip.evaluate((el) => getComputedStyle(el).clipPath)).toBe("none");
    const b = await box(page, ".skip-link");
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main")).toBeFocused();
    // main is a focus target, not a control: no ring around the whole content.
    expect(await page.locator("main#main").evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
  });

  test("on a phone, following it leaves the start of main clear of the sticky header", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/en/");
    await page.evaluate(() => {
      const main = document.querySelector("main")!;
      for (let i = 0; i < 60; i++) {
        const p = document.createElement("p");
        p.textContent = `Filler line ${i}`;
        main.append(p);
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main")).toBeFocused();
    const check = await page.evaluate(() => {
      const first = document.querySelector("main")!.firstElementChild as HTMLElement;
      const r = first.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + 1, r.top + 1);
      return { top: r.top, hitInFirst: !!hit && first.contains(hit) };
    });
    expect(check.top).toBeGreaterThanOrEqual(0);
    expect(check.hitInFirst).toBe(true);
  });

  test("is visually hidden until focused", async ({ page }) => {
    await page.goto("/en/");
    const skip = page.locator(".skip-link");
    await expect(skip).toHaveText("Skip to content");
    expect(await skip.evaluate((el) => getComputedStyle(el).clipPath)).not.toBe("none");
  });
});

test.describe("focus ring", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`is a 2px ${scheme} focus-ring outline, offset 2px, on every shell control`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/en/");
      for (const selector of [".skip-link", ".wordmark", "nav a"]) {
        await page.keyboard.press("Tab");
        const ring = await page.locator(selector).first().evaluate((el) => {
          const s = getComputedStyle(el);
          return { style: s.outlineStyle, width: s.outlineWidth, offset: s.outlineOffset, color: s.outlineColor };
        });
        expect(ring, selector).toEqual({ style: "solid", width: "2px", offset: "2px", color: FOCUS_RING[scheme] });
      }
    });
  }
});

test.describe("phone (375×800)", () => {
  test.use({ viewport: PHONE });

  test("the bottom tab draws its focus ring inside, clear of the screen edges", async ({ page }) => {
    await page.goto("/en/");
    for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
    const tab = page.locator("nav a").first();
    await expect(tab).toBeFocused();
    const ring = await tab.evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: s.outlineWidth, offset: s.outlineOffset };
    });
    expect(ring).toEqual({ style: "solid", width: "2px", offset: "-4px" });
  });

  test("the Navigation bar is fixed at the bottom with an active Home tab", async ({ page }) => {
    await page.goto("/en/");
    expect(await position(page, "nav")).toBe("fixed");
    const nav = await box(page, "nav");
    expect(nav.y + nav.height).toBeCloseTo(PHONE.height, 0);
    expect(nav.height).toBeGreaterThanOrEqual(56);
    expect(nav.width).toBeCloseTo(PHONE.width, 0);

    const home = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" });
    await expect(home).toHaveAttribute("aria-current", "page");
    await expect(home).toHaveAttribute("href", "/en/");
    const tab = await home.boundingBox();
    expect(tab!.width).toBeGreaterThanOrEqual(44);
    expect(tab!.height).toBeGreaterThanOrEqual(44);

    // Icon (decorative, currentColor) above the caption label; active tab in brand with a 2px indicator.
    const icon = home.locator("svg");
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    const iconBox = await icon.boundingBox();
    const labelBox = await home.locator(".nav-bar__label").boundingBox();
    expect(iconBox!.y + iconBox!.height).toBeLessThanOrEqual(labelBox!.y + 0.5);
    const style = await home.evaluate((el) => {
      const s = getComputedStyle(el);
      return { color: s.color, indicator: s.borderTopWidth, indicatorColor: s.borderTopColor, fill: getComputedStyle(el.querySelector("path")!).fill };
    });
    expect(style.color).toBe("rgb(0, 121, 107)");
    expect(style.indicator).toBe("2px");
    expect(style.indicatorColor).toBe(style.color);
    expect(style.fill).toBe(style.color);
  });

  test("the header is sticky and the content has the mobile margin", async ({ page }) => {
    await page.goto("/en/");
    expect(await position(page, "header")).toBe("sticky");
    const main = await box(page, "main h1");
    expect(main.x).toBeCloseTo(16, 0);
  });


  for (const path of ["/en/", "/tr/"]) {
    test(`${path}: the bar never covers the last line of main, even with two-line labels`, async ({ page }) => {
      await page.goto(path);
      await page.evaluate(() => {
        const main = document.querySelector("main")!;
        const last = main.lastElementChild!;
        for (let i = 0; i < 40; i++) {
          const p = document.createElement("p");
          p.textContent = `Filler line ${i}`;
          main.insertBefore(p, last);
        }
        // Force the tab label onto two lines.
        const label = document.querySelector(".nav-bar__label")!;
        const text = label.textContent ?? "";
        label.append(document.createElement("br"), text);
      });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const check = await page.evaluate(() => {
        // The last rendered element: a component's module <script> may follow it (Story 1.14).
        const last = [...document.querySelector("main")!.children].filter((e) => e.tagName !== "SCRIPT").at(-1) as HTMLElement;
        const r = last.getBoundingClientRect();
        const nav = document.querySelector("nav")!.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + 1, r.bottom - 1);
        return { lastBottom: r.bottom, navTop: nav.top, hitInLast: !!hit && last.contains(hit) };
      });
      expect(check.hitInLast).toBe(true);
      expect(check.lastBottom).toBeLessThanOrEqual(check.navTop);
    });
  }
});

test.describe("phone (375×800), no JavaScript", () => {
  test.use({ viewport: PHONE, javaScriptEnabled: false });

  test("root and not-found pages have no active nav item", async ({ page }) => {
    for (const path of ["/", "/404.html", "/tr/404.html", "/en/404.html"]) {
      await page.goto(path);
      await expect(page.locator("nav [aria-current]")).toHaveCount(0);
    }
  });
});

test.describe("desktop (1280×800)", () => {
  test.use({ viewport: DESKTOP });

  test("the nav links sit in the header at the top, with desktop margins", async ({ page }) => {
    await page.goto("/en/");
    await expect(page.locator("nav")).toHaveCount(1);
    expect(await position(page, "header")).toBe("sticky");
    expect(await position(page, "nav")).toBe("static");
    const header = await box(page, "header");
    const nav = await box(page, "nav");
    expect(header.y).toBe(0);
    expect(nav.y).toBeGreaterThanOrEqual(header.y);
    expect(nav.y + nav.height).toBeLessThanOrEqual(header.y + header.height);
    // Home, Charts, Events (27 published Events) and What's Ahead (built since the notes were published on 2026-12-08).
    await expect(page.locator("nav svg")).toHaveCount(4);
    for (const icon of await page.locator("nav svg").all()) await expect(icon).toBeHidden();
    // Home is current on /en/; Charts (Story 1.13) is not.
    await expect(page.locator("nav a").first()).toHaveAttribute("aria-current", "page");
    await expect(page.locator("nav [aria-current]")).toHaveCount(1);

    for (const selector of [".wordmark", "nav a"]) {
      const b = await box(page, selector);
      expect(b.width, selector).toBeGreaterThanOrEqual(44);
      expect(b.height, selector).toBeGreaterThanOrEqual(44);
    }

    // Content capped at --content-max (960px) and centred.
    const h1 = await box(page, "main h1");
    expect(h1.width).toBeLessThanOrEqual(960);
    expect(h1.x).toBeCloseTo((DESKTOP.width - 960) / 2, 0);
  });

  test("uses the 32px margin just above the breakpoint", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 800 });
    await page.goto("/en/");
    const h1 = await box(page, "main h1");
    expect(h1.x).toBeCloseTo(32, 0);
  });
});

test.describe("landscape phone (667×375)", () => {
  test.use({ viewport: { width: 667, height: 375 } });

  test("the nav is static text links in the header, each at least 44×44", async ({ page }) => {
    await page.goto("/en/");
    expect(await position(page, "header")).toBe("static");
    expect(await position(page, "nav")).toBe("static");
    // Home, Charts, Events (27 published Events) and What's Ahead (built since the notes were published on 2026-12-08).
    await expect(page.locator("nav svg")).toHaveCount(4);
    for (const icon of await page.locator("nav svg").all()) await expect(icon).toBeHidden();
    for (const link of await page.locator("nav a").all()) {
      const b = await link.boundingBox();
      expect(b!.width).toBeGreaterThanOrEqual(44);
      expect(b!.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("short screens", () => {
  for (const viewport of [
    { width: 800, height: 400 },
    { width: 400, height: 400 },
  ]) {
    test(`${viewport.width}×${viewport.height}: header and nav are static and no space is reserved`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/en/");
      expect(await position(page, "header")).toBe("static");
      expect(await position(page, "nav")).toBe("static");
      expect(await page.evaluate(() => getComputedStyle(document.body).paddingBottom)).toBe("0px");
    });
  }
});

test.describe("reduced motion", () => {
  test("turns off animation, transitions and smooth scrolling", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en/");
    const s = await page.evaluate(() => {
      const el = document.createElement("div");
      el.style.animation = "spin 1s infinite";
      el.style.transition = "transform 1s";
      document.querySelector("main")!.append(el);
      const cs = getComputedStyle(el);
      return {
        animation: cs.animationName,
        transitionProperty: cs.transitionProperty,
        transitionDuration: cs.transitionDuration,
        scroll: getComputedStyle(document.documentElement).scrollBehavior,
      };
    });
    expect(s.animation).toBe("none");
    expect(s.transitionDuration).toBe("0s");
    expect(s.scroll).toBe("auto");
  });
});
