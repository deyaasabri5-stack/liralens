/**
 * Site-wide switches (AD-7, AD-11).
 * This is the single place that decides which optional features and locales are live.
 */

/** Every language the site knows (Story 7.2); only `siteConfig.locales.enabled` produces pages. */
export const LOCALE_CODES = ["tr", "en", "ar", "ru"] as const;

/** A language the site knows, enabled or not. */
export type Locale = (typeof LOCALE_CODES)[number];

/**
 * The test-only fixture switch (Story 7.2, D3): a comma list such as `ar,ru`, set only in
 * playwright.config.ts `FIXTURE_ENV`. Those locales are appended to the effective enabled list, so
 * the fixture build has AR/RU pages while the real build does not. scripts/check-locales.ts fails
 * `npm run lint` and `npm run build` whenever it is set.
 */
export const FIXTURE_LOCALES_ENV = "PUBLIC_LL_FIXTURE_LOCALES";

/**
 * The raw fixture switch value, read the same way everywhere: Vite (Astro render, client bundles,
 * Vitest) replaces `import.meta.env.PUBLIC_LL_FIXTURE_LOCALES` statically; plain Node scripts have
 * no `import.meta.env` and read `process.env`. No `process` reference runs in the browser.
 */
function fixtureLocalesRaw(): string {
  // Written out in full: Vite only replaces the literal `import.meta.env.PUBLIC_…` expression.
  const viteValue: unknown = import.meta.env !== undefined ? import.meta.env.PUBLIC_LL_FIXTURE_LOCALES : undefined;
  if (typeof viteValue === "string" && viteValue !== "") return viteValue;
  if (typeof process !== "undefined" && process.env !== undefined) return process.env.PUBLIC_LL_FIXTURE_LOCALES ?? "";
  return "";
}

/** Parses a comma list of locale codes: trimmed, empty entries dropped. */
export function parseLocaleList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((code) => code.trim())
    .filter((code) => code !== "");
}

/** The fixture locales from `PUBLIC_LL_FIXTURE_LOCALES`; empty in every real build. */
export function fixtureLocales(): string[] {
  return parseLocaleList(fixtureLocalesRaw());
}

/**
 * The test-only analytics switch (Story 8.2, D2): `umami` turns analytics on in the e2e fixture
 * build only (playwright.config.ts `FIXTURE_ENV`), so the beacon markup and `track()` are tested while
 * the real config keeps `analytics: "none"`. scripts/check-locales.ts fails `npm run lint` and
 * `npm run build` whenever it is set.
 */
export const FIXTURE_ANALYTICS_ENV = "PUBLIC_LL_FIXTURE_ANALYTICS";

/** The raw analytics fixture switch, read like `fixtureLocalesRaw()`; empty in every real build. */
export function fixtureAnalytics(): string {
  // Written out in full: Vite only replaces the literal `import.meta.env.PUBLIC_…` expression.
  const viteValue: unknown = import.meta.env !== undefined ? import.meta.env.PUBLIC_LL_FIXTURE_ANALYTICS : undefined;
  if (typeof viteValue === "string" && viteValue !== "") return viteValue.trim();
  if (typeof process !== "undefined" && process.env !== undefined) return (process.env.PUBLIC_LL_FIXTURE_ANALYTICS ?? "").trim();
  return "";
}

/**
 * The test-only monetization switches (Story 8.3, D1): `on` turns on only its own flag in the
 * exported `siteConfig`, in the e2e fixture build only (playwright.config.ts `FIXTURE_ENV`), so the
 * Ad slot and the donation link are tested while the real config keeps both off.
 * scripts/check-locales.ts fails `npm run lint` and `npm run build` whenever either is set.
 */
export const FIXTURE_ADS_ENV = "PUBLIC_LL_FIXTURE_ADS";
export const FIXTURE_DONATIONS_ENV = "PUBLIC_LL_FIXTURE_DONATIONS";

/** The fake donation address the fixture build uses (a reserved TLD: never a real provider). */
export const FIXTURE_DONATION_URL = "https://donate.example/lira-lens";

