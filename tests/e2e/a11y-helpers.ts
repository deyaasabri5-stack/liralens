import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

// Story 7.12 (D1): shared accessibility and reflow helpers for the Arabic and Russian pass
// (tests/e2e/a11y-ar-ru.spec.ts, reflow-ar-ru.spec.ts). Older specs keep their own copies.

/** The fixture build's origin (PUBLIC_LL_FIXTURE_LOCALES=ar,ru); keep in sync with FIXTURE_PORT in playwright.config.ts. */
export const FIXTURE_ORIGIN = "http://localhost:4323";
export const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

/** Zero WCAG 2.0/2.1 A and AA violations, listing each rule with its first nodes. */
export async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")})`),
  ).toEqual([]);
}

/**
 * The page shell: exactly one h1 (non-empty), one header, exactly one nav named `navName` (the "Main"
 * label in the Interface Language), one main and one footer.
 */
export async function expectShell(page: Page, navName: string) {
  await expect(page.locator("h1")).toHaveCount(1);
  expect((await page.locator("h1").innerText()).trim()).not.toBe("");
  await expect(page.locator("header")).toHaveCount(1);
  await expect(page.locator("nav")).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: navName, exact: true })).toHaveCount(1);
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.locator("footer")).toHaveCount(1);
}

/** The direction each language is written in. */
const DIR_OF: Record<string, "ltr" | "rtl"> = { ar: "rtl", tr: "ltr", en: "ltr", ru: "ltr" };

/**
 * `<html lang dir>` match `lang`, and every non-inline element whose own `lang` differs from the page
 * language (a language-of-parts block) is laid out in that language's direction (e.g. `ltr` for an
 * English fallback block on an Arabic page).
 */
export async function expectLangDir(page: Page, lang: string) {
  const dir = DIR_OF[lang]!;
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
  await expect(page.locator("html")).toHaveAttribute("dir", dir);
  const wrong = await page.evaluate(
    ({ lang, dirOf }) =>
      [...document.querySelectorAll<HTMLElement>("body [lang]")]
        .filter((el) => !(el instanceof SVGElement) && el.lang !== "" && el.lang !== lang)
        .filter((el) => getComputedStyle(el).display !== "inline" && getComputedStyle(el).display !== "none")
        .filter((el) => {
          const want = dirOf[el.lang.split("-")[0]!];
          return want !== undefined && getComputedStyle(el).direction !== want;
        })
        .map((el) => `${el.tagName.toLowerCase()}.${el.className} lang=${el.lang} direction=${getComputedStyle(el).direction}`),
    { lang, dirOf: DIR_OF },
  );
  expect(wrong).toEqual([]);
}

/** No horizontal page scroll (`scrollWidth <= clientWidth + 1`); on failure lists the elements wider than the viewport. */
export async function noSidewaysScroll(page: Page) {
  const r = await page.evaluate(() => {
    const doc = document.documentElement;
    const vw = doc.clientWidth;
    const offenders =
      doc.scrollWidth <= vw + 1
        ? []
        : [...document.querySelectorAll<HTMLElement>("body *")]
            .filter((el) => {
              const b = el.getBoundingClientRect();
              return b.width > 0 && (b.right > vw + 1 || b.left < -1);
            })
            .slice(0, 15)
            .map((el) => {
              const b = el.getBoundingClientRect();
              return `${el.tagName.toLowerCase()}.${String(el.className)} [${Math.round(b.left)}, ${Math.round(b.right)}]`;
            });
    return { scrollWidth: doc.scrollWidth, clientWidth: vw, offenders };
  });
  expect(r.offenders, `scrollWidth ${r.scrollWidth} > clientWidth ${r.clientWidth}`).toEqual([]);
  expect(r.scrollWidth).toBeLessThanOrEqual(r.clientWidth + 1);
}

/**
 * No clipped text: no visible element that hides its overflow (`overflow` hidden or clip) has content
 * wider (or taller) than its box. Visually-hidden elements (clip-path inset(50%), or a 1px box) are ignored.
 */
