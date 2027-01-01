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
    // A constructed sheet: the pages' CSP blocks inline <style> tags.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css.join("\n"));
    document.adoptedStyleSheets.push(sheet);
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
  // The Turkish lira page (follow-up of 2026-12-08).
  "lira/",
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

// ---------------------------------------------------------------------------------------------
// Story 8.7: the TR/EN sweep on both builds (tests/e2e/a11y-sweep.spec.ts, a11y-states.spec.ts,
// reflow-tr-en.spec.ts).
// ---------------------------------------------------------------------------------------------

/** The real build's origin (`npm run build`, TR/EN, flags off); keep in sync with PORT in playwright.config.ts. */
export const REAL_ORIGIN = "http://localhost:4322";
export const real = (path: string) => `${REAL_ORIGIN}${path}`;

/**
 * Story 8.7 (D1): every page template the real build has, as a path below `/{lang}/`. Learn is its
 * empty state there (no published Article yet). Since the fact-check of 2026-12-08 the real build also
 * has the Events list with 27 Events, an Event Summary page, What's Ahead and Sources & Method.
 */
export const REAL_TEMPLATES = [
  "",
  "currencies/",
  "currency/usd/",
  "currency/basket/",
  "currency/aed/",
  "lira/",
  "events/",
  "events/2021-12-fx-protected-deposits/",
  "ahead/",
  "sources/",
  "learn/",
  "404.html",
] as const;

/** The two builds of the sweep, each with its URL maker and its templates. */
export const BUILDS = [
  { name: "real", url: real, templates: REAL_TEMPLATES as readonly string[] },
  { name: "fixture", url: fx, templates: A11Y_TEMPLATES as readonly string[] },
] as const;

/** The base languages the sweep covers. */
export const TR_EN = ["tr", "en"] as const;

/**
 * The skip link is the first Tab stop: it reads `text` (the Interface Language's "Skip to content")
 * and targets the page's one `main`.
 */
export async function expectSkipLinkFirst(page: Page, text: string) {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  await page.keyboard.press("Tab");
  const first = await page.evaluate(() => {
    const el = document.activeElement as HTMLAnchorElement | null;
    if (!el || el === document.body) return null;
    const href = el.getAttribute("href") ?? "";
    const target = href.startsWith("#") ? document.getElementById(href.slice(1)) : null;
    return { cls: String(el.className), text: el.textContent?.trim() ?? "", href, targetIsMain: target?.tagName === "MAIN" };
  });
  expect(first, "something takes the first Tab").not.toBeNull();
  expect(first!.cls).toContain("skip-link");
  expect(first!.text).toBe(text);
  expect(first!.targetIsMain, `skip link ${first!.href} targets main`).toBe(true);
}

/**
 * Headings in `main` (those in the accessibility tree: not hidden, not display:none): the first is the
 * h1, and no level is skipped going down (h2 → h4 fails; going back up is fine).
 */
export async function expectHeadingOrder(page: Page) {
  const levels = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main :is(h1, h2, h3, h4, h5, h6)")]
      .filter((el) => !el.closest("[hidden], [aria-hidden='true'], [inert]") && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden")
      .map((el) => ({ level: Number(el.tagName[1]), text: (el.textContent ?? "").trim().slice(0, 40) })),
  );
  expect(levels.length, "headings in main").toBeGreaterThan(0);
  expect(levels[0]!.level, `first heading in main: "${levels[0]!.text}"`).toBe(1);
  const skips: string[] = [];
  for (let i = 1; i < levels.length; i++) {
    if (levels[i]!.level > levels[i - 1]!.level + 1) skips.push(`h${levels[i - 1]!.level} "${levels[i - 1]!.text}" → h${levels[i]!.level} "${levels[i]!.text}"`);
  }
  expect(skips, "skipped heading levels").toEqual([]);
}

/**
 * Every page template carries the Disclaimer (at least one `[data-disclaimer]`); on a non-Turkish page
 * its Turkish block (always its first text block; the translation follows it) carries `lang="tr"`.
 */
