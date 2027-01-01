import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { contactPlaceholderFields, siteContact } from "../../src/lib/contact";
import {
  budgetErrors,
  gzipSize,
  initialJs,
  inlineJsonBodies,
  INLINE_DATA_BUDGET_BYTES,
  JS_BUDGET_BYTES,
  moduleScriptSrcs,
  staticImports,
  brokenLinkErrors,
  canonicalOf,
  checkDist,
  dataSourceValues,
  defaultDataDir,
  disclaimerErrors,
  needsUnofficialLine,
  arabicFontFileErrors,
  arabicFontLinkErrors,
  htmlLang,
  unofficialLineErrors,
  UNOFFICIAL_LINE_LANGS as DIST_UNOFFICIAL_LINE_LANGS,
  distFileFor,
  FOOTER_ORDER as DIST_FOOTER_ORDER,
  footerErrors,
  AD_FORBIDDEN_ANCESTORS,
  monetizationErrors,
  consentGateErrors,
  launchWarnings,
  h1Errors,
  internalLinks,
  isMisplacedNotFound,
  isNoindex,
  isNotFoundFile,
  pagePathFor,
  robotsErrors,
  seoHeadErrors,
  seoHeadOf,
  sitemapErrors,
  sitemapLocs,
  sourcesPageErrors,
  calculationsErrors,
  CALCULATION_ROWS,
  missingCurrencyPages,
  policySectionErrors,
  needsReportError,
  reportErrorErrors,
  SOURCES_SECTION_ORDER,
  titleErrors,
  titleOf,
  unknownSourceErrors,
} from "../../scripts/check-dist.mjs";
import { SOURCE_IDS } from "../../src/lib/sources";
import { ARABIC_FONT_DIST_FILES } from "../../src/lib/arabic-font";
import { siteConfig } from "../../site.config";
import { metaContentSecurityPolicy, renderHeaders } from "../../src/lib/headers";

/** The public origin (site.config.ts): the build and checkDist use it. */
const SITE = siteConfig.siteUrl;

const CLI = fileURLToPath(new URL("../../scripts/check-dist.mjs", import.meta.url));

const DISCLAIMER = `<section class="disclaimer" data-disclaimer aria-label="Disclaimer"><div lang="tr" dir="ltr"><p>Burada…</p></div></section>`;
/** The policy meta tags Base.astro writes first in every head. */
const POLICY = `<meta http-equiv="Content-Security-Policy" content="${metaContentSecurityPolicy(siteConfig)}"><meta name="referrer" content="no-referrer">`;
const page = (footer: string, extra = "") =>
  `<!doctype html><html lang="en"><head>${POLICY}<title>x</title><script type="module" src="/a.js"></script></head><body>` +
  `<header><nav><svg><path d="M0 0" /></svg></nav></header><main><p>Hi<br>there</p><img src="/x.png">${extra}</main>` +
  `<footer class="site-footer">${footer}</footer></body></html>`;

/** The "Report an error" paragraph naming `url` (Story 3.7), as ReportErrorLink.astro writes it. */
const REPORT = (url: string, to = siteContact().email) =>
  `<p class="report-error"><a class="report-error__link" href="mailto:${to}?subject=Error%20report&amp;body=Page%3A%20${encodeURIComponent(url)}" data-report-error>Report an error</a></p>`;

/** robots.txt as src/pages/robots.txt.ts writes it (Story 8.5: checkDist reads it). */
const ROBOTS = (origin: string = SITE) => `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap-index.xml\n`;

/**
 * The SEO head of an indexable page at `path` (Story 8.5), as SeoHead.astro writes it: description,
 * canonical, hreflang for its own path locale (if any) plus x-default, and the OG tags.
 */
const SEO_HEAD = (title: string, path: string, origin: string = SITE) => {
  const lang = /^\/([a-z]{2})\//.exec(path)?.[1];
  return (
    `<meta name="description" content="About ${title}"><link rel="canonical" href="${origin}${path}">` +
    (lang ? `<link rel="alternate" hreflang="${lang}" href="${origin}${path}">` : "") +
    `<link rel="alternate" hreflang="x-default" href="${origin}/">` +
    `<meta property="og:title" content="${title}"><meta property="og:description" content="About ${title}">` +
    `<meta property="og:url" content="${origin}${path}">`
  );
};

/** `html` with `<html lang>` set to the locale of `path` (`/tr/…` → "tr"); unchanged for other paths. */
const withPathLang = (html: string, path: string) => {
  const lang = /^\/([a-z]{2})\//.exec(path)?.[1];
  return lang ? html.replace('<html lang="en">', `<html lang="${lang}">`) : html;
};

/** The footer links block of an `en` page with no trust page built (Story 3.1). */
const FOOTER_NAV = `<div data-footer-links><p><a href="mailto:a@b.example" data-footer-email>a@b.example</a></p></div>`;

describe("footerErrors() (Story 3.1)", () => {
  const ABOUT_NAV =
    `<div data-footer-links><ul><li><a href="/en/about/" data-footer-link="about">About</a></li></ul>` +
    `<p><a href="mailto:a@b.example" data-footer-email>a@b.example</a> <a href="/en/about/#contact" data-footer-contact-link>Contact</a></p></div>`;
  const none = () => false;
  const aboutBuilt = (file: string) => file === "en/about/index.html";

  it("keeps the same order as src/lib/footer-links.ts", async () => {
    const { FOOTER_ORDER } = await import("../../src/lib/footer-links");
    expect(DIST_FOOTER_ORDER).toEqual([...FOOTER_ORDER]);
  });

  it("passes with only the mailto link when no trust page is built", () => {
    expect(footerErrors(page(`${FOOTER_NAV}${DISCLAIMER}`), none)).toEqual([]);
  });

  it("passes with the About link and the #contact link when About is built for the page's language", () => {
    expect(footerErrors(page(`${ABOUT_NAV}${DISCLAIMER}`), aboutBuilt)).toEqual([]);
  });

  it("fails on a missing block, a missing link, a dead link or a missing mailto", () => {
    expect(footerErrors(page(DISCLAIMER), none)).toEqual(["expected exactly one [data-footer-links] in the <footer>, found 0"]);
    expect(footerErrors(page(`${FOOTER_NAV}${DISCLAIMER}`), aboutBuilt)).toEqual([
      'footer links are [], expected [/en/about/] (FOOTER_ORDER, pages built for lang="en")',
      "the footer needs one link to /en/about/#contact [data-footer-contact-link], found []",
    ]);
    expect(footerErrors(page(`${ABOUT_NAV}${DISCLAIMER}`), none)).toEqual([
      'footer links are [/en/about/], expected [] (FOOTER_ORDER, pages built for lang="en")',
      "the footer links to the contact section, but no en/about/ page is built",
    ]);
    expect(footerErrors(page(`${FOOTER_NAV.replace("mailto:", "/x/")}${DISCLAIMER}`), none)).toEqual([
      "the footer needs exactly one mailto: contact e-mail link [data-footer-email]",
    ]);
  });

  it("expects Privacy right after About when both are built (Story 3.2)", () => {
    const built = (file: string) => ["en/about/index.html", "en/privacy/index.html"].includes(file);
    const privacy = `<li><a href="/en/privacy/" data-footer-link="privacy">Privacy</a></li>`;
    expect(footerErrors(page(`${ABOUT_NAV.replace("</ul>", `${privacy}</ul>`)}${DISCLAIMER}`), built)).toEqual([]);
    expect(footerErrors(page(`${ABOUT_NAV.replace("<ul>", `<ul>${privacy}`)}${DISCLAIMER}`), built)).toEqual([
      'footer links are [/en/privacy/, /en/about/], expected [/en/about/, /en/privacy/] (FOOTER_ORDER, pages built for lang="en")',
    ]);
    expect(footerErrors(page(`${ABOUT_NAV}${DISCLAIMER}`), built)).toHaveLength(1);
  });

  it("expects Terms right after Privacy when About, Privacy and Terms are built (Story 3.3)", () => {
    const built = (file: string) => ["en/about/index.html", "en/privacy/index.html", "en/terms/index.html"].includes(file);
    const privacy = `<li><a href="/en/privacy/" data-footer-link="privacy">Privacy</a></li>`;
    const terms = `<li><a href="/en/terms/" data-footer-link="terms">Terms of use</a></li>`;
    expect(footerErrors(page(`${ABOUT_NAV.replace("</ul>", `${privacy}${terms}</ul>`)}${DISCLAIMER}`), built)).toEqual([]);
    expect(footerErrors(page(`${ABOUT_NAV.replace("</ul>", `${terms}${privacy}</ul>`)}${DISCLAIMER}`), built)).toEqual([
      'footer links are [/en/about/, /en/terms/, /en/privacy/], expected [/en/about/, /en/privacy/, /en/terms/] (FOOTER_ORDER, pages built for lang="en")',
    ]);
  });

  it("fails when the links are out of FOOTER_ORDER", () => {
    const built = (file: string) => ["en/about/index.html", "en/sources/index.html"].includes(file);
    const nav = ABOUT_NAV.replace(
      "</ul>",
      `<li><a href="/en/sources/" data-footer-link="sources">Sources</a></li></ul>`,
    );
    expect(footerErrors(page(`${nav}${DISCLAIMER}`), built)).toEqual([
      'footer links are [/en/about/, /en/sources/], expected [/en/sources/, /en/about/] (FOOTER_ORDER, pages built for lang="en")',
    ]);
  });
});

describe("footerErrors(): the donation link (Story 8.3, D5)", () => {
  const URL_ = "https://donate.example/lira-lens";
  const about = `<li><a href="/en/about/" data-footer-link="about">About</a></li>`;
  const privacy = `<li><a href="/en/privacy/" data-footer-link="privacy">Privacy</a></li>`;
  const donate = (attrs = `href="${URL_}" target="_blank" rel="noopener noreferrer"`, hidden = `<span class="visually-hidden"> (opens in a new tab)</span>`) =>
    `<li><a class="footer-nav__link" data-footer-donation ${attrs}>Donate${hidden}</a></li>`;
  const nav = (items: string) =>
    `<div data-footer-links><ul>${items}</ul>` +
    `<p><a href="mailto:a@b.example" data-footer-email>a@b.example</a> <a href="/en/about/#contact" data-footer-contact-link>Contact</a></p></div>`;
  const built = (file: string) => ["en/about/index.html", "en/privacy/index.html"].includes(file);
  const on = { donations: true, donationUrl: URL_ };
  const off = { donations: false, donationUrl: "" };

  it("allows exactly one extra item, the donation link right after About, only with donations on", () => {
    expect(footerErrors(page(`${nav(`${about}${donate()}${privacy}`)}${DISCLAIMER}`), built, on)).toEqual([]);
    expect(footerErrors(page(`${nav(`${about}${privacy}`)}${DISCLAIMER}`), built, off)).toEqual([]);
  });

  it("fails on a donation item while donations are off, or a missing one while they are on", () => {
    expect(footerErrors(page(`${nav(`${about}${donate()}${privacy}`)}${DISCLAIMER}`), built, off)).toEqual([
      "the footer list has 3 item(s), expected 2 (the footer links; no extra item while donations are off)",
    ]);
    expect(footerErrors(page(`${nav(`${about}${privacy}`)}${DISCLAIMER}`), built, on)).toEqual([
      "the footer list has 2 item(s), expected 3 (the footer links and the donation link)",
      "donations are on: expected exactly one donation link [data-footer-donation] in the footer, found 0",
    ]);
    expect(footerErrors(page(`${nav(`${about}${donate()}${donate()}${privacy}`)}${DISCLAIMER}`), built, on)[0]).toContain("expected 3");
  });

  it("fails on a donation link out of place or with the wrong address, target, rel or hidden text", () => {
    expect(footerErrors(page(`${nav(`${about}${privacy}${donate()}`)}${DISCLAIMER}`), built, on)).toEqual([
      "the donation link must come right after About in the footer list",
    ]);
    expect(footerErrors(page(`${nav(`${donate()}${about}${privacy}`)}${DISCLAIMER}`), built, on)).toEqual([
      "the donation link must come right after About in the footer list",
    ]);
    expect(footerErrors(page(`${nav(`${about}${donate(`href="https://x.example/" target="_blank" rel="noopener noreferrer"`)}${privacy}`)}${DISCLAIMER}`), built, on)).toEqual([
      `the donation link goes to "https://x.example/", expected site.config.ts donationUrl "${URL_}"`,
    ]);
    expect(footerErrors(page(`${nav(`${about}${donate(`href="${URL_}" rel="noopener"`, "")}${privacy}`)}${DISCLAIMER}`), built, on)).toEqual([
      'the donation link must open in a new tab (target="_blank")',
      'the donation link needs rel="noopener noreferrer"',
      'the donation link needs its hidden "opens in a new tab" text (.visually-hidden)',
    ]);
  });
});

