// @ts-check
import { existsSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { fixtureAds, fixtureDonations, siteConfig } from "./site.config.ts";
import { renderHeaders } from "./src/lib/headers.ts";
import { isSitemapPage } from "./src/lib/seo.ts";
import { dataDir } from "./src/lib/data/load.ts";
import { publishDataFiles } from "./scripts/publish-data.ts";
import { siteContact } from "./src/lib/contact.ts";

// Story 3.1: an empty or "TODO" contact field (site.config.ts) fails every build and dev start, naming
// the field. Marked placeholders pass here; scripts/check-dist.mjs warns and `npm run check:launch` fails.
siteContact();

/** The build output directory: `LL_OUT_DIR` (the e2e fixture build uses dist-fixtures), else dist (also when empty). */
const OUT_DIR = process.env.LL_OUT_DIR || "dist";
const DIST = resolve(fileURLToPath(new URL(".", import.meta.url)), OUT_DIR);

/**
 * Astro writes `src/pages/[lang]/404.astro` to `{lang}/404/index.html` (only the root 404 gets a
 * `404.html` file). Cloudflare's `not_found_handling: "404-page"` looks for `{lang}/404.html`, so
 * this moves each one there before the sitemap is written (Story 1.12).
 * @returns {import("astro").AstroIntegration}
 */
function notFoundPages() {
  return {
    name: "lira-lens:not-found-pages",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const out = fileURLToPath(dir);
        for (const entry of readdirSync(out, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const nested = join(out, entry.name, "404");
          const page = join(nested, "index.html");
          if (!existsSync(page)) continue;
          renameSync(page, join(out, entry.name, "404.html"));
          rmdirSync(nested);
        }
      },
    },
  };
}

/**
 * Publishes data/ (Story 1.13): copies every `*.json` under the data directory (`LL_DATA_DIR`,
 * default `data`) to `{outDir}/data/` with the same subpath (`latest.json`, `meta.json`,
 * `rates/*.json`, `calendar/*.json`). Each file is validated against its AD-14 schema first; an
 * invalid file fails the build, naming it. The bytes are copied unchanged.
 * @returns {import("astro").AstroIntegration}
 */
function publishData() {
  return {
    name: "lira-lens:publish-data",
    hooks: {
      "astro:build:done": ({ dir, logger }) => {
        const src = dataDir();
        const out = join(fileURLToPath(dir), "data");
        const files = publishDataFiles(src, out);
        logger.info(`copied ${files.length} data file(s) from ${src} to ${out}`);
      },
    },
  };
}

/**
 * Writes `{outDir}/_headers` (Story 8.4, D5) from the effective siteConfig: the security headers and
 * the CSP, which allows the consent tool and ad network origins only while `ads` is on. There is no
 * hand-written public/_headers; src/lib/headers.ts is the one source.
 * @returns {import("astro").AstroIntegration}
 */
function securityHeaders() {
  return {
    name: "lira-lens:security-headers",
    hooks: {
      "astro:build:done": ({ dir, logger }) => {
        const file = join(fileURLToPath(dir), "_headers");
        writeFileSync(file, renderHeaders(siteConfig));
        logger.info(`wrote ${file} (ads ${siteConfig.ads ? "on" : "off"})`);
      },
    },
  };
}

/**
 * The built HTML for a page URL (`/x/` → `{outDir}/x/index.html`), or `null`.
 * @param {string} url
 * @returns {string | null}
 */
function builtHtml(url) {
  const { pathname } = new URL(url);
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = join(DIST, decoded, pathname.endsWith("/") ? "index.html" : "");
  return existsSync(file) && statSync(file).isFile() ? readFileSync(file, "utf8") : null;
}

// AD-1: static output, no adapter, no UI framework.
export default defineConfig({
  site: siteConfig.siteUrl,
  output: "static",
  outDir: DIST,
  trailingSlash: "always",
  build: {
    format: "directory",
    // The CSP allows 'self' only, so styles must ship as files, never inline.
    inlineStylesheets: "never",
  },
  // The CSP allows script-src 'self' only: Astro inlines small processed <script>s below Vite's
  // assetsInlineLimit, so the limit is 0 and every script ships as a file.
  vite: {
    // Story 7.2: build constants read by src/i18n/t.ts, true only for effectively enabled locales, so
    // a disabled language's dictionary import tree-shakes out of every bundle (the real TR/EN build
    // ships no AR/RU labels). Outside Vite builds they are undefined and t.ts keeps all four
    // dictionaries: Node scripts never see this config, and Vitest (vitest.config.ts reuses it through
    // getViteConfig) gets none, so unit tests can render AR/RU.
    define: process.env.VITEST
      ? {}
      : {
          __LL_DICT_AR__: JSON.stringify(siteConfig.locales.enabled.includes("ar")),
          __LL_DICT_RU__: JSON.stringify(siteConfig.locales.enabled.includes("ru")),
          // Story 8.3: the donations fixture switch, so the real build's bundles drop the fixture
          // donation URL (site.config.ts reads it; undefined outside Vite builds).
          __LL_FIXTURE_DONATIONS__: JSON.stringify(fixtureDonations() === "on"),
          // Story 8.4: the ads fixture switch, so the real build's bundles drop the fake consent
          // adapter and the `.example` consent and ad origins (site.config.ts, src/lib/consent/registry.ts).
          __LL_FIXTURE_ADS__: JSON.stringify(fixtureAds() === "on"),
          // Story 8.4: the effective ads flag, so with ads off the consent gate's client script
          // (src/components/ConsentGate.astro) folds to nothing: no consent or ad code in any bundle.
          __LL_ADS__: JSON.stringify(siteConfig.ads),
        },
    build: {
      assetsInlineLimit: 0,
      // Story 3.7: src/lib/routes.ts (imported by browser code, e.g. the Events list controller) uses
      // the i18n labels and the validated contact details for `reportErrorHref`. Their modules only
      // run checks at import (key parity, the Zod schema), so a bundle that uses nothing from them may
      // drop them: this keeps Zod and the dictionaries out of pages' initial JS. Any page that calls
      // them still evaluates them (and the build-time checks still run).
      rolldownOptions: {
        treeshake: {
          moduleSideEffects: [{ test: /[\\/]src[\\/](?:lib[\\/]contact|i18n[\\/]t)\.ts$/, sideEffects: false }],
        },
      },
    },
  },
  integrations: [
    notFoundPages(),
    publishData(),
    securityHeaders(),
    // Only enabled-locale Content Pages that are their own canonical and indexable: never `/`, a
    // not-found page, a fallback page or anything outside /{enabled}/ (Story 1.12). It reads each
    // page's built canonical; scripts/check-dist.mjs re-verifies the result.
    sitemap({ filter: (url) => isSitemapPage(url, builtHtml(url)) }),
  ],
});