export async function expectTurkishDisclaimerLang(page: Page, lang: string) {
  const disclaimers = page.locator("[data-disclaimer]");
  const n = await disclaimers.count();
  expect(n, "Disclaimer on the page").toBeGreaterThanOrEqual(1);
  if (lang === "tr") return;
  for (let i = 0; i < n; i++) await expect(disclaimers.nth(i).locator(".disclaimer__text").first()).toHaveAttribute("lang", "tr");
}

/** The controls the target-size sweep measures (D4). */
const TARGET_SELECTOR =
  'a, button, summary, input, select, textarea, label, [role=tab], [role=radio], [role=option], [role=button], [tabindex="0"]';

/**
 * Story 8.7 (D4, UX-DR79): the only controls allowed below 44×44, each with its reason. Each entry is a
 * CSS selector matched with `closest()`; with `inlineOnly`, the control itself must also be laid out
 * `display: inline` (a block or button-like link inside a paragraph is not exempt).
 */
export const TARGET_EXEMPTIONS: readonly { readonly selector: string; readonly reason: string; readonly inlineOnly?: boolean }[] = [
  { selector: ".skip-link:not(:focus)", reason: "the skip link is shown (and sized 44px) only while focused" },
  {
    selector: "p a, dd a, figcaption a, td a, th a, .disclaimer__text a",
    reason: "inline link in running text (UX-DR79; WCAG 2.5.8 inline exception)",
    inlineOnly: true,
  },
];

/**
 * Story 8.7 (D4): every visible control (see TARGET_SELECTOR) is at least `min`×`min`, unless it matches
 * a TARGET_EXEMPTIONS entry. A visually hidden input (tiny, or transparent over its chip) is measured by
 * its label (wrapping, or `label[for]`); one with no visible label fails. Lists offenders.
 */
export async function expectTargets(page: Page, min = 44) {
  const small = await page.evaluate(
    ({ selector, exemptions, min }) => {
      const out: string[] = [];
      const seen = new Set<Element>();
      const name = (el: Element) =>
        `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className).trim().split(/\s+/).slice(0, 2).join(".")} "${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30)}"`;
      const shown = (el: Element) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !el.closest("[inert], [aria-hidden='true']");
      const hiddenInput = (el: Element): el is HTMLInputElement => {
        if (!(el instanceof HTMLInputElement) || el.type === "hidden") return false;
        const b = el.getBoundingClientRect();
        return b.width <= 2 || b.height <= 2 || parseFloat(getComputedStyle(el).opacity) === 0;
      };
      const labelOf = (input: HTMLInputElement) =>
        input.closest("label") ?? (input.id ? document.querySelector<HTMLElement>(`label[for="${CSS.escape(input.id)}"]`) : null);
      for (const raw of document.querySelectorAll<HTMLElement>(selector)) {
        if (raw instanceof HTMLInputElement && raw.type === "hidden") continue;
        let el: HTMLElement = raw;
        if (hiddenInput(raw)) {
          // Rendered (not display:none / visibility:hidden / inert) but not seen: its label is the target.
          if (!raw.checkVisibility({ checkVisibilityCSS: true }) || raw.closest("[inert], [aria-hidden='true']")) continue;
          const label = labelOf(raw);
          if (!label || !shown(label)) {
            out.push(`${name(raw)}: visually hidden input with no visible label`);
            continue;
          }
          el = label;
        } else if (raw instanceof HTMLLabelElement) {
          // A label that holds or names a visible field is not a target of its own: the field is.
          const field = raw.control;
          if (field && !hiddenInput(field)) continue;
          if (field) el = raw;
        }
        if (seen.has(el)) continue;
        seen.add(el);
        if (!shown(el)) continue;
        const b = el.getBoundingClientRect();
        if (b.width === 0 && b.height === 0) continue;
        if (b.width >= min - 0.5 && b.height >= min - 0.5) continue;
        const exempt = exemptions.some(
          (x) =>
            (el.closest(x.selector) !== null || raw.closest(x.selector) !== null) &&
            (!x.inlineOnly || getComputedStyle(raw).display === "inline"),
        );
        if (exempt) continue;
        out.push(`${name(el)} ${Math.round(b.width * 10) / 10}×${Math.round(b.height * 10) / 10}`);
      }
      return out;
    },
    { selector: TARGET_SELECTOR, exemptions: TARGET_EXEMPTIONS as { selector: string; reason: string; inlineOnly?: boolean }[], min },
  );
  expect(small, `controls below ${min}×${min}`).toEqual([]);
}