export async function noClippedText(page: Page) {
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => !(el instanceof SVGElement))
      .filter((el) => {
        const s = getComputedStyle(el);
        const hides = (v: string) => v === "hidden" || v === "clip";
        if (!hides(s.overflowX) && !hides(s.overflowY)) return false;
        if (s.display === "none" || s.visibility === "hidden" || el.closest("[hidden]")) return false;
        if (s.clipPath.startsWith("inset(50%")) return false;
        const b = el.getBoundingClientRect();
        if (b.width <= 1 || b.height <= 1) return false;
        if (!(el.textContent ?? "").trim()) return false;
        const x = hides(s.overflowX) && el.scrollWidth > el.clientWidth + 1;
        const y = hides(s.overflowY) && el.scrollHeight > el.clientHeight + 1;
        return x || y;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className)} ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`),
  );
  expect(clipped).toEqual([]);
}

/** Every element of `locator` (at least one) is at least `min`×`min` CSS px. */
export async function minTarget(locator: Locator, min = 44, name = "control") {
  const count = await locator.count();
  expect(count, `${name}: at least one`).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const b = await locator.nth(i).boundingBox();
    expect(b, `${name} #${i} is rendered`).not.toBeNull();
    const label = `${name} #${i} (${Math.round(b!.width)}×${Math.round(b!.height)})`;
    expect(b!.width, label).toBeGreaterThanOrEqual(min - 0.5);
    expect(b!.height, label).toBeGreaterThanOrEqual(min - 0.5);
  }
}

/** Reflow modes (D2). */
export const REFLOW_MODES = ["320px", "400% zoom", "200% text", "text spacing"] as const;
export type ReflowMode = (typeof REFLOW_MODES)[number];

export const VIEWPORT_OF: Record<ReflowMode, { width: number; height: number }> = {
  "320px": { width: 320, height: 740 },
  "400% zoom": { width: 320, height: 256 },
  "200% text": { width: 320, height: 740 },
  "text spacing": { width: 320, height: 740 },
};

const TYPE_TOKENS = ["title-1", "title-2", "body", "label", "caption"] as const;

/**
 * Runs in the page before its own scripts: once the DOM is parsed, adds the 200%-text style (every
 * `--type-*-size` token doubled: the Latin/Cyrillic ramp on the root and the Arabic ramp on every
 * `lang="ar"` element, which tokens.css re-declares there) and/or the text-spacing style. Applied
 * before the charts draw, so they size their margins from the enlarged text, as for a reader whose
 * browser text size is 200%.
 */
function overrideText({ double, spacing, tokens }: { double: boolean; spacing: boolean; tokens: readonly string[] }) {
  const apply = () => {
    const css: string[] = [];
    if (double) {
      const read = (s: CSSStyleDeclaration, prop: string) => {
        const value = s.getPropertyValue(prop).trim();
        if (!value) throw new Error(`missing token ${prop}`);
        return value;
      };
      const root = getComputedStyle(document.documentElement);
      const latin = tokens.map((n) => `--type-latin-${n}-size: calc(2 * ${read(root, `--type-latin-${n}-size`)}) !important;`);
      const hero = `--type-rate-hero-size: calc(2 * ${read(root, "--type-rate-hero-size")}) !important;`;
      // The Arabic ramp, read from a throwaway Arabic element.
      const probe = document.createElement("div");
      probe.lang = "ar";
      document.body.append(probe);
      const ar = getComputedStyle(probe);
      const arabic = tokens.map((n) => `--type-${n}-size: calc(2 * ${read(ar, `--type-${n}-size`)}) !important;`);
      probe.remove();
      css.push(`:root { ${latin.join(" ")} ${hero} }`, `:lang(ar) { ${arabic.join(" ")} }`);
    }
    if (spacing) {
      css.push(
        "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }",
        "p { margin-block-end: 2em !important; }",
      );
    }
    const style = document.createElement("style");
    style.dataset.a11yOverride = "";
    style.textContent = css.join("\n");
    document.head.append(style);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply, { once: true });
  else apply();
}

/**
 * Opens `url` in reflow `mode`: the viewport is set first; 200% text (shell.spec.ts method, Arabic ramp
 * too) and the WCAG 1.4.12 text spacing (line-height 1.5, letter-spacing 0.12em, word-spacing 0.16em,
 * paragraph spacing 2em) are applied as the DOM is parsed, before the page's scripts draw anything.
 */
