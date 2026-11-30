// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { siteConfig } from "./site.config.ts";

// AD-1: static output, no adapter, no UI framework.
export default defineConfig({
  site: siteConfig.url,
  output: "static",
  trailingSlash: "always",
  build: {
    format: "directory",
    // The CSP allows 'self' only, so styles must ship as files, never inline.
    inlineStylesheets: "never",
  },
  // The CSP allows script-src 'self' only: Astro inlines small processed <script>s below Vite's
  // assetsInlineLimit, so the limit is 0 and every script ships as a file.
  vite: {
    build: { assetsInlineLimit: 0 },
  },
  integrations: [sitemap()],
});
