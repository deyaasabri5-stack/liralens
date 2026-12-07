import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The page colors come from tokens.css and follow the device's light or dark setting (UX-DR1, UX-DR2).
const THEMES = {
  light: { bg: "rgb(247, 249, 249)", text: "rgb(15, 31, 28)", link: "rgb(0, 121, 107)" },
  dark: { bg: "rgb(14, 21, 19)", text: "rgb(232, 240, 238)", link: "rgb(77, 208, 190)" },
} as const;

/** The placeholder pages have no links yet, so one is injected into <main> to read its computed style. */
async function computed(page: Page) {
  return page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = "x";
    document.querySelector("main")!.append(a);
    const body = getComputedStyle(document.body);
    const link = getComputedStyle(a);
    return {
      bg: body.backgroundColor,
      text: body.color,
      link: link.color,
      linkDecoration: link.textDecorationLine,
      numeric: body.fontVariantNumeric,
    };
  });
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} color scheme`, () => {
    test.use({ colorScheme: scheme });

    for (const path of ["/tr/", "/en/"]) {
      test(`${path} uses the ${scheme} tokens`, async ({ page }) => {
        await page.goto(path);
        const style = await computed(page);
        expect(style.bg).toBe(THEMES[scheme].bg);
        expect(style.text).toBe(THEMES[scheme].text);
        expect(style.link).toBe(THEMES[scheme].link);
        expect(style.linkDecoration).toContain("underline");
        expect(style.numeric).toContain("tabular-nums");
      });
    }
  });
}

test.describe("dark color scheme accessibility", () => {
  test.use({ colorScheme: "dark" });

  for (const path of ["/tr/", "/en/"]) {
    test(`${path} has no WCAG 2.1 A/AA violations in dark mode`, async ({ page }) => {
      await page.goto(path);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
    });
  }
});

// Story 7.5, D3: the rate-hero tracking stays -0.5px in Arabic (the hero shows digits and separators
// only); every other Arabic text keeps letter-spacing 0.
test("a lang=\"ar\" element switches to the Arabic ramp", async ({ page }) => {
  await page.goto("/en/");
  const ar = await page.evaluate(() => {
    const p = document.createElement("p");
    p.lang = "ar";
    p.textContent = "ليرة";
    document.querySelector("main")!.append(p);
    const style = getComputedStyle(p);
    return {
      bodySize: style.getPropertyValue("--type-body-size").trim(),
      bodyLineHeight: style.getPropertyValue("--type-body-line-height").trim(),
      heroLetterSpacing: style.getPropertyValue("--type-rate-hero-letter-spacing").trim(),
      fontFamily: style.fontFamily,
      letterSpacing: style.letterSpacing,
    };
  });
  expect(ar.bodySize).toBe("17px");
  expect(ar.bodyLineHeight).toBe("1.7");
  expect(ar.heroLetterSpacing).toMatch(/^-0?\.5px$/); // minified to "-.5px"
  expect(ar.fontFamily).toContain("Noto Sans Arabic");
  expect(["normal", "0px"]).toContain(ar.letterSpacing);
});