/**
 * In-page helpers (as a string, evaluated in the page): `parse` (throws on a color it cannot read),
 * `over`, `lum`, `ratio`, `hex` and `backdrop(el)`, the opaque color behind `el` (its ancestors'
 * backgrounds composited, white at the bottom).
 */
const COLOR_FNS = `
  const parse = (c) => {
    const m = String(c).match(/^rgba?\\(([^)]+)\\)$/);
    if (!m) throw new Error("a11y-helpers: unparsed color " + JSON.stringify(c));
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    if (p.length < 3 || p.some((v) => !Number.isFinite(v))) throw new Error("a11y-helpers: unparsed color " + JSON.stringify(c));
    return [p[0], p[1], p[2], p[3] ?? 1];
  };
  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3]));
  const lum = (c) => {
    const ch = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const backdrop = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const bg = parse(getComputedStyle(n).backgroundColor);
      if (bg[3] > 0) layers.push(bg);
      if (bg[3] >= 1) break;
    }
    let bg = [255, 255, 255];
    for (const layer of layers.reverse()) bg = over(layer, bg);
    return bg;
  };
  const hex = (c) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
`;

type ColorLib = {
  parse: (c: string) => number[];
  over: (t: number[], b: number[]) => number[];
  ratio: (a: number[], b: number[]) => number;
  backdrop: (el: Element) => number[];
  hex: (c: number[]) => string;
};

/** What has focus now and its ring: outline (≥2px, ≥3:1 against the color behind it) or a box-shadow ring. */
export async function focusRingInfo(page: Page) {
  return page.evaluate((fns) => {
    const lib = new Function(`${fns}; return { parse, over, ratio, backdrop, hex };`)() as ColorLib;
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const box = el.getBoundingClientRect();
    // A visually hidden control (a chip's radio: tiny, or transparent over its pill) shows its ring on
    // the chip around it.
    const hidden = box.width <= 2 || box.height <= 2 || parseFloat(getComputedStyle(el).opacity) === 0;
    const ringEl = hidden ? (el.closest("label") ?? el.parentElement ?? el) : el;
    const s = getComputedStyle(ringEl);
    const id = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className).trim().split(/\s+/).slice(0, 2).join(".")} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().replace(/\s+/g, " ").slice(0, 30)}"`;
    // The ring sits outside the box (outline-offset ≥ 0): the color behind it is the parent's backdrop.
    const offset = parseFloat(s.outlineOffset) || 0;
    const behind = lib.backdrop(offset >= 0 ? (ringEl.parentElement ?? ringEl) : ringEl);
    let kind = "outline";
    let ringWidth = s.outlineStyle === "none" ? 0 : parseFloat(s.outlineWidth);
    let color: number[] | null = ringWidth > 0 ? lib.parse(s.outlineColor) : null;
    if (ringWidth < 2 && s.boxShadow !== "none") {
      // A box-shadow ring: "rgb(..) 0px 0px 0px 2px" (spread ≥ 2, no blur).
      const m = s.boxShadow.match(/(rgba?\([^)]+\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px/);
      if (m && parseFloat(m[4]!) === 0) {
        kind = "box-shadow";
        ringWidth = parseFloat(m[5]!);
        color = lib.parse(m[1]!);
      }
    }
    const opaque = color ? lib.over(color, behind) : behind;
    // Mark the element so a wrap back to it is detected by identity, not by a (non-unique) name.
    const first = el.hasAttribute("data-a11y-ring-seen");
    el.setAttribute("data-a11y-ring-seen", "");
    return {
      id,
      seenBefore: first,
      visible: box.width > 0 && box.height > 0,
      kind,
      width: ringWidth,
      contrast: lib.ratio(opaque, behind),
      color: lib.hex(opaque),
      behind: lib.hex(behind),
    };
  }, COLOR_FNS);
}

