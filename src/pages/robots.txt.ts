// robots.txt (Story 1.12): a prerendered static endpoint, so the sitemap address comes from
// siteConfig.siteUrl rather than a hand-written file in public/.
import type { APIRoute } from "astro";
import { absoluteUrl } from "../lib/seo";

export const prerender = true;

export const GET: APIRoute = () =>
  new Response(["User-agent: *", "Allow: /", `Sitemap: ${absoluteUrl("/sitemap-index.xml")}`, ""].join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