describe("monetizationErrors() (Story 8.3, D6)", () => {
  const slot = (name = "home-after-teasers", extra = "") =>
    `<aside class="ad-slot" data-ad-slot="${name}" aria-label="Advertisement"><p class="ad-slot__caption">Ad</p><div class="ad-slot__body" data-ad-slot-body>${extra}</div></aside>`;
  const DONATE = `<div data-footer-links><ul><li><a data-footer-donation href="https://donate.example/lira-lens">Donate</a></li></ul></div>`;
  const adsOn = { ads: true, donations: false };
  const allOff = { ads: false, donations: false };

  it("passes the real (off) build with no slot, banner or donation link", () => {
    expect(monetizationErrors(page(DISCLAIMER), "/en/", allOff)).toEqual([]);
  });

  it("ads off: fails on any slot (named or not) and any consent banner, naming the page and slot", () => {
    expect(monetizationErrors(page(DISCLAIMER, slot()), "/en/", allOff)).toEqual([
      '/en/: Ad slot "home-after-teasers" is built while ads are off (site.config.ts ads: false)',
    ]);
    expect(monetizationErrors(page(DISCLAIMER, slot("sidebar")), "/en/", allOff)).toHaveLength(1);
    expect(monetizationErrors(page(DISCLAIMER, `<div data-consent-banner></div>`), "/en/", allOff)).toEqual([
      "/en/: 1 consent banner(s) [data-consent-banner] built while ads are off",
    ]);
  });

  it("donations off: fails on a donation link", () => {
    expect(monetizationErrors(page(`${DONATE}${DISCLAIMER}`), "/en/", allOff)).toEqual([
      "/en/: 1 donation link(s) [data-footer-donation] built while donations are off (site.config.ts donations: false)",
    ]);
    expect(monetizationErrors(page(`${DONATE}${DISCLAIMER}`), "/en/", { ads: false, donations: true })).toEqual([]);
  });

  it("ads on: passes a named slot in <main> between content blocks", () => {
    expect(monetizationErrors(page(DISCLAIMER, `<div data-home-teasers></div>${slot()}<ul data-home-links></ul>`), "/en/", adsOn)).toEqual([]);
    expect(monetizationErrors(page(DISCLAIMER, `<article><div data-learn-body></div>${slot("learn-after-body")}<section></section></article>`), "/en/learn/x/", adsOn)).toEqual([]);
  });

  it("ads on: fails on an unknown name, a non-aside, a missing label or caption, or a slot outside <main>", () => {
    expect(monetizationErrors(page(DISCLAIMER, slot("sidebar")), "/en/", adsOn)).toEqual([
      '/en/: Ad slot "sidebar" is not a named position (home-after-teasers, learn-after-body; src/lib/ad-slots.ts)',
    ]);
    const div = slot().replace("<aside", "<div").replace("</aside>", "</div>");
    expect(monetizationErrors(page(DISCLAIMER, div), "/en/", adsOn)).toEqual(['/en/: Ad slot "home-after-teasers" is a <div>, expected an <aside>']);
    const bare = `<aside data-ad-slot="home-after-teasers"><div data-ad-slot-body></div></aside>`;
    expect(monetizationErrors(page(DISCLAIMER, bare), "/en/", adsOn)).toEqual([
      '/en/: Ad slot "home-after-teasers" has no aria-label (its localized name)',
      '/en/: Ad slot "home-after-teasers" needs one visible caption (.ad-slot__caption)',
    ]);
    expect(monetizationErrors(page(`${slot()}${DISCLAIMER}`), "/en/", adsOn)).toEqual([
      '/en/: Ad slot "home-after-teasers" is not inside <main>',
      '/en/: Ad slot "home-after-teasers" is directly before the Disclaimer',
    ]);
  });

  it("ads on: fails on a slot inside each data component or the Disclaimer", () => {
    for (const selector of AD_FORBIDDEN_ANCESTORS) {
      const open = selector.startsWith(".") ? `<div class="x ${selector.slice(1)}">` : `<div ${selector.slice(1, -1)}>`;
      const errors = monetizationErrors(page(DISCLAIMER, `${open}<div>${slot()}</div></div>`), "/en/currency/usd/", adsOn);
      expect(errors, selector).toEqual([`/en/currency/usd/: Ad slot "home-after-teasers" sits inside ${selector}`]);
    }
    expect(AD_FORBIDDEN_ANCESTORS).toEqual(
      expect.arrayContaining(["[data-converter]", "[data-rate-chart]", "[data-series-chart]", "[data-outlook-chart]", "[data-outlook-explanation]", "[data-survey-marker]", "[data-event-summary]", "[data-event-sheet]", ".event-panel", "[data-events-in-range]", "[data-stale-banner]", "[data-disclaimer]"]),
    );
  });

  it("ads on: fails on two slots with the same name on one page", () => {
    expect(monetizationErrors(page(DISCLAIMER, `${slot()}<p>x</p>${slot()}`), "/en/", adsOn)).toEqual([
      '/en/: Ad slot "home-after-teasers" appears 2 times; each named position is used at most once per page',
    ]);
  });

  it("ads on: fails on a slot directly before the Disclaimer, and on autoplay inside a slot", () => {
    const before = page(`<div data-footer-links></div>${slot()}${DISCLAIMER}`);
    expect(monetizationErrors(before, "/tr/", adsOn)).toContain('/tr/: Ad slot "home-after-teasers" is directly before the Disclaimer');
    expect(monetizationErrors(page(DISCLAIMER, slot("home-after-teasers", `<video autoplay></video>`)), "/tr/", adsOn)).toEqual([
      '/tr/: Ad slot "home-after-teasers" contains an autoplay element',
    ]);
  });
});

describe("consentGateErrors() (Story 8.4, D7)", () => {
  const SITE = "https://site.test";
  const UMAMI = "https://umami.test";
  const opts = (ads: boolean, analytics = "umami") => ({ ads, analytics, origin: SITE, umamiOrigin: UMAMI });
  const BANNER = `<section data-consent-banner hidden><button data-consent-reject>Reject</button><button data-consent-accept>Accept</button></section>`;
  const html = (body: string, head = "") => `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`;
  const own = `<script type="module" src="/_astro/a.js"></script><script src="${SITE}/_astro/b.js"></script>`;
  const umami = `<script defer src="${UMAMI}/script.js"></script>`;
  const loadsFrom = (o: string, allowed: string) =>
    `/en/: a <script src> loads from ${o}; only ${allowed} may serve scripts in the HTML (ad and consent scripts load only after consent, src/lib/consent/gate.ts)`;

  it("Real build (ads off): passes the site's own scripts, and Umami's while analytics is umami", () => {
    expect(consentGateErrors(html("<p>x</p>", own + umami), "/en/", opts(false))).toEqual([]);
  });

  it("allows Umami's script only while analytics is umami", () => {
    expect(consentGateErrors(html("", own + umami), "/en/", opts(false, "none"))).toEqual([loadsFrom(UMAMI, SITE)]);
    expect(consentGateErrors(html(BANNER, umami), "/en/", opts(true, "none"))).toEqual([loadsFrom(UMAMI, SITE)]);
  });

  it("Real build (ads off): fails a script from any other origin", () => {
    expect(consentGateErrors(html("", `<script async src="https://ads.example/ad.js"></script>`), "/en/", opts(false))).toEqual([
      loadsFrom("https://ads.example", `${SITE} and ${UMAMI}`),
    ]);
    expect(consentGateErrors(html("", `<script src="//cdn.test/x.js"></script>`), "/en/", opts(false))).toHaveLength(1);
    // Inline scripts and commented-out tags are not loads.
    expect(consentGateErrors(html("", `<script>1</script><!-- <script src="https://x.test/a.js"></script> -->`), "/en/", opts(false))).toEqual([]);
  });

  it("Ads on: passes one hidden banner with both buttons and only site/Umami scripts", () => {
    expect(consentGateErrors(html(`<main></main>${BANNER}`, own + umami), "/en/", opts(true))).toEqual([]);
  });

  it("Ads on: fails a missing, doubled, visible or incomplete banner", () => {
    expect(consentGateErrors(html("<main></main>"), "/en/", opts(true))).toEqual([
      "/en/: 0 consent banner(s) [data-consent-banner]; with ads on each page has exactly one",
    ]);
    expect(consentGateErrors(html(BANNER + BANNER), "/en/", opts(true))).toHaveLength(1);
    expect(consentGateErrors(html(BANNER.replace(" hidden", "")), "/en/", opts(true))).toEqual([
      "/en/: the consent banner must be server-rendered hidden (a consent adapter shows it)",
    ]);
    expect(consentGateErrors(html(`<section data-consent-banner hidden><button data-consent-reject>R</button></section>`), "/en/", opts(true))).toEqual([
      "/en/: the consent banner needs one <button data-consent-accept>",
    ]);
    expect(consentGateErrors(html(`<section data-consent-banner hidden><a data-consent-accept>A</a><button data-consent-reject>R</button></section>`), "/en/", opts(true))).toEqual([
      "/en/: the consent banner needs one <button data-consent-accept>",
    ]);
  });

  it("Ads on: fails any third-party script in the HTML, ad and consent origins included", () => {
    for (const src of ["https://ads.example/ad.js", "https://consent.example/cmp.js", "https://x.test/a.js"]) {
      expect(consentGateErrors(html(BANNER, `<script async src="${src}"></script>`), "/en/", opts(true)), src).toEqual([
        loadsFrom(new URL(src).origin, `${SITE} and ${UMAMI}`),
      ]);
    }
  });

  it("defaults to the effective siteConfig (real config: ads and analytics off)", () => {
    expect(siteConfig.ads).toBe(false);
    expect(consentGateErrors(html("", `<script src="/_astro/a.js"></script>`), "/en/")).toEqual([]);
    expect(consentGateErrors(html("", `<script src="${siteConfig.umami.origin}/script.js"></script>`), "/en/")).toHaveLength(1);
  });
});

describe("launchWarnings() (Story 3.1)", () => {
  const contact = {
    name: "[PLACEHOLDER] x",
    residence: "Ankara",
    email: "a@placeholder.invalid",
    phone: "+90 312 000 00 00",
    hosting: { name: "Host", address: "Somewhere 1" },
  };

  it("lists contact placeholders and trust pages missing for an enabled locale", () => {
    const built = (f: string) => ["tr/about/index.html", "tr/privacy/index.html", "tr/terms/index.html"].includes(f);
    expect(launchWarnings(built, { enabled: ["tr", "en"], contact })).toEqual([
      "site.config.ts contact.name is a placeholder",
      "site.config.ts contact.email is a placeholder",
      'trust page "about" is not published for en (no en/about/ page)',
      'trust page "privacy" is not published for en (no en/privacy/ page)',
      'trust page "terms" is not published for en (no en/terms/ page)',
      'trust page "sources" is not published for tr (no tr/sources/ page)',
      'trust page "sources" is not published for en (no en/sources/ page)',
    ]);
  });

  it("is empty for real details and every page built", () => {
    const real = { ...contact, name: "Ad Soyad", email: "a@lira-lens.com.tr" };
    expect(launchWarnings(() => true, { enabled: ["tr", "en"], contact: real })).toEqual([]);
  });
});

