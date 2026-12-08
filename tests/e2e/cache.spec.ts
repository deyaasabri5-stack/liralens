import { expect, test } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Story 8.6 (D2–D4): the Cache-Control rules of the generated _headers (src/lib/headers.ts), served by
// `wrangler dev` from the real dist/ (playwright.config.ts WRANGLER_PORT), which applies `_headers`
// as Cloudflare does. The live CDN caching is a LIVE STEP (docs/launch/checklist.md, "Performance
// budget audit (Story 8.6)").

/** `wrangler dev` serving the real dist/ (playwright.config.ts WRANGLER_PORT). */
const WRANGLER_ORIGIN = "http://127.0.0.1:8788";
const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));

/** Every file under `dir`, dist-relative with "/" separators ([] when there is no such folder). */
function filesUnder(dir: string): string[] {
  const full = join(DIST, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(DIST.length).split("\\").join("/"));
}

test.describe("Cache-Control through wrangler dev (real build)", () => {
  test("a real /_astro/ script and stylesheet are immutable for a year", async ({ request }) => {
    const astro = filesUnder("_astro");
    const picks = [astro.find((f) => f.endsWith(".js")), astro.find((f) => f.endsWith(".css"))];
    expect(picks.every((f) => f !== undefined), "run `npm run build` first").toBe(true);
    for (const file of picks) {
      const response = await request.get(`${WRANGLER_ORIGIN}/${file}`);
      expect(response.status(), file).toBe(200);
      expect(response.headers()["cache-control"], file).toBe("public, max-age=31536000, immutable");
    }
  });

  test("HTML is never immutable: /en/ and the root keep the revalidating default", async ({ request }) => {
    for (const path of ["/en/", "/tr/", "/"]) {
      const response = await request.get(`${WRANGLER_ORIGIN}${path}`, { maxRedirects: 0 });
      expect(response.status(), path).toBeLessThan(400);
      const value = response.headers()["cache-control"] ?? "";
      expect(value, path).not.toMatch(/immutable/);
      expect(value, path).not.toMatch(/max-age=(?!0\b)\d+/);
    }
  });

  test("a /data/ file is cached 5 minutes and must revalidate", async ({ request }) => {
    // The real build publishes the calendar files today.
    const data = filesUnder("data");
    expect(data.length, "dist/data/ has at least one file").toBeGreaterThan(0);
    for (const file of data.slice(0, 1)) {
      const response = await request.get(`${WRANGLER_ORIGIN}/${file}`);
      expect(response.status(), file).toBe(200);
      expect(response.headers()["cache-control"], file).toBe("public, max-age=300, must-revalidate");
    }
  });
});
