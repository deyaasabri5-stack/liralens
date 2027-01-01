/**
 * The security policy of every page. GitHub Pages serves the site and cannot send custom headers, so each
 * page carries the CSP and the referrer policy as `<meta>` tags (`metaContentSecurityPolicy`, Base.astro).
 * nosniff, the cache rules and `frame-ancestors` exist only where `_headers` is read (Cloudflare).
 *
 * The Cloudflare `_headers` file (Story 8.4, D5), generated from site.config.ts at the end of every
 * build (astro.config.mjs writes `{outDir}/_headers`). There is no hand-written public/_headers.
 *
 * - The `/*` block: the CSP, nosniff and no-referrer. The CSP allows 'self' plus the Umami origin in
 *   `script-src` and `connect-src` (Story 8.2).
 * - With `ads` on, the consent tool's and the ad network's origins are appended to `script-src`,
 *   `connect-src` and `img-src`, and a `frame-src` with 'self' and those origins is added. Nothing
 *   else changes. With `ads` off the output is the former public/_headers plus the cache blocks below.
 * - The cache blocks (Story 8.6, D2–D4): hashed `/_astro/*` files are immutable for a year; `/data/*`
 *   is cached 5 minutes (well inside the 2-hour freshness target); the unhashed `/fonts/*` files are
 *   cached one week, not immutable, so a replaced font is stale for at most a week. HTML gets no
 *   Cache-Control: it keeps Cloudflare's static-assets default (revalidate every load). Never put a
 *   Cache-Control on `/*`: Cloudflare joins the values of every matching rule with commas.
 * - The workers.dev block (Story 8.1): production `lira-lens.<account>` and `pr-<n>` preview hosts are
 *   not the real site, so they send `X-Robots-Tag: noindex`.
 *
 * This file and site.config.ts are the only code files allowed to name a `*.workers.dev` address
 * (scripts/site-url.mjs). Plain, erasable TypeScript only: astro.config.mjs and Node scripts load it
 * with Node's type stripping.
 */

/** The site.config.ts settings the headers depend on. */
export interface HeadersConfig {
  readonly ads: boolean;
  readonly umami: { readonly origin: string };
  readonly consentTool: { readonly origins: readonly string[] };
  readonly adNetwork: { readonly origins: readonly string[] };
}

/**
 * Whether `value` is a bare `https://host[:port]` origin, exactly as the URL parser writes it, so it
 * can go into a CSP source list without widening it (`*`, `'unsafe-inline'`) or injecting a
 * directive (`;`, spaces) or a path.
 */
export function isBareHttpsOrigin(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value;
  } catch {
    return false;
  }
}

/**
 * The extra origins ads bring (ad network first, then the consent tool), without duplicates. Throws
 * on any value that is not a bare `https:` origin, so the build fails closed.
 */
export function adOrigins(config: HeadersConfig): string[] {
  if (!config.ads) return [];
  const out: string[] = [];
  for (const origin of [...config.adNetwork.origins, ...config.consentTool.origins]) {
    if (!isBareHttpsOrigin(origin)) {
      throw new Error(`_headers: ${JSON.stringify(origin)} in consentTool.origins or adNetwork.origins is not a bare https://host[:port] origin`);
    }
    if (!out.includes(origin)) out.push(origin);
  }
  return out;
}

/** The Content-Security-Policy value for `config`. */
export function contentSecurityPolicy(config: HeadersConfig): string {
  const umami = config.umami.origin;
  const ads = adOrigins(config);
  const extra = ads.length > 0 ? ` ${ads.join(" ")}` : "";
  const directives = [
    "default-src 'self'",
    `script-src 'self' ${umami}${extra}`,
    "style-src 'self'",
    `img-src 'self'${extra}`,
    "font-src 'self'",
    `connect-src 'self' ${umami}${extra}`,
    ...(ads.length > 0 ? [`frame-src 'self'${extra}`] : []),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return directives.join("; ");
}

/** The directives a browser ignores in a `<meta>` policy, so they are left out of it (HTML standard). */
const HEADER_ONLY_DIRECTIVES = ["frame-ancestors"];

/**
 * The CSP for the `<meta http-equiv>` tag every page carries (Base.astro): GitHub Pages cannot send
 * headers, so this is the policy there. Without `frame-ancestors` (only a header can forbid framing).
 */
export function metaContentSecurityPolicy(config: HeadersConfig): string {
  return contentSecurityPolicy(config)
    .split("; ")
    .filter((d) => !HEADER_ONLY_DIRECTIVES.includes(d.split(" ")[0]!))
    .join("; ");
}

/** The Cache-Control rules (Story 8.6, D2–D4), as [path pattern, value] pairs. */
export const CACHE_RULES: readonly (readonly [string, string])[] = [
  ["/_astro/*", "public, max-age=31536000, immutable"],
  ["/data/*", "public, max-age=300, must-revalidate"],
  ["/fonts/*", "public, max-age=604800"],
];

/** The whole `_headers` file for `config`. */
export function renderHeaders(config: HeadersConfig): string {
  return [
    "/*",
    `  Content-Security-Policy: ${contentSecurityPolicy(config)}`,
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: no-referrer",
    "",
    "# Story 8.6: cache rules. HTML has none (Cloudflare revalidates it on every load); /* never gets one,",
    "# because Cloudflare joins the values of every matching rule.",
    ...CACHE_RULES.flatMap(([pattern, value]) => [pattern, `  Cache-Control: ${value}`, ""]),
    "# Story 8.1: workers.dev hosts (production lira-lens.<account> and pr-<n> previews) are not the real site,",
    "# so they ask not to be indexed. The custom domain matches no rule below and sends no X-Robots-Tag.",
    "https://:a.:b.workers.dev/*",
    "  X-Robots-Tag: noindex",
    "",
  ].join("\n");
}