describe("unofficialLineErrors() (Story 7.4)", () => {
  const LINE = `<div class="unofficial-line shell-width" data-unofficial-translation lang="en" dir="ltr"><p>Translations…</p></div>`;
  const MISPLACED = "the not-an-official-translation line is not the <footer> element just before the Disclaimer";

  it("knows which files need the line", () => {
    for (const f of ["ar/index.html", "ru/index.html", "ar/404.html", "ru/events/x/index.html"]) expect(needsUnofficialLine(f)).toBe(true);
    for (const f of ["index.html", "404.html", "tr/index.html", "en/404.html", "ar.html", "arx/index.html"]) {
      expect(needsUnofficialLine(f)).toBe(false);
    }
  });

  it("passes on an AR/RU page with one line just before the Disclaimer", () => {
    for (const file of ["ar/index.html", "ru/currency/usd/index.html", "ar/404.html"]) {
      expect(unofficialLineErrors(page(`${FOOTER_NAV}${LINE}${DISCLAIMER}`), file)).toEqual([]);
    }
  });

  it("fails on an AR/RU page without the line", () => {
    expect(unofficialLineErrors(page(`${FOOTER_NAV}${DISCLAIMER}`), "ar/index.html")).toEqual([
      "expected exactly one [data-unofficial-translation] (the not-an-official-translation line), found 0",
    ]);
  });

  it("fails when the line is duplicated", () => {
    expect(unofficialLineErrors(page(`${FOOTER_NAV}${LINE}${LINE}${DISCLAIMER}`), "ru/index.html")).toEqual([
      "expected exactly one [data-unofficial-translation] (the not-an-official-translation line), found 2",
    ]);
    expect(unofficialLineErrors(page(`${FOOTER_NAV}${LINE}${DISCLAIMER}`, LINE), "ru/index.html")).toEqual([
      "expected exactly one [data-unofficial-translation] (the not-an-official-translation line), found 2",
    ]);
  });

  it("fails when the line is misplaced", () => {
    // Before the footer links, not directly before the Disclaimer.
    expect(unofficialLineErrors(page(`${LINE}${FOOTER_NAV}${DISCLAIMER}`), "ar/index.html")).toEqual([MISPLACED]);
    // In <main>, outside the footer.
    expect(unofficialLineErrors(page(`${FOOTER_NAV}${DISCLAIMER}`, LINE), "ar/index.html")).toEqual([MISPLACED]);
    // Nested in another footer block.
    expect(unofficialLineErrors(page(`${FOOTER_NAV}<div>${LINE}</div>${DISCLAIMER}`), "ar/index.html")).toEqual([MISPLACED]);
    // After the Disclaimer.
    expect(unofficialLineErrors(page(`${FOOTER_NAV}${DISCLAIMER}${LINE}`), "ru/index.html")).toEqual([MISPLACED]);
  });

  it("fails when the line is empty or has no lang", () => {
    const empty = `<div class="unofficial-line" data-unofficial-translation lang="en" dir="ltr"><p> </p></div>`;
    expect(unofficialLineErrors(page(`${FOOTER_NAV}${empty}${DISCLAIMER}`), "ar/index.html")).toEqual([
      "the not-an-official-translation line is empty",
    ]);
    const bare = `<div data-unofficial-translation></div>`;
    expect(unofficialLineErrors(page(`${FOOTER_NAV}${bare}${DISCLAIMER}`), "ru/index.html")).toEqual([
      "the not-an-official-translation line has no lang attribute",
      "the not-an-official-translation line is empty",
    ]);
    const noLang = LINE.replace(' lang="en"', "");
    expect(unofficialLineErrors(page(`${FOOTER_NAV}${noLang}${DISCLAIMER}`), "ar/index.html")).toEqual([
      "the not-an-official-translation line has no lang attribute",
    ]);
  });

  it("shares its languages with src/i18n/locales.ts", async () => {
    const { UNOFFICIAL_LINE_LANGS } = await import("../../src/i18n/locales");
    expect(DIST_UNOFFICIAL_LINE_LANGS).toBe(UNOFFICIAL_LINE_LANGS);
  });

  it("fails when a TR/EN or root page has the line", () => {
    for (const file of ["tr/index.html", "en/events/x/index.html", "index.html", "404.html"]) {
      expect(unofficialLineErrors(page(`${FOOTER_NAV}${LINE}${DISCLAIMER}`), file)).toEqual([
        "a page outside /ar/ and /ru/ has 1 [data-unofficial-translation] element(s); expected none",
      ]);
      expect(unofficialLineErrors(page(`${FOOTER_NAV}${DISCLAIMER}`), file)).toEqual([]);
    }
  });

  it("checkDist() reports a missing line naming the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "check-dist-line-"));
    try {
      mkdirSync(join(dir, "ar"), { recursive: true });
      writeFileSync(join(dir, "ar", "index.html"), page(`${FOOTER_NAV}${DISCLAIMER}`, "<h1>A</h1>"));
      const failure = checkDist(dir, { enabled: ["tr", "en"] }).failures.find((f) => f.file === "ar/index.html");
      expect(failure?.errors).toContain(
        "expected exactly one [data-unofficial-translation] (the not-an-official-translation line), found 0",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("disclaimerErrors()", () => {
  it("passes when the Disclaimer is the footer's last element with a lang=tr block", () => {
    expect(disclaimerErrors(page(DISCLAIMER))).toEqual([]);
    expect(disclaimerErrors(page(`<div class="shell-width"><a href="/x/">x</a></div>\n${DISCLAIMER}\n`))).toEqual([]);
    expect(disclaimerErrors(page(DISCLAIMER.replace("<p>Burada…</p>", `<p>a</p></div><div lang="en"><p>b</p>`)))).toEqual(
      [],
    );
  });

  it("fails when the Disclaimer is missing", () => {
    expect(disclaimerErrors(page(""))).toEqual(["expected exactly one [data-disclaimer], found 0"]);
  });

  it("fails when there are two", () => {
    expect(disclaimerErrors(page(DISCLAIMER, DISCLAIMER))).toEqual(["expected exactly one [data-disclaimer], found 2"]);
  });

  it("fails without a lang=tr block", () => {
    expect(disclaimerErrors(page(DISCLAIMER.replace('lang="tr"', 'lang="en"')))).toEqual([
      'the Disclaimer has no lang="tr" block',
    ]);
  });

  it("fails when an element follows it in the footer", () => {
    expect(disclaimerErrors(page(`${DISCLAIMER}<p>after</p>`))).toEqual([
      "the Disclaimer is not the last element of the <footer>",
    ]);
  });

  it("fails when it sits outside the footer or nested deeper in it", () => {
    expect(disclaimerErrors(page("<p>f</p>", DISCLAIMER))).toEqual([
      "the Disclaimer is not the last element of the <footer>",
    ]);
    expect(disclaimerErrors(page(`<div>${DISCLAIMER}</div>`))).toEqual([
      "the Disclaimer is not the last element of the <footer>",
    ]);
  });

  it("fails when the page has no footer", () => {
    expect(disclaimerErrors(`<html><body><main>${DISCLAIMER}</main></body></html>`)).toEqual([
      "expected exactly one site <footer> (a child of <body>), found 0",
    ]);
  });

  it("ignores markup inside comments and scripts", () => {
    expect(disclaimerErrors(page("<!-- " + DISCLAIMER + " -->"))).toEqual([
      "expected exactly one [data-disclaimer], found 0",
    ]);
    const scripted = page(DISCLAIMER).replace("</head>", `<script>const s = '<footer data-disclaimer></footer>';</script></head>`);
    expect(disclaimerErrors(scripted)).toEqual([]);
  });
});

describe("disclaimerErrors() edge cases", () => {
  it("skips scripts correctly after text with İ (which lowercases to two code units)", () => {
    // 200 × "İ": a lowercased copy is 200 code units longer, enough to skip past the Disclaimer.
    const html = page(DISCLAIMER).replace("<main>", `<main><p>${"İ".repeat(200)}</p><script>const s = "<footer data-disclaimer>";</script>`);
    expect(disclaimerErrors(html)).toEqual([]);
    const upper = page(DISCLAIMER).replace("<main>", `<main><p>${"İ".repeat(200)}</p><SCRIPT>x</SCRIPT>`);
    expect(disclaimerErrors(upper)).toEqual([]);
  });

  it("ignores footers inside articles or quotes", () => {
    const html = page(DISCLAIMER, `<article><p>a</p><footer>By someone</footer></article><blockquote><footer>x</footer></blockquote>`);
    expect(disclaimerErrors(html)).toEqual([]);
  });
});

const ORIGIN = "https://example.test";
const ENABLED = ["tr", "en"] as const;

describe("internalLinks() and brokenLinkErrors()", () => {
  const html = (body: string, head = "") => `<html><head>${head}</head><body>${body}</body></html>`;
  const files = new Set(["index.html", "en/index.html", "tr/index.html", "_astro/a.js", "_astro/b.css", "img/x.png", "404.html"]);
  const exists = (f: string) => files.has(f);

  it("follows a[href], link[href], script[src] and img[src]; strips fragments and queries", () => {
    const links = internalLinks(
      html(
        `<a href="/en/#top">a</a><a href="/tr/?q=1&amp;x=2">b</a><img src="../img/x.png"><a href="${ORIGIN}/">c</a>`,
        `<link rel="stylesheet" href="/_astro/b.css"><script type="module" src="/_astro/a.js"></script>`,
      ),
      "/en/",
      ORIGIN,
    );
    expect(links.map((l) => l.path)).toEqual(["/_astro/b.css", "/_astro/a.js", "/en/", "/tr/", "/img/x.png", "/"]);
  });

  it("skips external, protocol-relative, mailto, data and fragment-only addresses", () => {
    const body = `<a href="https://other.test/x/">x</a><a href="//cdn.test/y.js">y</a><a href="mailto:a@b.c">m</a>` +
      `<img src="data:image/png;base64,AA"><a href="#main">skip</a><a href="tel:+90">t</a>`;
    expect(internalLinks(html(body), "/en/", ORIGIN)).toEqual([]);
  });

  it("passes when every address maps to a file", () => {
    const body = `<a href="/en/">a</a><a href="/404.html">n</a><a href="index.html">rel</a>`;
    expect(brokenLinkErrors(html(body), "/en/", exists, ORIGIN)).toEqual([]);
  });

  it("names each broken address once", () => {
    const body = `<a href="/en/nope/">a</a><a href="/en/nope/">again</a><img src="/img/y.png"><a href="${ORIGIN}/ru/">r</a>`;
    expect(brokenLinkErrors(html(body, `<script src="/_astro/gone.js"></script>`), "/en/", exists, ORIGIN)).toEqual([
      'broken internal link "/_astro/gone.js" (no _astro/gone.js in dist)',
      'broken internal link "/en/nope/" (no en/nope/index.html in dist)',
      'broken internal link "/img/y.png" (no img/y.png in dist)',
      `broken internal link "${ORIGIN}/ru/" (no ru/index.html in dist)`,
    ]);
  });

  it("maps paths to dist files", () => {
    expect(distFileFor("/")).toBe("index.html");
    expect(distFileFor("/x/")).toBe("x/index.html");
    expect(distFileFor("/tr/404.html")).toBe("tr/404.html");
    expect(pagePathFor("index.html")).toBe("/");
    expect(pagePathFor("en/index.html")).toBe("/en/");
    expect(pagePathFor("tr/404.html")).toBe("/tr/404.html");
  });
});

describe("h1Errors()", () => {
  it("passes with exactly one h1", () => {
    expect(h1Errors("<body><h1>a</h1><h2>b</h2></body>")).toEqual([]);
  });

  it("fails with none or two", () => {
    expect(h1Errors("<body><h2>b</h2></body>")).toEqual(["expected exactly one <h1>, found 0"]);
    expect(h1Errors("<body><h1>a</h1><section><h1>b</h1></section></body>")).toEqual([
      "expected exactly one <h1>, found 2",
    ]);
  });

  it("ignores h1 markup in comments and scripts", () => {
    expect(h1Errors(`<body><!-- <h1>x</h1> --><script>"<h1>"</script><h1>a</h1></body>`)).toEqual([]);
  });
});

describe("titleOf() and titleErrors()", () => {
  const withTitle = (title: string) => `<html><head><title>${title}</title></head><body></body></html>`;

  it("reads the title text with entities decoded", () => {
    expect(titleOf(withTitle("Rate · USD/TRY &amp; more"))).toBe("Rate · USD/TRY & more");
    expect(titleOf("<html></html>")).toBeNull();
  });

  it("passes when titles are unique", () => {
    expect(titleErrors([{ file: "a.html", html: withTitle("A") }, { file: "b.html", html: withTitle("B") }]).size).toBe(0);
  });

  it("lets a fallback page (canonical elsewhere) repeat its canonical page's title (Story 2.6)", () => {
    const withCanonical = (title: string, href: string) =>
      `<html><head><title>${title}</title><link rel="canonical" href="${href}"></head><body></body></html>`;
    const origin = "https://example.test";
    const pages = [
      { file: "tr/events/x/index.html", html: withCanonical("X · Lira Lens", `${origin}/tr/events/x/`) },
      { file: "en/events/x/index.html", html: withCanonical("X · Lira Lens", `${origin}/tr/events/x/`) },
    ];
    expect(titleErrors(pages, origin).size).toBe(0);
    // Two pages that are each their own canonical still may not share a title.
    pages[1] = { file: "en/events/x/index.html", html: withCanonical("X · Lira Lens", `${origin}/en/events/x/`) };
    expect(titleErrors(pages, origin).size).toBe(2);
  });

  it("does not exempt a page whose canonical target is missing or has another title", () => {
    const withCanonical = (title: string, href: string) =>
      `<html><head><title>${title}</title><link rel="canonical" href="${href}"></head><body></body></html>`;
    const origin = "https://example.test";
    // The canonical target has a different title, and this page duplicates a third page's title.
    const mismatched = [
      { file: "tr/events/x/index.html", html: withCanonical("Other · Lira Lens", `${origin}/tr/events/x/`) },
      { file: "en/events/x/index.html", html: withCanonical("X · Lira Lens", `${origin}/tr/events/x/`) },
      { file: "en/y/index.html", html: withCanonical("X · Lira Lens", `${origin}/en/y/`) },
    ];
    expect([...titleErrors(mismatched, origin).keys()].sort()).toEqual(["en/events/x/index.html", "en/y/index.html"]);
    // The canonical target is not a built page.
    const missing = [
      { file: "en/events/x/index.html", html: withCanonical("X · Lira Lens", `${origin}/tr/events/x/`) },
      { file: "en/y/index.html", html: withCanonical("X · Lira Lens", `${origin}/en/y/`) },
    ];
    expect(titleErrors(missing, origin).size).toBe(2);
  });

  it("names every file sharing a title, and pages without one", () => {
    const errors = titleErrors([
      { file: "a.html", html: withTitle("Lira Lens") },
      { file: "b.html", html: withTitle("Lira Lens") },
      { file: "c.html", html: withTitle("C") },
      { file: "d.html", html: "<html></html>" },
    ]);
    expect(Object.fromEntries(errors)).toEqual({
      "a.html": ['duplicate <title> "Lira Lens" (also b.html)'],
      "b.html": ['duplicate <title> "Lira Lens" (also a.html)'],
      "d.html": ["no <title>"],
    });
  });
});

describe("sitemapErrors()", () => {
  const head = (extra: string) => `<html><head>${extra}</head><body></body></html>`;
  const self = (path: string) => head(`<link rel="canonical" href="${ORIGIN}${path}">`);
  const NOINDEX = head(`<meta name="robots" content="noindex">`);
  const pages = [
    { file: "index.html", html: self("/") },
    { file: "tr/index.html", html: self("/tr/") },
    { file: "en/index.html", html: self("/en/") },
    { file: "en/x/index.html", html: self("/tr/x/") },
    { file: "en/hidden/index.html", html: NOINDEX },
    { file: "404.html", html: NOINDEX },
    { file: "tr/404.html", html: NOINDEX },
  ];

  it("reads canonical, noindex and <loc>", () => {
    expect(canonicalOf(self("/en/"))).toBe(`${ORIGIN}/en/`);
    expect(canonicalOf(head(""))).toBeNull();
    expect(isNoindex(NOINDEX)).toBe(true);
    expect(isNoindex(self("/en/"))).toBe(false);
    expect(sitemapLocs(`<urlset><url><loc>${ORIGIN}/tr/</loc></url><url><loc> ${ORIGIN}/en/ </loc></url></urlset>`)).toEqual([
      `${ORIGIN}/tr/`,
      `${ORIGIN}/en/`,
    ]);
  });

  it("passes when it lists exactly the indexable Content Pages", () => {
    expect(sitemapErrors(pages, [`${ORIGIN}/tr/`, `${ORIGIN}/en/`], ORIGIN, ENABLED).size).toBe(0);
  });

  it("fails on a 404, noindex, non-self-canonical, /ar/·/ru/, root or unbuilt <loc>", () => {
    const locs = [
      `${ORIGIN}/tr/`,
      `${ORIGIN}/en/`,
      `${ORIGIN}/tr/404.html`,
      `${ORIGIN}/en/hidden/`,
      `${ORIGIN}/en/x/`,
      `${ORIGIN}/ar/`,
      `${ORIGIN}/ru/`,
      `${ORIGIN}/`,
      `${ORIGIN}/en/gone/`,
    ];
    expect(Object.fromEntries(sitemapErrors(pages, locs, ORIGIN, ENABLED, "sitemap-0.xml"))).toEqual({
      "sitemap-0.xml": [
        `<loc> ${ORIGIN}/tr/404.html is a not-found page`,
        `<loc> ${ORIGIN}/en/hidden/ is noindex`,
        `<loc> ${ORIGIN}/en/x/ is not its own canonical`,
        `<loc> ${ORIGIN}/ar/ is outside an enabled /{lang}/ directory`,
        `<loc> ${ORIGIN}/ru/ is outside an enabled /{lang}/ directory`,
        `<loc> ${ORIGIN}/ is outside an enabled /{lang}/ directory`,
        `<loc> ${ORIGIN}/en/gone/ has no built page`,
      ],
    });
  });

  it("fails when an indexable page is missing", () => {
    expect(Object.fromEntries(sitemapErrors(pages, [`${ORIGIN}/tr/`], ORIGIN, ENABLED))).toEqual({
      "en/index.html": [`indexable page ${ORIGIN}/en/ is missing from the sitemap`],
    });
  });
});

describe("seoHeadErrors() and robotsErrors() (Story 8.5)", () => {
  interface Head {
    lang?: string;
    title?: string;
    description?: string | null;
    canonical?: string | null;
    alternates?: [string, string][];
    ogTitle?: string | null;
    ogDescription?: string | null;
    ogUrl?: string | null;
    noindex?: boolean;
  }
  const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  /** A built page's head (paths are made absolute on ORIGIN; a value with "://" is kept as is). */
  const doc = (h: Head) => {
    const abs = (p: string) => (p.includes("://") ? p : `${ORIGIN}${p}`);
    const title = h.title ?? "T";
    const parts = [`<title>${title}</title>`];
    if (h.description !== null) parts.push(`<meta name="description" content="${attr(h.description ?? `About ${title}`)}">`);
    if (h.noindex) parts.push(`<meta name="robots" content="noindex">`);
    if (h.canonical) parts.push(`<link rel="canonical" href="${abs(h.canonical)}">`);
    for (const [code, p] of h.alternates ?? []) parts.push(`<link rel="alternate" hreflang="${code}" href="${abs(p)}">`);
    if (h.ogTitle !== null) parts.push(`<meta property="og:title" content="${attr(h.ogTitle ?? title)}">`);
    if (h.ogDescription !== null) parts.push(`<meta property="og:description" content="${attr(h.ogDescription ?? `About ${title}`)}">`);
    if (h.ogUrl) parts.push(`<meta property="og:url" content="${abs(h.ogUrl)}">`);
    return `<!doctype html><html lang="${h.lang ?? "tr"}"><head>${parts.join("")}</head><body><h1>${title}</h1></body></html>`;
  };
  const HOMES: [string, string][] = [["tr", "/tr/"], ["en", "/en/"], ["x-default", "/"]];
  const SITE_HEADS: Record<string, Head> = {
    "index.html": { title: "Root", canonical: "/", ogUrl: "/", alternates: HOMES },
    "tr/index.html": { title: "Tr", canonical: "/tr/", ogUrl: "/tr/", alternates: HOMES },
    "en/index.html": { lang: "en", title: "En", canonical: "/en/", ogUrl: "/en/", alternates: HOMES },
    "en/y/index.html": { lang: "en", title: "Y", canonical: "/en/y/", ogUrl: "/en/y/", alternates: [["en", "/en/y/"], ["x-default", "/"]] },
    // A fallback page: TR address, EN content, canonical on the EN page, no hreflang.
    "tr/y/index.html": { title: "Y", canonical: "/en/y/", ogUrl: "/en/y/" },
    "404.html": { title: "Nf", noindex: true },
    "tr/404.html": { title: "Nf tr", noindex: true },
    "tr/hidden/index.html": { title: "Hidden", noindex: true },
  };
  /** The good site, with `changes` merged into (or, for `null`, removing) its pages' heads. */
  const site = (changes: Record<string, Partial<Head> | null> = {}) =>
    Object.entries({ ...SITE_HEADS, ...changes })
      .filter((entry): entry is [string, Head] => entry[1] !== null)
      .map(([file, head]) => ({ file, html: doc({ ...SITE_HEADS[file], ...head }) }));
  const errorsOf = (changes: Record<string, Partial<Head> | null>, enabled: readonly string[] = ENABLED) =>
    Object.fromEntries(seoHeadErrors(site(changes), ORIGIN, enabled));

  it("reads the SEO head", () => {
    const head = seoHeadOf(doc({ ...SITE_HEADS["en/index.html"], description: "A & B" }));
    expect(head).toEqual({
      description: "A & B",
      ogTitle: "En",
      ogDescription: "About En",
      ogUrl: `${ORIGIN}/en/`,
      alternates: [["tr", `${ORIGIN}/tr/`], ["en", `${ORIGIN}/en/`], ["x-default", `${ORIGIN}/`]],
      counts: { "meta description": 1, "canonical link": 1, "og:title": 1, "og:description": 1, "og:url": 1 },
    });
  });

  it("passes the good site: root, homes, a single-language page, a fallback page and noindex pages", () => {
    expect(errorsOf({})).toEqual({});
  });

  it("fails an indexable page with a missing or empty description, og:title, og:description or og:url", () => {
    expect(errorsOf({ "en/index.html": { description: null } })).toEqual({ "en/index.html": ["/en/: missing or empty meta description"] });
    expect(errorsOf({ "en/index.html": { description: "  " } })).toEqual({ "en/index.html": ["/en/: missing or empty meta description"] });
    expect(errorsOf({ "en/index.html": { ogTitle: null } })).toEqual({ "en/index.html": ["/en/: missing or empty og:title"] });
    expect(errorsOf({ "en/index.html": { ogTitle: "" } })).toEqual({ "en/index.html": ["/en/: missing or empty og:title"] });
    expect(errorsOf({ "en/index.html": { ogTitle: "Other" } })).toEqual({
      "en/index.html": ['/en/: og:title "Other" differs from <title> "En"'],
    });
    expect(errorsOf({ "en/index.html": { ogDescription: null } })).toEqual({ "en/index.html": ["/en/: missing or empty og:description"] });
    expect(errorsOf({ "tr/y/index.html": { ogUrl: null } })).toEqual({ "tr/y/index.html": ["/tr/y/: missing or empty og:url"] });
  });

  it("fails a canonical on another origin, a relative one, or none", () => {
    expect(errorsOf({ "en/y/index.html": { canonical: "https://other.example/en/y/", ogUrl: "https://other.example/en/y/" } })).toEqual({
      "en/y/index.html": ["/en/y/: canonical https://other.example/en/y/ is not on https://example.test"],
      // The fallback page pointing at it now points at a page that is not its own canonical.
      "tr/y/index.html": [`/tr/y/: canonical ${ORIGIN}/en/y/ is not its own canonical (a fallback page: its canonical is https://other.example/en/y/)`],
    });
    const relative = site().map((p) => (p.file === "en/y/index.html" ? { ...p, html: p.html.replace(`href="${ORIGIN}/en/y/"`, 'href="/en/y/"') } : p));
    expect(Object.fromEntries(seoHeadErrors(relative, ORIGIN, ENABLED))["en/y/index.html"]).toEqual([
      '/en/y/: canonical "/en/y/" is not an absolute URL',
      `/en/y/: og:url ${ORIGIN}/en/y/ differs from the canonical /en/y/`,
    ]);
    expect(errorsOf({ "en/y/index.html": { canonical: null } })).toEqual({
      "en/y/index.html": ["/en/y/: an indexable page has no canonical link"],
      "tr/y/index.html": [`/tr/y/: canonical ${ORIGIN}/en/y/ is not its own canonical (it has none)`],
    });
  });

  it("fails when og:url differs from the canonical", () => {
    expect(errorsOf({ "en/index.html": { ogUrl: "/tr/" } })).toEqual({
      "en/index.html": [`/en/: og:url ${ORIGIN}/tr/ differs from the canonical ${ORIGIN}/en/`],
    });
  });

  it("fails an hreflang to a locale that is not enabled, a duplicate, or no entry for the page's own locale", () => {
    const withAr: [string, string][] = [...HOMES, ["ar", "/ar/"]];
    expect(errorsOf({ "en/index.html": { alternates: withAr } })["en/index.html"]).toEqual([
      '/en/: hreflang "ar" is not an enabled locale',
      `/en/: hreflang "ar" target ${ORIGIN}/ar/ has no built page`,
    ]);
    expect(errorsOf({ "en/index.html": { alternates: [...HOMES, ["en", "/en/"]] } })).toEqual({ "en/index.html": ['/en/: duplicate hreflang "en"'] });
    expect(errorsOf({ "en/y/index.html": { alternates: [["x-default", "/"]] } })).toEqual({
      "en/y/index.html": ['/en/y/: no hreflang entry for its own locale "en"'],
    });
    expect(errorsOf({ "en/y/index.html": { alternates: [["en", "/en/"], ["x-default", "/"]] } })).toEqual({
      "en/y/index.html": [
        `/en/y/: hreflang "en" target ${ORIGIN}/en/ does not list ${ORIGIN}/en/y/ back as "en"`,
        `/en/y/: hreflang "en" is ${ORIGIN}/en/, not the page itself`,
      ],
    });
    expect(errorsOf({ "en/y/index.html": { alternates: [] } })).toEqual({
      "en/y/index.html": ['/en/y/: no hreflang links (needs one for "en" and x-default)'],
    });
  });

  it("fails an hreflang target that is missing, noindex or a fallback page", () => {
    expect(errorsOf({ "en/y/index.html": { alternates: [["en", "/en/y/"], ["tr", "/tr/z/"], ["x-default", "/"]] } })).toEqual({
      "en/y/index.html": [`/en/y/: hreflang "tr" target ${ORIGIN}/tr/z/ has no built page`],
    });
    expect(errorsOf({ "en/y/index.html": { alternates: [["en", "/en/y/"], ["tr", "/tr/hidden/"], ["x-default", "/"]] } })).toEqual({
      "en/y/index.html": [`/en/y/: hreflang "tr" target ${ORIGIN}/tr/hidden/ is noindex`],
    });
    expect(errorsOf({ "en/y/index.html": { alternates: [["en", "/en/y/"], ["tr", "/tr/y/"], ["x-default", "/"]] } })).toEqual({
      "en/y/index.html": [`/en/y/: hreflang "tr" target ${ORIGIN}/tr/y/ is not its own canonical (a fallback page: its canonical is ${ORIGIN}/en/y/)`],
    });
  });

  it("fails an hreflang that is not reciprocal", () => {
    const one: [string, string][] = [["tr", "/tr/"], ["x-default", "/"]];
    // /en/ still lists the root through x-default, so only /tr/ is left without a link back.
    expect(errorsOf({ "en/index.html": { alternates: [["en", "/en/"], ["x-default", "/"]] } })).toEqual({
      "tr/index.html": [`/tr/: hreflang "en" target ${ORIGIN}/en/ does not list ${ORIGIN}/tr/ back as "tr"`],
    });
    expect(errorsOf({ "tr/index.html": { alternates: one } })).toEqual({
      "en/index.html": [`/en/: hreflang "tr" target ${ORIGIN}/tr/ does not list ${ORIGIN}/en/ back as "en"`],
    });
    // A link back under the wrong code does not count: /en/ lists /tr/ as "en", not "tr".
    expect(errorsOf({ "en/index.html": { alternates: [["en", "/tr/"], ["en", "/en/"], ["x-default", "/"]] } })["tr/index.html"]).toEqual([
      `/tr/: hreflang "en" target ${ORIGIN}/en/ does not list ${ORIGIN}/tr/ back as "tr"`,
    ]);
  });

  it("fails an hreflang code that does not match its target's /{lang}/ address, self links included", () => {
    expect(errorsOf({ "en/y/index.html": { alternates: [["tr", "/en/y/"], ["en", "/en/y/"], ["x-default", "/"]] } })).toEqual({
      "en/y/index.html": [`/en/y/: hreflang "tr" points at ${ORIGIN}/en/y/, which is not a /tr/ address`],
    });
    expect(errorsOf({ "en/index.html": { alternates: [["tr", "/en/"], ["en", "/en/"], ["x-default", "/"]] } })).toEqual({
      "en/index.html": [`/en/: hreflang "tr" points at ${ORIGIN}/en/, which is not a /tr/ address`],
      "tr/index.html": [`/tr/: hreflang "en" target ${ORIGIN}/en/ does not list ${ORIGIN}/tr/ back as "tr"`],
    });
  });

  it("fails when the x-default target / is missing, noindex or not its own canonical (reported once)", () => {
    expect(errorsOf({ "index.html": null })).toEqual({
      "index.html": [`/: the hreflang x-default target ${ORIGIN}/ has no built page`],
    });
    expect(errorsOf({ "index.html": { noindex: true, canonical: null, ogUrl: null, alternates: [] } })).toEqual({
      "index.html": [`/: the hreflang x-default target ${ORIGIN}/ is noindex`],
    });
    expect(errorsOf({ "index.html": { canonical: "/tr/", ogUrl: "/tr/", alternates: [] } })).toEqual({
      "index.html": [`/: the hreflang x-default target ${ORIGIN}/ is not its own canonical (a fallback page: its canonical is ${ORIGIN}/tr/)`],
    });
  });

  it("fails a page with two meta descriptions, og:title, og:description, og:url or canonical links; og:* matches in any case", () => {
    const twice = (file: string, from: RegExp) =>
      site().map((p) => (p.file === file ? { ...p, html: p.html.replace(from, (m) => m + m) } : p));
    const errs = (pages: { file: string; html: string }[]) => Object.fromEntries(seoHeadErrors(pages, ORIGIN, ENABLED));
    expect(errs(twice("en/index.html", /<meta name="description"[^>]*>/))).toEqual({ "en/index.html": ["/en/: 2 meta description tags; expected one"] });
    expect(errs(twice("en/index.html", /<link rel="canonical"[^>]*>/))).toEqual({ "en/index.html": ["/en/: 2 canonical link tags; expected one"] });
    expect(errs(twice("en/index.html", /<meta property="og:title"[^>]*>/))).toEqual({ "en/index.html": ["/en/: 2 og:title tags; expected one"] });
    expect(errs(twice("en/index.html", /<meta property="og:description"[^>]*>/))).toEqual({ "en/index.html": ["/en/: 2 og:description tags; expected one"] });
    expect(errs(twice("en/index.html", /<meta property="og:url"[^>]*>/))).toEqual({ "en/index.html": ["/en/: 2 og:url tags; expected one"] });
    const upper = site().map((p) => (p.file === "en/index.html" ? { ...p, html: p.html.replace('property="og:title"', 'property="OG:Title"') } : p));
    expect(errs(upper)).toEqual({});
    expect(errs(upper.map((p) => (p.file === "en/index.html" ? { ...p, html: p.html.replace("</head>", '<meta property="og:title" content="En"></head>') } : p)))).toEqual({
      "en/index.html": ["/en/: 2 og:title tags; expected one"],
    });
  });

  it("fails a missing x-default, or one that is not {siteUrl}/", () => {
    expect(errorsOf({ "en/y/index.html": { alternates: [["en", "/en/y/"]] } })).toEqual({
      "en/y/index.html": [`/en/y/: no hreflang x-default (${ORIGIN}/)`],
    });
    expect(errorsOf({ "en/y/index.html": { alternates: [["en", "/en/y/"], ["x-default", "/en/"]] } })).toEqual({
      "en/y/index.html": [`/en/y/: hreflang x-default is ${ORIGIN}/en/, not ${ORIGIN}/`],
    });
  });

  it("fails a fallback page with hreflang, or whose canonical is not a built indexable self-canonical page", () => {
    expect(errorsOf({ "tr/y/index.html": { alternates: [["x-default", "/"]] } })).toEqual({
      "tr/y/index.html": [`/tr/y/: a fallback page (canonical ${ORIGIN}/en/y/) has hreflang links`],
    });
    expect(errorsOf({ "tr/y/index.html": { canonical: "/en/z/", ogUrl: "/en/z/" } })).toEqual({
      "tr/y/index.html": [`/tr/y/: canonical ${ORIGIN}/en/z/ has no built page`],
    });
    expect(errorsOf({ "tr/y/index.html": { canonical: "/tr/hidden/", ogUrl: "/tr/hidden/" } })).toEqual({
      "tr/y/index.html": [`/tr/y/: canonical ${ORIGIN}/tr/hidden/ is noindex`],
    });
  });

  it("fails a noindex page with a canonical, hreflang or og:url; ignores its other head tags", () => {
    expect(errorsOf({ "tr/404.html": { description: null, ogTitle: null } })).toEqual({});
    expect(errorsOf({ "tr/404.html": { canonical: "/tr/404.html" } })).toEqual({
      "tr/404.html": [`/tr/404.html: a noindex page has a canonical link (${ORIGIN}/tr/404.html)`],
    });
    expect(errorsOf({ "tr/hidden/index.html": { alternates: HOMES } })).toEqual({ "tr/hidden/index.html": ["/tr/hidden/: a noindex page has hreflang links"] });
    expect(errorsOf({ "tr/hidden/index.html": { ogUrl: "/tr/hidden/" } })).toEqual({ "tr/hidden/index.html": ["/tr/hidden/: a noindex page has og:url"] });
  });

  it("fails an <html lang> that differs from the /{lang}/ address, on any page", () => {
    expect(errorsOf({ "en/index.html": { lang: "tr" } })).toEqual({ "en/index.html": ['/en/: <html lang="tr"> differs from its /en/ address'] });
    expect(errorsOf({ "tr/404.html": { lang: "en" } })).toEqual({ "tr/404.html": ['/tr/404.html: <html lang="en"> differs from its /tr/ address'] });
    // The root pages have no path locale.
    expect(errorsOf({ "index.html": { lang: "en" }, "404.html": { lang: "en" } })).toEqual({});
  });

  it("robotsErrors: passes the generated file; fails each missing line and Disallow: /", () => {
    expect(robotsErrors(ROBOTS(ORIGIN), ORIGIN)).toEqual([]);
    expect(robotsErrors(ROBOTS(ORIGIN).replace("User-agent: *", "User-agent: Googlebot"), ORIGIN)).toEqual(['robots.txt: missing "User-agent: *"']);
    expect(robotsErrors(ROBOTS(ORIGIN).replace("Allow: /\n", ""), ORIGIN)).toEqual(['robots.txt: missing "Allow: /"']);
    expect(robotsErrors(ROBOTS("https://other.example"), ORIGIN)).toEqual([`robots.txt: missing "Sitemap: ${ORIGIN}/sitemap-index.xml"`]);
    expect(robotsErrors(`${ROBOTS(ORIGIN)}Disallow: /\n`, ORIGIN)).toEqual(['robots.txt: has "Disallow: /"']);
    expect(robotsErrors(`${ROBOTS(ORIGIN)}Disallow: /*\n`, ORIGIN)).toEqual(['robots.txt: has "Disallow: /*"']);
    expect(robotsErrors(`${ROBOTS(ORIGIN)}Disallow:\nDisallow: /x/\n`, ORIGIN)).toEqual([]);
  });

  it("checkDist runs both: an SEO head error and a missing robots.txt fail naming the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "check-dist-seo-"));
    try {
      const files: Record<string, string> = {
        "a.js": "",
        "x.png": "",
        _headers: renderHeaders(siteConfig),
        "sitemap-index.xml": `<sitemapindex><sitemap><loc>${SITE}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
        "sitemap-0.xml": `<urlset><url><loc>${SITE}/en/</loc></url></urlset>`,
        "index.html": page(`${FOOTER_NAV}${DISCLAIMER}`, "<h1>Root</h1>").replace("<title>x</title>", `<title>Root</title>${SEO_HEAD("Root", "/")}`),
        "en/index.html": page(`${FOOTER_NAV}${DISCLAIMER}`, `<h1>En</h1>${REPORT(`${SITE}/en/`)}`).replace(
          "<title>x</title>",
          `<title>En</title>${SEO_HEAD("En", "/en/").replace(/<meta name="description"[^>]*>/, "")}`,
        ),
      };
      for (const [path, body] of Object.entries(files)) {
        mkdirSync(join(dir, path, ".."), { recursive: true });
        writeFileSync(join(dir, path), body);
      }
      expect(checkDist(dir, { enabled: ["en"], dataDir: join(dir, "data") }).failures).toEqual([
        { file: "en/index.html", errors: ["/en/: missing or empty meta description"] },
        { file: "robots.txt", errors: ["missing: the build must write it (src/pages/robots.txt.ts)"] },
      ]);
      writeFileSync(join(dir, "robots.txt"), "User-agent: *\nDisallow: /\n");
      expect(checkDist(dir, { enabled: ["en"], dataDir: join(dir, "data") }).failures.find((f) => f.file === "robots.txt")?.errors).toEqual([
        'robots.txt: missing "Allow: /"',
        `robots.txt: missing "Sitemap: ${SITE}/sitemap-index.xml"`,
        'robots.txt: has "Disallow: /"',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("checkDist() and the CLI", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  function fixture(files: Record<string, string>): string {
    dir = mkdtempSync(join(tmpdir(), "check-dist-"));
    for (const [path, html] of Object.entries(files)) {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), html);
    }
    return dir;
  }

  /**
   * A page that passes every check: one h1, its own title and canonical, assets that exist, and the
   * "Report an error" link naming its own address (Story 3.7; only Home, Currency and Event pages need it).
   */
  const good = (title: string, path: string | null, extra = "") =>
    withPathLang(
      page(`${FOOTER_NAV}${DISCLAIMER}`, `<h1>${title}</h1>${extra}${path === null ? "" : REPORT(`${siteUrl}${path}`)}`).replace(
        "<title>x</title>",
        `<title>${title}</title>${path === null ? `<meta name="robots" content="noindex">` : SEO_HEAD(title, path)}`,
      ),
      path ?? "",
    );
  const siteUrl = SITE;
  const sitemapFiles = (...paths: string[]) => ({
    "sitemap-index.xml": `<sitemapindex><sitemap><loc>${siteUrl}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
    "sitemap-0.xml": `<urlset>${paths.map((p) => `<url><loc>${siteUrl}${p}</loc></url>`).join("")}</urlset>`,
  });
  // Story 8.4: every built dist holds the generated _headers.
  // Story 8.5: and robots.txt, and the root page every hreflang x-default links to.
  const ASSETS = { "a.js": "", "x.png": "", _headers: renderHeaders(siteConfig), "robots.txt": ROBOTS(), "index.html": good("Root", "/") };

  it("lists every failing file", () => {
    const root = fixture({
      ...ASSETS,
      ...sitemapFiles("/en/", "/tr/"),
      "en/index.html": good("En", "/en/"),
      "tr/index.html": good("Tr", "/tr/").replace(DISCLAIMER, ""),
      "404.html": good("Nf", null).replace(DISCLAIMER, `${DISCLAIMER}<p>x</p>`),
      "en/x/index.html": good("X", null).replace(FOOTER_NAV, ""),
    });
    expect(checkDist(root)).toEqual({
      files: 5,
      failures: [
        { file: "404.html", errors: ["the Disclaimer is not the last element of the <footer>"] },
        { file: "en/x/index.html", errors: ["expected exactly one [data-footer-links] in the <footer>, found 0"] },
        { file: "tr/index.html", errors: ["expected exactly one [data-disclaimer], found 0"] },
      ],
    });
    const run = spawnSync(process.execPath, [CLI, root], { encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("3 file(s) fail");
    expect(run.stderr).toContain("en/x/index.html: expected exactly one [data-footer-links]");
    expect(run.stderr).toContain("tr/index.html");
  });

  it("fails the build naming the file for a broken link, two h1s or a duplicate title", () => {
    const root = fixture({
      ...ASSETS,
      ...sitemapFiles("/en/", "/tr/"),
      "index.html": good("Root", "/", `<a href="/en/nope/">x</a>`),
      "en/index.html": good("Same", "/en/", "<h1>again</h1>"),
      "tr/index.html": good("Same", "/tr/"),
    });
    const run = spawnSync(process.execPath, [CLI, root], { encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('index.html: broken internal link "/en/nope/"');
    expect(run.stderr).toContain("en/index.html: expected exactly one <h1>, found 2");
    expect(run.stderr).toContain('en/index.html: duplicate <title> "Same" (also tr/index.html)');
    expect(run.stderr).toContain('tr/index.html: duplicate <title> "Same" (also en/index.html)');
  });

  it("fails naming the file for an Ad slot built while ads are off (Story 8.3)", () => {
    const slot = `<aside class="ad-slot" data-ad-slot="home-after-teasers" aria-label="Ad"><p class="ad-slot__caption">Ad</p></aside>`;
    const root = fixture({
      ...ASSETS,
      ...sitemapFiles("/en/", "/tr/"),
      "en/index.html": good("En", "/en/", slot),
      "tr/index.html": good("Tr", "/tr/"),
    });
    expect(checkDist(root).failures).toEqual([
      { file: "en/index.html", errors: ['/en/: Ad slot "home-after-teasers" is built while ads are off (site.config.ts ads: false)'] },
    ]);
  });

  it("fails when _headers is missing or differs from renderHeaders(siteConfig) (Story 8.4, D5)", () => {
    const pages = { ...sitemapFiles("/en/"), "en/index.html": good("En", "/en/") };
    const { _headers: _omit, ...noHeaders } = ASSETS;
    expect(checkDist(fixture({ ...noHeaders, ...pages })).failures).toEqual([
      { file: "_headers", errors: ["missing: the build must write it from src/lib/headers.ts (astro.config.mjs securityHeaders)"] },
    ]);
    rmSync(dir!, { recursive: true, force: true });
    expect(checkDist(fixture({ ...ASSETS, _headers: ASSETS._headers.replace("nosniff", "x"), ...pages })).failures).toEqual([
      { file: "_headers", errors: ["does not equal renderHeaders(siteConfig) (src/lib/headers.ts)"] },
    ]);
  });

  it("fails naming the page without the CSP and referrer meta tags, with another CSP, or with a script before it", () => {
    const en = good("En", "/en/");
    const errorsOf = (html: string) => {
      const failures = checkDist(fixture({ ...ASSETS, ...sitemapFiles("/en/"), "en/index.html": html })).failures;
      rmSync(dir!, { recursive: true, force: true });
      return failures;
    };
    expect(errorsOf(en.replace(POLICY, ""))).toEqual([
      { file: "en/index.html", errors: ["expected one Content-Security-Policy meta tag, found 0", 'expected one <meta name="referrer" content="no-referrer">'] },
    ]);
    expect(errorsOf(en.replace("object-src 'none'", "object-src 'self'"))[0]!.errors).toEqual(["the Content-Security-Policy meta tag is not the policy of src/lib/headers.ts"]);
    expect(errorsOf(en.replace("<head>", '<head><script src="/a.js"></script>'))[0]!.errors).toEqual(["the Content-Security-Policy meta tag must come before every script, link and style"]);
  });

  it("fails naming the page for a third-party <script src> (Story 8.4, D7)", () => {
    const root = fixture({ ...ASSETS, ...sitemapFiles("/en/"), "en/index.html": good("En", "/en/", `<script src="https://x.test/a.js"></script>`) });
    const failures = checkDist(root).failures;
    expect(failures.map((f) => f.file)).toEqual(["en/index.html"]);
    expect(failures[0]!.errors).toEqual([expect.stringContaining("/en/: a <script src> loads from https://x.test; only")]);
  });

  it("fails on sitemap problems and a {lang}/404/index.html page", () => {
    const root = fixture({
      ...ASSETS,
      ...sitemapFiles("/en/", "/en/404/"),
      "en/index.html": good("En", "/en/"),
      "tr/index.html": good("Tr", "/tr/"),
      "en/404/index.html": good("Nf", null),
    });
    expect(checkDist(root).failures).toEqual([
      { file: "en/404/index.html", errors: ["a not-found page must be built as {lang}/404.html"] },
      { file: "sitemap-0.xml", errors: [`<loc> ${siteUrl}/en/404/ is noindex`] },
      { file: "tr/index.html", errors: [`indexable page ${siteUrl}/tr/ is missing from the sitemap`] },
    ]);
  });

  it("fails when the index lists a sitemap that was not built, or a <loc> that is not a URL", () => {
    const files = sitemapFiles("/en/");
    const root = fixture({
      ...ASSETS,
      ...files,
      "sitemap-index.xml": files["sitemap-index.xml"].replace(
        "</sitemapindex>",
        `<sitemap><loc>${siteUrl}/sitemap-1.xml</loc></sitemap><sitemap><loc>not a url</loc></sitemap></sitemapindex>`,
      ),
      "en/index.html": good("En", "/en/"),
    });
    expect(checkDist(root).failures).toEqual([
      {
        file: "sitemap-index.xml",
        errors: [`lists ${siteUrl}/sitemap-1.xml, which is not a built sitemap`, '<loc> "not a url" is not a URL'],
      },
    ]);
  });

  it("treats only top-level 404 files as not-found pages", () => {
    expect(isNotFoundFile("404.html")).toBe(true);
    expect(isNotFoundFile("tr/404.html")).toBe(true);
    expect(isNotFoundFile("tr/x/404.html")).toBe(false);
    expect(isMisplacedNotFound("en/404/index.html")).toBe(true);
    expect(isMisplacedNotFound("tr/x/404/index.html")).toBe(false);
    expect(isMisplacedNotFound("404/index.html")).toBe(false);
  });

  it("does not flag a deeper …/404/ content page", () => {
    const root = fixture({
      ...ASSETS,
      ...sitemapFiles("/en/", "/en/x/404/"),
      "en/index.html": good("En", "/en/"),
      "en/x/404/index.html": good("Deep", "/en/x/404/"),
    });
    expect(checkDist(root).failures).toEqual([]);
  });

  it("fails without a sitemap index", () => {
    const root = fixture({ ...ASSETS, "en/index.html": good("En", "/en/") });
    expect(checkDist(root).failures).toEqual([
      { file: "en/index.html", errors: [`indexable page ${siteUrl}/en/ is missing from the sitemap`] },
      { file: "sitemap-index.xml", errors: ["missing"] },
    ]);
  });

  it("exits 0 when every page passes, and 1 when there are no pages", () => {
    const root = fixture({
      ...ASSETS,
      ...sitemapFiles("/en/"),
      "index.html": good("Root", "/"),
      "en/index.html": good("En", "/en/"),
    });
    const ok = spawnSync(process.execPath, [CLI, root], { encoding: "utf8" });
    // Only launch warnings (placeholder contact, unpublished trust pages) on stderr, never a failure.
    expect(ok.stderr.split("\n").filter((l) => l !== "" && !l.startsWith("check-dist: warning: "))).toEqual([]);
    // Launch warnings: each site.config.ts placeholder (if any remain), and About missing here.
    for (const field of contactPlaceholderFields(siteContact())) {
      expect(ok.stderr).toContain(`check-dist: warning: site.config.ts ${field} is a placeholder`);
    }
    expect(ok.stderr).toContain('check-dist: warning: trust page "about" is not published for tr (no tr/about/ page)');
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("all 2 built pages pass");
    rmSync(root, { recursive: true, force: true });
    const empty = fixture({ "a.txt": "x" });
    expect(spawnSync(process.execPath, [CLI, empty], { encoding: "utf8" }).status).toBe(1);
  });
});

describe("Data Sources (Story 3.4)", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  function tree(files: Record<string, string>): string {
    dir = mkdtempSync(join(tmpdir(), "check-dist-sources-"));
    for (const [path, body] of Object.entries({ _headers: renderHeaders(siteConfig), "robots.txt": ROBOTS(), ...files })) {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), body);
    }
    return dir;
  }

  const CARDS = (ids: readonly string[]) => ids.map((id) => `<article data-source-card="${id}"><h3>${id}</h3></article>`).join("");
  // The footer of an `en` page while only Sources & Method is built.
  const SOURCES_NAV = FOOTER_NAV.replace("<p>", `<ul><li><a href="/en/sources/" data-footer-link="sources">Sources</a></li></ul><p>`);
  // The #calculations section (Story 3.5) with a peg row per pegged code and an ECB row per Launch code.
  const CALCULATIONS = (pegged: readonly string[] = CALCULATION_ROWS.pegged, launch: readonly string[] = CALCULATION_ROWS.launch, section = true) =>
    `${section ? `<section id="calculations"><h2>How</h2>` : "<div>"}` +
    `<table><tbody>${pegged.map((c) => `<tr data-peg-row="${c}"><th scope="row">${c}</th></tr>`).join("")}</tbody></table>` +
    `<table><tbody>${launch.map((c) => `<tr data-ecb-row="${c}"><th scope="row">${c}</th></tr>`).join("")}</tbody></table>` +
    `${section ? "</section>" : "</div>"}`;
  const SOURCES_PAGE = (ids: readonly string[], section = true, calculations = CALCULATIONS()) =>
    page(
      `${SOURCES_NAV}${DISCLAIMER}`,
      `<h1>Sources</h1>${section ? `<section id="data-sources"><h2>Data Sources</h2>${CARDS(ids)}</section>` : CARDS(ids)}${calculations}`,
    );

  it("collects every string `source` value in the data's JSON files, nested at any depth", () => {
    const data = tree({
      "rates/USD.json": JSON.stringify([{ source: "TCMB_EVDS" }, { source: "ECB" }]),
      "calendar/tcmb.json": JSON.stringify([{ source: "TCMB_EVDS", year: 2026 }]),
      "latest.json": JSON.stringify({ "USD/TRY": { latest: { source: "XYZ" }, previous: { source: 3 } } }),
      "README.md": '"source": "NOPE"',
      "broken.json": "{",
    });
    const { values, unreadable } = dataSourceValues(data);
    expect(Object.fromEntries(values)).toEqual({
      TCMB_EVDS: ["calendar/tcmb.json", "rates/USD.json"],
      ECB: ["rates/USD.json"],
      XYZ: ["latest.json"],
    });
    expect(unreadable).toEqual(["broken.json"]);
    expect(dataSourceValues(join(data, "missing"))).toEqual({ values: new Map(), unreadable: [] });
  });

  it("names an unknown source and its files; registry ids pass", () => {
    const found = new Map([["TCMB_EVDS", ["a.json"]], ["XYZ", ["latest.json", "rates/USD.json"]]]);
    expect(unknownSourceErrors(found)).toEqual([
      'unknown Data Source "XYZ" in latest.json, rates/USD.json: not in src/lib/sources.ts',
    ]);
    expect(unknownSourceErrors(new Map(SOURCE_IDS.map((id) => [id, ["x.json"]])))).toEqual([]);
  });

  it("needs #data-sources and a Card for every required source on the Sources & Method page", () => {
    expect(sourcesPageErrors(SOURCES_PAGE(SOURCE_IDS), SOURCE_IDS)).toEqual([]);
    expect(sourcesPageErrors(SOURCES_PAGE(["TCMB_EVDS", "TCMB_SURVEY", "TUIK_EVDS"]), SOURCE_IDS)).toEqual([
      'the Sources & Method page has no [data-source-card="ECB"] Card',
    ]);
    expect(sourcesPageErrors(SOURCES_PAGE(SOURCE_IDS, false), SOURCE_IDS)).toEqual([
      "the Sources & Method page has no #data-sources section",
    ]);
  });

  it("checkDist: fails on an unknown source in the data even with no Sources & Method page", () => {
    const dist = tree({
      "a.js": "",
      "x.png": "",
      "sitemap-index.xml": `<sitemapindex></sitemapindex>`,
      "data/rates/USD.json": JSON.stringify([{ source: "XYZ" }]),
    });
    const failures = checkDist(dist, { dataDir: join(dist, "data") }).failures;
    expect(failures).toEqual([
      { file: "data", errors: ['unknown Data Source "XYZ" in rates/USD.json: not in src/lib/sources.ts'] },
    ]);
  });

  it("checkDist: fails on a data JSON file it cannot read", () => {
    const dist = tree({
      "a.js": "",
      "sitemap-index.xml": `<sitemapindex></sitemapindex>`,
      "data/rates/USD.json": "{ not json",
    });
    expect(checkDist(dist, { dataDir: join(dist, "data") }).failures).toEqual([
      { file: "data", errors: ["unreadable JSON in rates/USD.json: its Data Sources cannot be checked"] },
    ]);
  });

  it("defaultDataDir(): LL_DATA_DIR (repo-relative), else the repository data/; checkDist reads it by default", () => {
    const repo = fileURLToPath(new URL("../..", import.meta.url));
    const saved = process.env.LL_DATA_DIR;
    try {
      delete process.env.LL_DATA_DIR;
      expect(defaultDataDir()).toBe(join(repo, "data"));
      process.env.LL_DATA_DIR = "";
      expect(defaultDataDir()).toBe(join(repo, "data"));
      process.env.LL_DATA_DIR = "tests/fixtures/site-data";
      expect(defaultDataDir()).toBe(join(repo, "tests", "fixtures", "site-data"));
      const dist = tree({
        "a.js": "",
        "sitemap-index.xml": `<sitemapindex></sitemapindex>`,
        "data/latest.json": JSON.stringify({ x: { source: "XYZ" } }),
      });
      process.env.LL_DATA_DIR = join(dist, "data");
      expect(checkDist(dist).failures).toEqual([
        { file: "data", errors: ['unknown Data Source "XYZ" in latest.json: not in src/lib/sources.ts'] },
      ]);
    } finally {
      if (saved === undefined) delete process.env.LL_DATA_DIR;
      else process.env.LL_DATA_DIR = saved;
    }
  });

  it("checkDist: fails when a built Sources & Method page misses a registry Card; passes with every Card", () => {
    const data = { "data/calendar/target.json": JSON.stringify([{ source: "ECB" }]) };
    const base = {
      "a.js": "",
      "x.png": "",
      "sitemap-index.xml": `<sitemapindex></sitemapindex>`,
      ...data,
    };
    const without = tree({ ...base, "en/sources/index.html": SOURCES_PAGE(["ECB", "TCMB_SURVEY", "TUIK_EVDS"]).replace("<title>x</title>", "<title>S</title><meta name=\"robots\" content=\"noindex\">") });
    expect(checkDist(without, { dataDir: join(without, "data"), enabled: ["en"] }).failures).toEqual([
      { file: "en/sources/index.html", errors: ['the Sources & Method page has no [data-source-card="TCMB_EVDS"] Card'] },
    ]);
    rmSync(without, { recursive: true, force: true });
    const all = tree({ ...base, "en/sources/index.html": SOURCES_PAGE(SOURCE_IDS).replace("<title>x</title>", "<title>S</title><meta name=\"robots\" content=\"noindex\">") });
    expect(checkDist(all, { dataDir: join(all, "data"), enabled: ["en"] }).failures).toEqual([]);
  });

  it("calculationsErrors (Story 3.5): needs #calculations, a peg row per pegged currency and an ECB row per Launch Currency", () => {
    expect(CALCULATION_ROWS.pegged.length).toBeGreaterThan(0);
    expect(CALCULATION_ROWS.launch.length).toBeGreaterThan(CALCULATION_ROWS.pegged.length);
    expect(calculationsErrors(SOURCES_PAGE(SOURCE_IDS))).toEqual([]);
    const [firstPeg] = CALCULATION_ROWS.pegged;
    const [firstLaunch] = CALCULATION_ROWS.launch;
    expect(calculationsErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS(CALCULATION_ROWS.pegged.slice(1))))).toEqual([
      `the Sources & Method page has no [data-peg-row="${firstPeg}"] peg-table row`,
    ]);
    expect(calculationsErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS(undefined, CALCULATION_ROWS.launch.slice(1))))).toEqual([
      `the Sources & Method page has no [data-ecb-row="${firstLaunch}"] ECB-table row`,
    ]);
    expect(calculationsErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS(undefined, undefined, false)))).toEqual([
      "the Sources & Method page has no #calculations section",
    ]);
    expect(calculationsErrors(SOURCES_PAGE(SOURCE_IDS, true, ""))).toEqual([
      "the Sources & Method page has no #calculations section",
      ...CALCULATION_ROWS.pegged.map((c) => `the Sources & Method page has no [data-peg-row="${c}"] peg-table row`),
      ...CALCULATION_ROWS.launch.map((c) => `the Sources & Method page has no [data-ecb-row="${c}"] ECB-table row`),
    ]);
  });

  it("checkDist: fails when a built Sources & Method page has no #calculations section", () => {
    const dist = tree({
      "a.js": "",
      "x.png": "",
      "sitemap-index.xml": `<sitemapindex></sitemapindex>`,
      "data/calendar/target.json": JSON.stringify([{ source: "ECB" }]),
      "en/sources/index.html": SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS(undefined, undefined, false)).replace(
        "<title>x</title>",
        "<title>S</title><meta name=\"robots\" content=\"noindex\">",
      ),
    });
    expect(checkDist(dist, { dataDir: join(dist, "data"), enabled: ["en"] }).failures).toEqual([
      { file: "en/sources/index.html", errors: ["the Sources & Method page has no #calculations section"] },
    ]);
  });

  const POLICY = (id: string, prose = '<div class="fixed-text" lang="en" dir="ltr"><p>Text</p></div>') =>
    `<section id="${id}" class="trust-section"><h2 id="${id}-heading">H</h2><div class="sources-prose">${prose}</div></section>`;

  it("policySectionErrors (Story 3.6): optional sections, but each with prose, in the fixed order", () => {
    expect(SOURCES_SECTION_ORDER).toEqual(["data-sources", "calculations", "editorial-rules", "corrections"]);
    // Absent today: passes.
    expect(policySectionErrors(SOURCES_PAGE(SOURCE_IDS))).toEqual([]);
    expect(policySectionErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS() + POLICY("editorial-rules") + POLICY("corrections")))).toEqual([]);
    expect(policySectionErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS() + POLICY("corrections")))).toEqual([]);
    // Notice before the prose still passes; an empty or missing .fixed-text fails.
    expect(
      policySectionErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS() + POLICY("editorial-rules", '<div role="status" data-translation-notice><p>n</p></div><div class="fixed-text" lang="tr"><p>T</p></div>'))),
    ).toEqual([]);
    expect(policySectionErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS() + POLICY("editorial-rules", '<div class="fixed-text" lang="en"></div>')))).toEqual([
      "the Sources & Method #editorial-rules section has no .fixed-text prose",
    ]);
    expect(policySectionErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS() + POLICY("corrections", "<p>loose</p>")))).toEqual([
      "the Sources & Method #corrections section has no .fixed-text prose",
    ]);
    // Out of order.
    expect(policySectionErrors(SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS() + POLICY("corrections") + POLICY("editorial-rules")))).toEqual([
      "the Sources & Method sections are in the order #data-sources, #calculations, #corrections, #editorial-rules; expected #data-sources, #calculations, #editorial-rules, #corrections",
    ]);
    expect(policySectionErrors(SOURCES_PAGE(SOURCE_IDS, true, POLICY("editorial-rules") + CALCULATIONS()))).toEqual([
      "the Sources & Method sections are in the order #data-sources, #editorial-rules, #calculations; expected #data-sources, #calculations, #editorial-rules",
    ]);
  });

  it("checkDist: fails when a built Sources & Method page has an empty #corrections section", () => {
    const dist = tree({
      "a.js": "",
      "x.png": "",
      "sitemap-index.xml": `<sitemapindex></sitemapindex>`,
      "data/calendar/target.json": JSON.stringify([{ source: "ECB" }]),
      "en/sources/index.html": SOURCES_PAGE(SOURCE_IDS, true, CALCULATIONS() + `<section id="corrections"><h2>C</h2></section>`).replace(
        "<title>x</title>",
        "<title>S</title><meta name=\"robots\" content=\"noindex\">",
      ),
    });
    expect(checkDist(dist, { dataDir: join(dist, "data"), enabled: ["en"] }).failures).toEqual([
      { file: "en/sources/index.html", errors: ["the Sources & Method #corrections section has no .fixed-text prose"] },
    ]);
  });
});