/**
 * The consent adapters the gate knows (Story 8.4, D1/D2): a closed list. `"none"` fails closed (never
 * asks, never grants, loads nothing); `"fake"` is test-only (src/lib/consent/fake.ts, reachable only in
 * the e2e fixture build). A real certified IAB TCF + KVKK consent tool gets its own name here, and an
 * adapter in src/lib/consent/registry.ts, as a monetization-gate LIVE STEP (docs/launch/checklist.md).
 */
export const CONSENT_ADAPTER_NAMES = ["none", "fake"] as const;

/** A consent adapter name (src/lib/consent/registry.ts). */
export type ConsentAdapterName = (typeof CONSENT_ADAPTER_NAMES)[number];

/** The consent tool settings: which adapter, and the origins its scripts, frames and requests use. */
export interface ConsentToolConfig {
  readonly adapter: ConsentAdapterName;
  readonly origins: readonly string[];
}

/** The ad network settings: its one loader script, and the origins its scripts, frames and requests use. */
export interface AdNetworkConfig {
  readonly scriptUrl: string;
  readonly origins: readonly string[];
}

/**
 * The fixture build's consent tool and ad network (Story 8.4, D1): the test-only fake adapter and a
 * stub ad script on reserved `.example` hosts, which never resolve (playwright.config.ts) and are never
 * a real vendor. Used only while `PUBLIC_LL_FIXTURE_ADS=on`.
 */
export const FIXTURE_CONSENT_TOOL: ConsentToolConfig = { adapter: "fake", origins: ["https://consent.example"] };
export const FIXTURE_AD_NETWORK: AdNetworkConfig = { scriptUrl: "https://ads.example/ad.js", origins: ["https://ads.example"] };

/** The raw ads fixture switch, read like `fixtureAnalytics()`; empty in every real build. */
export function fixtureAds(): string {
  // Written out in full: Vite only replaces the literal `import.meta.env.PUBLIC_…` expression.
  const viteValue: unknown = import.meta.env !== undefined ? import.meta.env.PUBLIC_LL_FIXTURE_ADS : undefined;
  if (typeof viteValue === "string" && viteValue !== "") return viteValue.trim();
  if (typeof process !== "undefined" && process.env !== undefined) return (process.env.PUBLIC_LL_FIXTURE_ADS ?? "").trim();
  return "";
}

/** The raw donations fixture switch, read like `fixtureAnalytics()`; empty in every real build. */
export function fixtureDonations(): string {
  // Written out in full: Vite only replaces the literal `import.meta.env.PUBLIC_…` expression.
  const viteValue: unknown = import.meta.env !== undefined ? import.meta.env.PUBLIC_LL_FIXTURE_DONATIONS : undefined;
  if (typeof viteValue === "string" && viteValue !== "") return viteValue.trim();
  if (typeof process !== "undefined" && process.env !== undefined) return (process.env.PUBLIC_LL_FIXTURE_DONATIONS ?? "").trim();
  return "";
}