export async function openInMode(page: Page, url: string, mode: ReflowMode) {
  await page.setViewportSize(VIEWPORT_OF[mode]);
  const double = mode === "200% text";
  const spacing = mode === "text spacing";
  if (double || spacing) await page.addInitScript(overrideText, { double, spacing, tokens: TYPE_TOKENS });
  await page.goto(url);
  await page.waitForLoadState("load");
  if (double) {
    // Proof the override took: body text is twice its ramp size.
    const { lang, size } = await page.evaluate(() => ({ lang: document.documentElement.lang, size: parseFloat(getComputedStyle(document.body).fontSize) }));
    expect(size).toBe(lang === "ar" ? 34 : 32);
  }
  // Lazy charts draw when they come into view: scroll through the page, then let them settle.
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
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** No sideways scroll and no clipped text. */
export async function expectReflow(page: Page) {
  await noSidewaysScroll(page);
  await noClippedText(page);
}

/**
 * The contrast of `el`'s text against its effective background: the first opaque background up the
 * tree, with any translucent backgrounds above it composited on top. Returns the ratio and both colors.
 */
export async function textContrast(locator: Locator) {
  return locator.evaluate((el) => {
    const parse = (c: string): [number, number, number, number] => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) throw new Error(`unparsed color ${c}`);
      const parts = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
      return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1];
    };
    const over = (top: [number, number, number, number], bottom: [number, number, number]): [number, number, number] => [
      top[0] * top[3] + bottom[0] * (1 - top[3]),
      top[1] * top[3] + bottom[1] * (1 - top[3]),
      top[2] * top[3] + bottom[2] * (1 - top[3]),
    ];
    const layers: [number, number, number, number][] = [];
    for (let n: Element | null = el; n; n = n.parentElement) {
      const bg = parse(getComputedStyle(n).backgroundColor);
      if (bg[3] > 0) layers.push(bg);
      if (bg[3] >= 1) break;
    }
    let bg: [number, number, number] = [255, 255, 255];
    for (const layer of layers.reverse()) bg = over(layer, bg);
    const fg = over(parse(getComputedStyle(el).color), bg);
    const lum = ([r, g, b]: [number, number, number]) => {
      const ch = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
    };
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x) as [number, number];
    const hex = (c: [number, number, number]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
    return { ratio: (a + 0.05) / (b + 0.05), fg: hex(fg), bg: hex(bg), size: getComputedStyle(el).fontSize };
  });
}

/** The value of a color token on the root, as #rrggbb (lowercase, opaque tokens only). */
export async function tokenHex(page: Page, name: string) {
  return page.evaluate((name) => {
    const probe = document.createElement("div");
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    const m = c.match(/rgba?\(([^)]+)\)/)!;
    return `#${m[1]!.split(/[ ,]+/).slice(0, 3).map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("")}`;
  }, name);
}

/** Arabic letters (U+0600–U+06FF) and Cyrillic letters. */
export const ARABIC = /[؀-ۿ]/;
export const CYRILLIC = /[Ѐ-ӿ]/;
export const SCRIPT_OF: Record<"ar" | "ru", RegExp> = { ar: ARABIC, ru: CYRILLIC };

/** One page per Content Page template, as a path below `/{lang}/` (Story 7.2, tests/e2e/locales-ar-ru.spec.ts). */
export const TEMPLATES = [
  "",
  "currencies/",
  "currency/usd/",
  "currency/basket/",
  "events/",
  "events/2023-06-fixture-rate-decision/",
  "learn/",
  "learn/fixture-both-languages/",
  "outlook/usd/",
  "ahead/",
  "about/",
  "privacy/",
  "terms/",
  "sources/",
] as const;

/**
 * Story 7.12: TEMPLATES plus the stale Currency page (AED is built stale), a native Event page next to
 * the fallback one, a fallback Learn Article and the not-found page.
 */
export const A11Y_TEMPLATES = [
  ...TEMPLATES,
  "currency/aed/",
  "events/2025-03-fixture-rate-decision/",
  "learn/what-moves-a-currency/",
  "404.html",
] as const;