describe("budgets (Story 1.14)", () => {
  /** Incompressible text of about `kb` KB gzip. */
  const noise = (kb: number) => randomBytes(Math.ceil(kb * 1024 * 1.05)).toString("base64");

  it("finds static imports, not dynamic ones", () => {
    expect(staticImports(`import{a as b}from"./x.js";import"./y.js";export*from"./z.js";import("./d.js");import.meta.url`)).toEqual([
      "./x.js",
      "./y.js",
      "./z.js",
    ]);
    expect(staticImports(`import { a } from '/_astro/c.js'\nexport { b } from "./e.js"`)).toEqual(["/_astro/c.js", "./e.js"]);
  });

  it("finds module scripts and inline JSON bodies", () => {
    const html = `<script type="module" src="/_astro/a.js"></script><script type="application/json" data-x>{"a":1}</script>` +
      `<!-- <script type="module" src="/_astro/gone.js"></script> --><script src="/classic.js"></script>`;
    expect(moduleScriptSrcs(html)).toEqual(["/_astro/a.js"]);
    expect(inlineJsonBodies(html)).toEqual(['{"a":1}']);
  });

  it("counts each module script and its /_astro/ imports transitively, once each", () => {
    const files: Record<string, string> = {
      "_astro/entry.js": `import{a}from"./shared.js";import"./other.js";import("./lazy.js");`,
      "_astro/other.js": `import{a}from"./shared.js";`,
      "_astro/shared.js": "export const a=1;",
      "_astro/lazy.js": noise(80),
      "_astro/second.js": `import"./shared.js";`,
    };
    const read = (f: string) => files[f] ?? null;
    const html = `<script type="module" src="/_astro/entry.js"></script><script type="module" src="/_astro/second.js"></script>`;
    const js = initialJs(html, "/en/", read, "https://example.test");
    expect(js.files.sort()).toEqual(["_astro/entry.js", "_astro/other.js", "_astro/second.js", "_astro/shared.js"]);
    const expected = ["entry", "other", "shared", "second"].reduce((n, f) => n + gzipSize(files[`_astro/${f}.js`]!), 0);
    expect(js.bytes).toBe(expected);
    expect(budgetErrors(html, "/en/", read, { origin: "https://example.test" })).toEqual([]);
  });

  it("fails over 50 KB of initial JS or 20 KB of inline data", () => {
    expect(JS_BUDGET_BYTES).toBe(50 * 1024);
    expect(INLINE_DATA_BUDGET_BYTES).toBe(20 * 1024);
    const files: Record<string, string> = { "_astro/entry.js": `import"./big.js";`, "_astro/big.js": noise(55) };
    const html = `<script type="module" src="/_astro/entry.js"></script>` +
      `<script type="application/json" data-converter-slice>${JSON.stringify({ x: noise(25) })}</script>`;
    const errors = budgetErrors(html, "/en/", (f) => files[f] ?? null, { origin: "https://example.test" });
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/^initial JS is \d+\.\d KB gzip, over the 50\.0 KB budget \(_astro\/entry\.js, _astro\/big\.js\)$/);
    expect(errors[1]).toMatch(/^inline data is \d+\.\d KB gzip, over the 20\.0 KB budget$/);
  });

  it("the CLI fails naming the page over budget", () => {
    const dir = mkdtempSync(join(tmpdir(), "check-dist-budget-"));
    try {
      const siteUrl = SITE;
      const pageWith = (title: string, path: string, extra: string) =>
        page(DISCLAIMER, `<h1>${title}</h1>${extra}`).replace(
          "<title>x</title>",
          `<title>${title}</title><link rel="canonical" href="${siteUrl}${path}">`,
        );
      const files: Record<string, string> = {
        "a.js": `import"/_astro/big.js";`,
        "x.png": "",
        "_astro/big.js": noise(55),
        "sitemap-index.xml": `<sitemapindex><sitemap><loc>${siteUrl}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
        "sitemap-0.xml": `<urlset><url><loc>${siteUrl}/en/</loc></url><url><loc>${siteUrl}/tr/</loc></url></urlset>`,
        "en/index.html": pageWith("En", "/en/", `<script type="application/json">${JSON.stringify(noise(25))}</script>`),
        "tr/index.html": pageWith("Tr", "/tr/", ""),
      };
      for (const [path, body] of Object.entries(files)) {
        mkdirSync(join(dir, path, ".."), { recursive: true });
        writeFileSync(join(dir, path), body);
      }
      const run = spawnSync(process.execPath, [CLI, dir], { encoding: "utf8" });
      expect(run.status).toBe(1);
      expect(run.stderr).toMatch(/en\/index\.html: initial JS is [\d.]+ KB gzip, over the 50\.0 KB budget/);
      expect(run.stderr).toMatch(/en\/index\.html: inline data is [\d.]+ KB gzip, over the 20\.0 KB budget/);
      expect(run.stderr).toMatch(/tr\/index\.html: initial JS is/);
      expect(run.stderr).not.toMatch(/tr\/index\.html: inline data/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("missingCurrencyPages (Story 5.1)", () => {
  it("defaults to every Launch Currency and the Lira Basket", () => {
    const all = (lang: string) =>
      ["usd", "eur", "gbp", "basket", "azn", "rub", "kzt", "sar", "aed", "qar", "kwd", "jod", "bhd", "omr"].map((c) => `${lang}/currency/${c}/index.html`);
    expect(missingCurrencyPages([...all("tr"), ...all("en")], ["tr", "en"])).toEqual([]);
    const noBasket = [...all("tr"), ...all("en")].filter((f) => f !== "en/currency/basket/index.html");
    expect(missingCurrencyPages(noBasket, ["tr", "en"])).toEqual(["en/currency/basket/index.html"]);
  });

  it("checks only languages that have any Currency page (partial fixture builds pass)", () => {
    expect(missingCurrencyPages(["en/index.html", "tr/index.html"], ["tr", "en"])).toEqual([]);
    expect(missingCurrencyPages(["tr/currency/usd/index.html"], ["tr", "en"], ["USD", "BASKET"])).toEqual(["tr/currency/basket/index.html"]);
  });
});

describe("Report an error (Story 3.7)", () => {
  const url = `${SITE}/en/currency/usd/`;
  // checkDist uses the configured address; the cases pass it explicitly.
  const TO = `mailto:${siteContact().email}`;
  const withLink = (link: string, footer = "") => page(`${footer}${FOOTER_NAV}${DISCLAIMER}`, `<h1>x</h1>${link}`);

  it("which pages need the link: Home, Currency, Event and Learn Article pages of an enabled language", () => {
    for (const file of ["en/index.html", "tr/index.html", "en/currency/usd/index.html", "tr/currency/basket/index.html", "en/events/2023-06-x/index.html", "tr/learn/what-moves-a-currency/index.html"]) {
      expect(needsReportError(file, ["tr", "en"])).toBe(true);
    }
    for (const file of ["index.html", "404.html", "en/404.html", "en/events/index.html", "en/sources/index.html", "en/currencies/index.html", "ar/index.html", "en/currency/usd/x/index.html", "en/learn/index.html", "ar/learn/x/index.html", "en/learn/x/y/index.html"]) {
      expect(needsReportError(file, ["tr", "en"])).toBe(false);
    }
  });

  it("passes with one mailto: link in <main> naming the page's own address (query kept, TR)", () => {
    expect(reportErrorErrors(withLink(REPORT(url)), url, TO)).toEqual([]);
    const tr = `${SITE}/tr/currency/usd/`;
    expect(reportErrorErrors(withLink(REPORT(tr).replace("Page%3A%20", "Sayfa%3A%20")), tr, TO)).toEqual([]);
  });

  it("fails with no link, two links, a link outside <main> or in the footer", () => {
    expect(reportErrorErrors(withLink(""), url, TO)).toEqual(['expected exactly one "Report an error" link a[data-report-error], found 0']);
    expect(reportErrorErrors(withLink(REPORT(url) + REPORT(url)), url, TO)).toEqual([
      'expected exactly one "Report an error" link a[data-report-error], found 2',
    ]);
    expect(reportErrorErrors(withLink("", REPORT(url)), url, TO)).toEqual([
      'the "Report an error" link is not inside <main>',
      'the "Report an error" link is inside a <footer>',
    ]);
    const header = withLink("").replace("<header>", `<header>${REPORT(url)}`);
    expect(reportErrorErrors(header, url, TO)).toEqual(['the "Report an error" link is not inside <main>']);
  });

  it("fails on a non-mailto href, no body, or a body naming another address", () => {
    expect(reportErrorErrors(withLink(REPORT(url).replace(/href="[^"]*"/, 'href="/en/about/"')), url, TO)).toEqual([
      'the "Report an error" link "/en/about/" is not a mailto: link',
    ]);
    expect(reportErrorErrors(withLink(REPORT(url).replace(/&amp;body=[^"]*/, "")), url, TO)).toEqual([
      `the "Report an error" link's body does not name the page's own address ${url}`,
    ]);
    const home = `${SITE}/en/`;
    expect(reportErrorErrors(withLink(REPORT(url)), home, TO)).toEqual([
      `the "Report an error" link's body does not name the page's own address ${home}`,
    ]);
    expect(reportErrorErrors(withLink(REPORT(url).replace("body=", "body=%E0%A4%A")), url, TO)).toHaveLength(1);
  });

  it("fails on a wrong or empty recipient and on a missing or empty subject", () => {
    expect(reportErrorErrors(withLink(REPORT(url, "x@y.example")), url, TO)).toEqual([
      `the "Report an error" link is addressed to "mailto:x@y.example", expected "${TO}"`,
    ]);
    expect(reportErrorErrors(withLink(REPORT(url, "")), url, TO)).toEqual([
      `the "Report an error" link is addressed to "mailto:", expected "${TO}"`,
    ]);
    expect(reportErrorErrors(withLink(REPORT(url).replace("subject=Error%20report", "subject=")), url, TO)).toEqual([
      'the "Report an error" link has no subject',
    ]);
    expect(reportErrorErrors(withLink(REPORT(url).replace("subject=Error%20report&amp;", "")), url, TO)).toEqual([
      'the "Report an error" link has no subject',
    ]);
  });

  it("trailing punctuation after the address in the body is ignored", () => {
    expect(reportErrorErrors(withLink(REPORT(url).replace('" data-report-error', '." data-report-error')), url, TO)).toEqual([]);
    expect(reportErrorErrors(withLink(REPORT(url).replace('" data-report-error', '%2C" data-report-error')), url, TO)).toEqual([]);
  });

  it("checkDist: a Currency page without the link fails naming the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "check-dist-report-"));
    try {
      const siteUrl = SITE;
      const pageAt = (title: string, path: string, report: boolean) =>
        page(`${FOOTER_NAV}${DISCLAIMER}`, `<h1>${title}</h1>${report ? REPORT(`${siteUrl}${path}`) : ""}`).replace(
          "<title>x</title>",
          `<title>${title}</title>${SEO_HEAD(title, path)}`,
        );
      const files: Record<string, string> = {
        "a.js": "",
        "x.png": "",
        _headers: renderHeaders(siteConfig),
        "robots.txt": ROBOTS(),
        "sitemap-index.xml": `<sitemapindex><sitemap><loc>${siteUrl}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
        "sitemap-0.xml": `<urlset>${["/en/", "/en/currency/usd/", "/en/events/"].map((p) => `<url><loc>${siteUrl}${p}</loc></url>`).join("")}</urlset>`,
        "index.html": pageAt("Root", "/", false),
        "en/index.html": pageAt("En", "/en/", true),
        "en/currency/usd/index.html": pageAt("Usd", "/en/currency/usd/", false),
        "en/events/index.html": pageAt("Events", "/en/events/", false),
      };
      for (const [path, body] of Object.entries(files)) {
        mkdirSync(join(dir, path, ".."), { recursive: true });
        writeFileSync(join(dir, path), body);
      }
      expect(checkDist(dir, { enabled: ["en"], dataDir: join(dir, "data") }).failures).toEqual([
        { file: "en/currency/usd/index.html", errors: ['expected exactly one "Report an error" link a[data-report-error], found 0'] },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Arabic font (Story 7.5)", () => {
  const LINK = `<link rel="stylesheet" href="/fonts/noto-sans-arabic.css">`;
  const withHead = (lang: string, head: string) =>
    page(`${FOOTER_NAV}${DISCLAIMER}`, "<h1>A</h1>").replace('<html lang="en">', `<html lang="${lang}" dir="rtl">`).replace("<title>x</title>", `<title>x</title>${head}`);

  it("knows every file the Arabic font adds, its license included", () => {
    expect(ARABIC_FONT_DIST_FILES).toEqual([
      "fonts/noto-sans-arabic.css",
      "fonts/noto-sans-arabic-arabic-400-normal.woff2",
      "fonts/noto-sans-arabic-arabic-700-normal.woff2",
      "fonts/OFL.txt",
    ]);
  });

  it("reads <html lang>", () => {
    expect(htmlLang(withHead("AR", ""))).toBe("ar");
    expect(htmlLang("<p>x</p>")).toBe("");
  });

  it("passes a lang=ar page that links the stylesheet once, by root-relative, relative or absolute address", () => {
    expect(arabicFontLinkErrors(withHead("ar", LINK), "/ar/")).toEqual([]);
    expect(arabicFontLinkErrors(withHead("ar", `<link rel="stylesheet" href="../fonts/noto-sans-arabic.css">`), "/ar/")).toEqual([]);
    expect(arabicFontLinkErrors(withHead("ar", `<link rel="stylesheet" href="${SITE}/fonts/noto-sans-arabic.css">`), "/ar/x/")).toEqual([]);
  });

  it("fails a lang=ar page with no link or two links", () => {
    expect(arabicFontLinkErrors(withHead("ar", ""), "/ar/")).toEqual([
      'a lang="ar" page must link the Arabic font stylesheet /fonts/noto-sans-arabic.css exactly once, found 0',
    ]);
    expect(arabicFontLinkErrors(withHead("ar", LINK + LINK), "/ar/")).toEqual([
      'a lang="ar" page must link the Arabic font stylesheet /fonts/noto-sans-arabic.css exactly once, found 2',
    ]);
  });

  it("passes TR/EN/RU pages without the link and fails them with it or with a font preload", () => {
    for (const lang of ["tr", "en", "ru"]) {
      expect(arabicFontLinkErrors(withHead(lang, ""), `/${lang}/`)).toEqual([]);
      expect(arabicFontLinkErrors(withHead(lang, LINK), `/${lang}/`)).toEqual([
        'a page that is not lang="ar" links the Arabic font stylesheet /fonts/noto-sans-arabic.css',
      ]);
      expect(arabicFontLinkErrors(withHead(lang, `<link rel="preload" as="font" href="/f.woff2" crossorigin>`), `/${lang}/`)).toEqual([
        "the page preloads 1 font(s); no page preloads a font",
      ]);
    }
    // Arabic pages may not preload a font either.
    expect(arabicFontLinkErrors(withHead("ar", `${LINK}<link rel="preload" as="font" href="/fonts/noto-sans-arabic-arabic-400-normal.woff2" crossorigin>`), "/ar/")).toEqual([
      "the page preloads 1 font(s); no page preloads a font",
    ]);
    // An inline lang="ar" element (the switcher's العربية item) does not make the page Arabic.
    expect(arabicFontLinkErrors(withHead("tr", "").replace("<h1>A</h1>", '<h1>A</h1><a lang="ar" dir="rtl">العربية</a>'), "/tr/")).toEqual([]);
  });

  it("names every Arabic font file in a build without Arabic pages, and every missing one in a build with them", () => {
    const all = [...ARABIC_FONT_DIST_FILES];
    expect(arabicFontFileErrors(["tr/index.html", "_astro/a.css"], false)).toEqual([]);
    expect(arabicFontFileErrors(["tr/index.html", ...all, "assets/Noto-Sans-Arabic-x.woff2"], false).map(([f]) => f)).toEqual([
      ...all,
      "assets/Noto-Sans-Arabic-x.woff2",
    ]);
    expect(arabicFontFileErrors(["ar/index.html", ...all], true)).toEqual([]);
    expect(arabicFontFileErrors(["ar/index.html", all[0]!], true).map(([f]) => f)).toEqual(all.slice(1));
  });

  it("checkDist() fails a TR/EN dist that holds the font, naming the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "check-dist-font-"));
    try {
      mkdirSync(join(dir, "en"), { recursive: true });
      mkdirSync(join(dir, "fonts"), { recursive: true });
      writeFileSync(join(dir, "en", "index.html"), withHead("en", ""));
      writeFileSync(join(dir, "fonts", "noto-sans-arabic-arabic-400-normal.woff2"), "font");
      writeFileSync(join(dir, "fonts", "OFL.txt"), "license");
      const failures = checkDist(dir, { enabled: ["en"] }).failures;
      expect(failures.find((f) => f.file === "fonts/OFL.txt")?.errors).toEqual([
        'an Arabic font file or font stylesheet in a build without lang="ar" pages',
      ]);
      expect(failures.find((f) => f.file === "fonts/noto-sans-arabic-arabic-400-normal.woff2")?.errors).toEqual([
        'an Arabic font file or font stylesheet in a build without lang="ar" pages',
      ]);
      expect(failures.find((f) => f.file === "en/index.html")?.errors ?? []).not.toContainEqual(expect.stringMatching(/Arabic font/));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