/**
 * Story 8.7 (D5): Tab through the page from the top until focus comes back to a control already
 * visited (or leaves the page); every focused control shows a ≥2px ring at ≥3:1 against the color
 * behind it. Fails when `cap` stops pass without wrapping. Returns the number of stops visited.
 */
export async function expectFocusRings(page: Page, cap = 250) {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    for (const el of document.querySelectorAll("[data-a11y-ring-seen]")) el.removeAttribute("data-a11y-ring-seen");
    window.scrollTo(0, 0);
  });
  const bad: string[] = [];
  let stops = 0;
  let wrapped = false;
  for (let i = 0; i < cap; i++) {
    await page.keyboard.press("Tab");
    const info = await focusRingInfo(page);
    if (info === null || info.seenBefore) {
      wrapped = true;
      break;
    }
    stops++;
    if (!info.visible) continue;
    if (info.width < 2 || info.contrast < 3) {
      bad.push(`${info.id}: ${info.kind} ${info.width}px ${info.color} on ${info.behind} = ${info.contrast.toFixed(2)}:1`);
    }
  }
  expect(wrapped, `Tab order did not wrap within ${cap} stops`).toBe(true);
  expect(stops, "focusable controls").toBeGreaterThan(3);
  expect(bad, "focus rings below 2px or 3:1").toEqual([]);
  return stops;
}

/**
 * Story 8.7 (D7): every visible control's boundary is at least 3:1 against the color behind it (never
 * the decorative `border` token alone). A fill counts as the boundary only when it is itself ≥3:1
 * against what is behind; otherwise the border must be. A control with neither fill nor border (a
 * link-styled text button) is exempt, its text being the affordance; a text field never is. A visually
 * hidden radio/checkbox is judged by its chip (label, wrapping or `label[for]`); one with no visible
 * label fails. Lists offenders.
 */