const config = {
  /**
   * The site's one public origin (Story 8.1, AD-21): canonicals, hreflang, og:url, the sitemap and
   * robots.txt all derive from it. `https:`, lowercase host only: no port, path, query or trailing
   * slash. Only this file, src/lib/headers.ts (the `_headers` generator), wrangler.jsonc and the docs (docs/**, README.md) may
   * name this host or a `*.workers.dev` address: `npm run lint` enforces both (scripts/site-url.mjs). The value below is a reserved-TLD placeholder until the domain is
   * registered; `npm run check:launch` fails while it is one (docs/launch/checklist.md).
   */
  siteUrl: "https://liralens.com",
  /**
   * Monetization (Story 8.3, PRD §7.2): both stay off at launch. Turning either on needs the ticked
   * "Monetization gate passed (PRD §7.2)" item in docs/launch/checklist.md: scripts/check-monetization.ts
   * fails `npm run lint` and `npm run build` otherwise. `ads` shows the <AdSlot> positions
   * (src/lib/ad-slots.ts); no ad script loads before Story 8.4's consent gate. `donations` shows the
   * footer donation link to `donationUrl`, which must then be a non-empty `https:` address. The e2e
   * fixture build turns them on with `PUBLIC_LL_FIXTURE_ADS=on` / `PUBLIC_LL_FIXTURE_DONATIONS=on`.
   * Story 8.4: with `ads` on, no ad script loads until the visitor grants consent through the consent
   * gate (src/components/ConsentGate.astro, src/lib/consent/), and the generated `_headers` CSP
   * (src/lib/headers.ts) then allows the `consentTool` and `adNetwork` origins below.
   */
  ads: false,
  donations: false,
  donationUrl: "",
  /**
   * The consent tool (Story 8.4, D1). `"none"` fails closed: no banner, no grant, no ad. Choosing,
   * contracting (an 18+ account holder) and wiring a certified IAB TCF + KVKK consent tool, with its
   * registry adapter and origins, is a monetization-gate LIVE STEP (docs/launch/checklist.md); no
   * vendor is chosen here. scripts/check-monetization.ts fails while `ads` is on with "none" or "fake".
   */
  consentTool: { adapter: "none", origins: [] },
  /**
   * The ad network (Story 8.4, D1): its loader script (`https:`, its origin listed in `origins`) is
   * injected only by src/lib/consent/gate.ts after a "granted" answer. Choosing and contracting the ad
   * network and filling in these values is a monetization-gate LIVE STEP; no network is chosen here.
   */
  adNetwork: { scriptUrl: "", origins: [] },
  /**
   * Cookieless analytics (Story 8.2). Off (`"none"`) until the owner's LIVE STEP creates the Umami
   * Cloud website (an 18+ account holder, NFR-L2), sets the real `umami.websiteId` and switches this
   * to `"umami"`; `npm run check:launch` fails until then (docs/launch/checklist.md, NFR-L8). The
   * e2e fixture build turns it on with `PUBLIC_LL_FIXTURE_ANALYTICS=umami`.
   */
  analytics: "none",
  /**
   * The Umami Cloud beacon (Story 8.2): loaded only through src/components/ThirdPartyScripts.astro,
   * and the only third-party origin the generated `_headers` CSP allows while ads are off (src/lib/headers.ts). The all-zero id is a placeholder.
   */
  umami: {
    origin: "https://cloud.umami.is",
    websiteId: "00000000-0000-0000-0000-000000000000",
  },
  locales: {
    enabled: ["tr", "en", "ar", "ru"],
    default: "tr",
  },
  /**
   * The owner's contact details (Story 3.1, Law 5651 Art. 3), shown on About & İletişim (#contact),
   * the footer and later Privacy. Validated by src/lib/contact.ts: an empty field or "TODO" fails the
   * build. The values below are clearly marked placeholders: they print a build warning and fail
   * `npm run check:launch` until the owner fills in the real details (Epic 8 checklist).
   */
  contact: {
    name: "[PLACEHOLDER] Owner's full name",
    residence: "[PLACEHOLDER] Place of residence (city), Türkiye",
    email: "iletisim@placeholder.invalid",
    phone: "[PLACEHOLDER] Phone number",
    hosting: {
      name: "Cloudflare, Inc.",
      address: "101 Townsend St, San Francisco, CA 94107, USA",
    },
  },
} as const satisfies {
  siteUrl: string;
  ads: boolean;
  donations: boolean;
  donationUrl: string;
  consentTool: ConsentToolConfig;
  adNetwork: AdNetworkConfig;
  analytics: "umami" | "none";
  umami: { origin: string; websiteId: string };
  locales: { enabled: readonly string[]; default: string };
  contact: {
    name: string;
    residence: string;
    email: string;
    phone: string;
    hosting: { name: string; address: string };
  };
};

/**
 * The languages switched on in this file, before any fixture switch. A language goes here only after
 * its UI file is Language-Reviewed (src/i18n/ui-review.json); scripts/check-locales.ts enforces it.
 */
