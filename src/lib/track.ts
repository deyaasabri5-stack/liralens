/**
 * The one analytics helper (Story 8.2, NFR-7). Every Umami call in the site goes through `track()`:
 * `npm run lint` (scripts/lint.mjs rule 10) fails on `umami.track`, `window.umami` or
 * `globalThis.umami` anywhere else in src/ or scripts/.
 *
 * - The event list is closed: `chart_view`, `event_open`, `outlook_view`, `language_switch`. Any
 *   other name is a type error, and is ignored at run time. Never scroll, hover, crosshair or typing.
 * - Props are only `{ pair?, lang }`; any other key is dropped.
 * - No config import (D4): it fires only when the beacon (src/components/ThirdPartyScripts.astro) is
 *   on the page, `window.umami.track` is a function and `location.hostname` is in the beacon tag's
 *   `data-domains` list, so local, preview and workers.dev visits never send. With analytics off the
 *   page has no beacon, so every call is a no-op. Nothing here ever throws.
 * - `language_switch` relies on the Umami tracker's own `keepalive` fetch to survive the navigation
 *   (D6): the click is never delayed or prevented.
 *
 * `trackChartInView(root, pair?)` (D7): called after each successful chart draw; fires `chart_view`
 * once per chart root per page load, the first time the root intersects the viewport after a draw.
 */

export const TRACK_EVENTS = ["chart_view", "event_open", "outlook_view", "language_switch"] as const;

export type TrackEvent = (typeof TRACK_EVENTS)[number];

export interface TrackProps {
  pair?: string;
  lang: string;
}

type Tracker = { track?: unknown };

/** The production hosts named by the beacon tag's `data-domains`, lowercased. */
function beaconDomains(doc: Document | undefined): string[] {
  const beacon = doc?.querySelector?.("script[data-website-id][data-domains]");
  const raw = beacon?.getAttribute("data-domains") ?? "";
  return raw
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter((d) => d !== "");
}

/** Sends one anonymous event, or does nothing (analytics off, beacon missing, wrong host). Never throws. */
export function track(name: TrackEvent, props: TrackProps): void {
  try {
    if (!(TRACK_EVENTS as readonly string[]).includes(name)) return;
    const g = globalThis as { umami?: Tracker; location?: Location; document?: Document };
    const umami = g.umami;
    if (umami === undefined || umami === null || typeof umami.track !== "function") return;
    const host = (g.location?.hostname ?? "").toLowerCase();
    if (host === "" || !beaconDomains(g.document).includes(host)) return;
    const data: TrackProps = { lang: String(props?.lang ?? "") };
    if (typeof props?.pair === "string" && props.pair !== "") data.pair = props.pair;
    (umami.track as (event: string, payload: TrackProps) => unknown).call(umami, name, data);
  } catch {
    // Analytics must never break the page.
  }
}

const seen = new WeakSet<Element>();

/**
 * `chart_view` for `root` once it intersects the viewport (rootMargin 0), at most once per root per
 * page load. Call after each successful draw: later calls for the same root do nothing. Without
 * IntersectionObserver nothing is sent. `lang` is the page's `<html lang>`; `pair` only for FX charts.
 */
export function trackChartInView(root: Element, pair?: string): void {
  try {
    if (seen.has(root)) return;
    seen.add(root);
    if (typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const lang = root.ownerDocument?.documentElement?.lang ?? "";
      track("chart_view", pair ? { pair, lang } : { lang });
    });
    io.observe(root);
  } catch {
    // Analytics must never break the page.
  }
}