export async function expectControlBoundaries(page: Page) {
  const bad = await page.evaluate((fns) => {
    const lib = new Function(`${fns}; return { parse, over, ratio, backdrop, hex };`)() as ColorLib;
    const out: string[] = [];
    const controls = new Set<HTMLElement>();
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className).trim().split(/\s+/).slice(0, 2).join(".")} "${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24)}"`;
    for (const el of document.querySelectorAll<HTMLElement>("input, select, textarea, button, summary, [role=tab], [role=radio], [role=combobox]")) {
      if (el instanceof HTMLInputElement && el.type === "hidden") continue;
      if (!el.checkVisibility({ checkVisibilityCSS: true }) || el.closest("[inert], [aria-hidden='true']")) continue;
      const b = el.getBoundingClientRect();
      if (el instanceof HTMLInputElement && (b.width <= 2 || b.height <= 2 || parseFloat(getComputedStyle(el).opacity) === 0)) {
        // Drawn as the chip (label) around it.
        const label = el.closest("label") ?? (el.id ? document.querySelector<HTMLElement>(`label[for="${CSS.escape(el.id)}"]`) : null);
        if (!label || !label.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) out.push(`${name(el)}: visually hidden input with no visible label`);
        else controls.add(label);
        continue;
      }
      if (el instanceof HTMLInputElement && ["radio", "checkbox"].includes(el.type)) continue; // native, drawn by the browser
      controls.add(el);
    }
    for (const el of controls) {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const s = getComputedStyle(el);
      const behind = lib.backdrop(el.parentElement ?? el);
      const own = lib.parse(s.backgroundColor);
      const fillRatio = own[3] > 0 ? lib.ratio(lib.over(own, behind), behind) : 1;
      if (fillRatio >= 3) continue; // the fill is the boundary
      const textField = el.matches("input, select, textarea, [role=combobox]");
      const sides = ["top", "right", "bottom", "left"] as const;
      const widths = sides.map((side) => (s.getPropertyValue(`border-${side}-style`) === "none" ? 0 : parseFloat(s.getPropertyValue(`border-${side}-width`))));
      const hasBorder = widths.some((w) => w > 0);
      const visibleFill = fillRatio > 1.05;
      if (!hasBorder && !textField && !visibleFill) continue; // a text-only control (link-styled)
      if (!hasBorder) {
        out.push(`${name(el)}: no border, and its fill is only ${fillRatio.toFixed(2)}:1`);
        continue;
      }
      for (let i = 0; i < 4; i++) {
        if (widths[i] === 0) continue;
        const c = lib.over(lib.parse(s.getPropertyValue(`border-${sides[i]}-color`)), behind);
        const r = lib.ratio(c, behind);
        if (r < 3) {
          out.push(`${name(el)}: border-${sides[i]} ${lib.hex(c)} on ${lib.hex(behind)} = ${r.toFixed(2)}:1`);
          break;
        }
      }
    }
    return out;
  }, COLOR_FNS);
  expect(bad, "controls whose boundary is below 3:1").toEqual([]);
}

/**
 * Story 8.7 (D7): each Outlook band's edge lines (`.outlook-chart__edge`) are stroked at least 3:1
 * (stroke-opacity and opacity composited) against the color behind the chart, against each band fill
 * over it, and against all band fills stacked (the fans overlap). A stroke of `none` fails. Returns how
 * many edges were checked.
 */
export async function expectOutlookBandEdges(page: Page) {
  const r = await page.evaluate((fns) => {
    const lib = new Function(`${fns}; return { parse, over, ratio, backdrop, hex };`)() as ColorLib;
    const edges = [...document.querySelectorAll<SVGElement>(".outlook-chart__edge path, path.outlook-chart__edge, .outlook-chart__edge line")];
    const bad: string[] = [];
    /** `el`'s own opacity times every ancestor's up to (and including) its svg. */
    const opacityOf = (el: Element) => {
      let o = 1;
      const svg = el.closest("svg");
      for (let n: Element | null = el; n && n !== svg?.parentElement; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
      return o;
    };
    for (const e of edges) {
      const s = getComputedStyle(e);
      const what = String(e.parentElement?.getAttribute("class") ?? e.getAttribute("class"));
      if (s.stroke === "none" || parseFloat(s.strokeWidth) === 0) {
        bad.push(`${what}: no stroke`);
        continue;
      }
      const svg = e.closest("svg")!;
      const behind = lib.backdrop(svg);
      const c = lib.parse(s.stroke);
      const stroke = [c[0]!, c[1]!, c[2]!, c[3]! * parseFloat(s.strokeOpacity) * opacityOf(e)];
      // The band fills of this chart, each as an rgba layer.
      const fills = [...svg.querySelectorAll<SVGElement>(".outlook-chart__band path, path.outlook-chart__band")].map((b) => {
        const bs = getComputedStyle(b);
        if (bs.fill === "none") return null;
        const f = lib.parse(bs.fill);
        return [f[0]!, f[1]!, f[2]!, f[3]! * parseFloat(bs.fillOpacity) * opacityOf(b)];
      }).filter((f): f is number[] => f !== null);
      const grounds: [string, number[]][] = [["background", behind]];
      fills.forEach((f, i) => grounds.push([`band fill #${i}`, lib.over(f, behind)]));
      if (fills.length > 1) grounds.push(["all band fills", fills.reduce((g, f) => lib.over(f, g), behind)]);
      for (const [label, ground] of grounds) {
        const drawn = lib.over(stroke, ground);
        const ratio = lib.ratio(drawn, ground);
        if (ratio < 3) bad.push(`${what}: ${lib.hex(drawn)} on ${label} ${lib.hex(ground)} = ${ratio.toFixed(2)}:1`);
      }
    }
    return { count: edges.length, bad };
  }, COLOR_FNS);
  expect(r.count, "Outlook band edges drawn").toBeGreaterThan(0);
  expect(r.bad, "band edges below 3:1").toEqual([]);
  return r.count;
}
