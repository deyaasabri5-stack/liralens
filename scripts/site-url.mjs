// The site origin rules (Story 8.1, AD-21). Pure helpers shared by scripts/lint.mjs (shape check and
// the hard-coded-domain scan) and scripts/check-launch.ts (placeholder check). Plain JS, so it
// needs no build step (the lint itself still relies on Node's type stripping to load site.config.ts).
//
// - `siteUrl` in site.config.ts is the one public origin: `https:`, a host, no credentials, path,
//   query, fragment or trailing slash.
// - No tracked file other than site.config.ts, src/lib/headers.ts (the generator of the built
//   `_headers` file, Story 8.4), wrangler.jsonc (a custom-domain route)
//   and the documentation (docs/**, any README.md at any depth) may name that host or any
//   `*.workers.dev` address. Tests build origins from
//   `siteConfig.siteUrl` or use a neutral fixture origin such as `https://site.test`.
// - A reserved or temporary host is a placeholder: it builds, but `npm run check:launch` fails.

/**
 * Shape problems of a `siteUrl` value; empty when it is a bare `https://host` origin.
 * @param {unknown} url
 * @returns {string[]}
 */
export function siteUrlShapeProblems(url) {
  if (typeof url !== "string" || url === "") return ["siteUrl must be a non-empty string"];
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return [`siteUrl ${JSON.stringify(url)} is not a valid URL`];
  }
  const problems = [];
  if (parsed.protocol !== "https:") problems.push(`siteUrl ${JSON.stringify(url)} must use https:`);
  if (parsed.username !== "" || parsed.password !== "") problems.push(`siteUrl ${JSON.stringify(url)} must not hold credentials`);
  if (parsed.search !== "" || url.includes("?")) problems.push(`siteUrl ${JSON.stringify(url)} must not have a query`);
  if (parsed.hash !== "" || url.includes("#")) problems.push(`siteUrl ${JSON.stringify(url)} must not have a fragment`);
  if (parsed.pathname !== "/" || /^[a-z]+:\/\/[^/?#]*\/.*$/i.test(url)) {
    problems.push(`siteUrl ${JSON.stringify(url)} must be an origin only: no path and no trailing slash`);
  }
  if (parsed.port !== "") problems.push(`siteUrl ${JSON.stringify(url)} must not name a port`);
  if (parsed.hostname.endsWith(".")) problems.push(`siteUrl ${JSON.stringify(url)} must not end the host with a dot`);
  if (problems.length === 0 && url !== parsed.origin) {
    problems.push(`siteUrl ${JSON.stringify(url)} must be written exactly as its origin ${JSON.stringify(parsed.origin)} (lowercase host)`);
  }
  return problems;
}

const RESERVED_TLDS = ["example", "invalid", "test", "localhost"];
const RESERVED_DOMAINS = ["example.com", "example.net", "example.org", "workers.dev"];

/**
 * True when `host` is a placeholder: a reserved TLD (.example, .invalid, .test, .localhost), an
 * example.com/net/org name, a temporary `*.workers.dev` address, a host containing "placeholder",
 * or an IP literal (IPv4, or IPv6 in brackets).
 * @param {string} host
 */
export function isPlaceholderHost(host) {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (h.includes("placeholder")) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h) || h.startsWith("[") || h.includes(":")) return true;
  const labels = h.split(".");
  if (RESERVED_TLDS.includes(labels[labels.length - 1] ?? "")) return true;
  return RESERVED_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`));
}

/**
 * Launch-blocking problems with `siteUrl`: its shape, then whether it is still a placeholder.
 * Empty when the site may launch on it.
 * @param {unknown} url
 * @returns {string[]}
 */
export function siteUrlLaunchProblems(url) {
  const shape = siteUrlShapeProblems(url);
  if (shape.length > 0) return shape.map((p) => `site.config.ts ${p}`);
  const host = new URL(/** @type {string} */ (url)).hostname;
  return isPlaceholderHost(host)
    ? [`site.config.ts siteUrl is a placeholder (${host}): set the real production origin (docs/launch/checklist.md)`]
    : [];
}

/**
 * True when `relPath` (repository-relative, "/" separators) may name the site host or a
 * `*.workers.dev` address: site.config.ts, src/lib/headers.ts, wrangler.jsonc and documentation
 * (docs/**, any README.md at any depth).
 * @param {string} relPath
 */
export function isDomainScanAllowed(relPath) {
  return (
    relPath === "site.config.ts" ||
    relPath === "src/lib/headers.ts" ||
    relPath === "wrangler.jsonc" ||
    relPath.startsWith("docs/") ||
    relPath === "README.md" ||
    relPath.endsWith("/README.md")
  );
}

/**
 * True when `relPath` is skipped by the scan altogether: dependencies, build output, lockfiles,
 * secrets and binaries.
 * @param {string} relPath
 */
export function isDomainScanSkipped(relPath) {
  const parts = relPath.split("/");
  const name = parts.pop() ?? "";
  // Directory segments only: build folders are `dist` or `dist-<name>` (dist-fixtures), never a file.
  if (parts.some((p) => p === "node_modules" || /^dist(-[\w-]+)?$/.test(p) || p === ".astro" || p === ".wrangler" || p === ".git")) {
    return true;
  }
  if (name === ".env" || /(^|-)lock\.(json|ya?ml)$|\.lock$|^package-lock\.json$/.test(name)) return true;
  return /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|eot|pdf|zip|gz|br|mp4|webm)$/i.test(name);
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A host with at least one label in front of `workers.dev`, e.g. a `pr-<n>` preview host (also regex-escaped). */
const WORKERS_DEV = /(?<![\w-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\?\.)+workers\\?\.dev(?![\w-])/gi;

/**
 * `[index, message]` for every hard-coded site host or `*.workers.dev` address in `text`.
 * @param {string} text
 * @param {string} siteHost the host of `siteConfig.siteUrl`
 * @returns {Array<[number, string]>}
 */
export function hardCodedDomainHits(text, siteHost) {
  const hits = [];
  if (siteHost) {
    // Subdomains (www.) count too, and so does a regex-escaped host (`host\\.tld` in a regex literal).
    const host = siteHost.split(".").map(escapeRe).join(String.raw`\\?\.`);
    // Not followed by another label either: siteHost `x.com` does not hit `x.com.tr`.
    const re = new RegExp(`(?<![\\w-])${host}(?![\\w-]|\\\\?\\.[a-z0-9])`, "gi");
    for (const m of text.matchAll(re)) {
      hits.push([m.index, `hard-coded site host "${m[0]}"; use siteConfig.siteUrl (site.config.ts)`]);
    }
  }
  for (const m of text.matchAll(WORKERS_DEV)) {
    if (siteHost && m[0].replace(/\\/g, "").toLowerCase() === siteHost.toLowerCase()) continue; // already reported
    hits.push([m.index, `hard-coded workers.dev address "${m[0]}"; use siteConfig.siteUrl or a neutral fixture origin (https://site.test)`]);
  }
  return hits.sort((a, b) => a[0] - b[0]);
}