export const CONFIGURED_LOCALES: readonly string[] = config.locales.enabled;

/**
 * The analytics setting written in this file, before the test-only fixture switch (Story 8.2): what
 * `npm run check:launch` judges, so `PUBLIC_LL_FIXTURE_ANALYTICS` can never hide "analytics off".
 */
export const CONFIGURED_ANALYTICS: "umami" | "none" = config.analytics;

/**
 * The monetization settings written in this file, before the test-only fixture switches (Story 8.3):
 * what scripts/check-monetization.ts judges, so a fixture switch can never stand in for the gate.
 */
export const CONFIGURED_ADS: boolean = config.ads;
export const CONFIGURED_DONATIONS: boolean = config.donations;
export const CONFIGURED_DONATION_URL: string = config.donationUrl;
/** The consent tool and ad network written in this file, before the fixture switch (Story 8.4, D1). */
export const CONFIGURED_CONSENT_TOOL: ConsentToolConfig = config.consentTool;
export const CONFIGURED_AD_NETWORK: AdNetworkConfig = config.adNetwork;

// Build constant from astro.config.mjs `vite.define` (Story 8.4), like __LL_FIXTURE_DONATIONS__ below:
// the real build's bundles fold the fixture branch away, so they never carry the fake adapter or the
// `.example` consent and ad origins. Undefined in Node scripts and Vitest, which read the switch.
declare const __LL_FIXTURE_ADS__: boolean | undefined;
const adsFixtureOn = typeof __LL_FIXTURE_ADS__ === "undefined" ? fixtureAds() === "on" : __LL_FIXTURE_ADS__;
// Build constant from astro.config.mjs `vite.define` (like `__LL_DICT_AR__` in src/i18n/t.ts): in a
// Vite build it is the switch's value, so the real build's client bundles fold the fixture branch away
// and never carry FIXTURE_DONATION_URL. Undefined in Node scripts and Vitest, which read the switch.
declare const __LL_FIXTURE_DONATIONS__: boolean | undefined;
const donationsFixtureOn =
  typeof __LL_FIXTURE_DONATIONS__ === "undefined" ? fixtureDonations() === "on" : __LL_FIXTURE_DONATIONS__;

/** Configured locales followed by the fixture locales, without duplicates. */
function effectiveLocales(): readonly Locale[] {
  const out: string[] = [];
  for (const code of [...CONFIGURED_LOCALES, ...fixtureLocales()]) if (!out.includes(code)) out.push(code);
  // Unknown codes are kept so the locale table (src/i18n/locales.ts) and the gate name them.
  return out as Locale[];
}

/**
 * The site switches. `locales.enabled` is the effective list: `CONFIGURED_LOCALES` plus, in the
 * e2e fixture build only, `PUBLIC_LL_FIXTURE_LOCALES`. Likewise `analytics`, `ads`, `donations` and
 * `donationUrl` follow their fixture switches there (Stories 8.2, 8.3), and `PUBLIC_LL_FIXTURE_ADS=on`
 * also sets the fake `consentTool` and `adNetwork` (Story 8.4).
 */
export const siteConfig = {
  ...config,
  analytics: (fixtureAnalytics() === "umami" ? "umami" : config.analytics) as "umami" | "none",
  ads: adsFixtureOn ? true : CONFIGURED_ADS,
  consentTool: adsFixtureOn ? FIXTURE_CONSENT_TOOL : CONFIGURED_CONSENT_TOOL,
  adNetwork: adsFixtureOn ? FIXTURE_AD_NETWORK : CONFIGURED_AD_NETWORK,
  donations: donationsFixtureOn ? true : CONFIGURED_DONATIONS,
  donationUrl: donationsFixtureOn ? FIXTURE_DONATION_URL : CONFIGURED_DONATION_URL,
  locales: { ...config.locales, enabled: effectiveLocales() as readonly Locale[] },
} as const;

export default siteConfig;
