/**
 * The consent gate (Story 8.4, D3): the only code that may create an ad or consent-tool script
 * (`npm run lint` rejects `llAdNetwork` and `adNetwork.scriptUrl` outside src/lib/consent/).
 * src/components/ConsentGate.astro runs it, and only while site.config.ts `ads` is on.
 *
 * - It calls `adapter.load()`, then reads `state()`; on "not-yet" it calls `ask()`.
 * - Only on "granted" does it inject one `<script async src={adNetwork.scriptUrl}>` (at most once, and
 *   only for an `https:` address). When that script has loaded it calls
 *   `window.llAdNetwork?.fill(body, name)` for each `[data-ad-slot-body]` whose parent `[data-ad-slot]`
 *   is a named position (src/lib/ad-slots.ts AD_SLOT_POSITIONS): never any other element.
 * - On "denied" or "not-yet" nothing loads. A failing `load()` counts as "not-yet" (fail closed).
 * - While the banner is visible, `--consent-reserve` on <html> holds its height, so the page can
 *   scroll clear of it (src/styles/global.css); it goes back to 0px when the banner hides.
 */
import { siteConfig } from "../../../site.config";
import { isAdSlotName, type AdSlotName } from "../ad-slots";
import type { ConsentAdapter, ConsentState } from "./adapter";
import { adapterFor } from "./registry";

/** What the gate does to the page, injectable for tests. */
export interface GateEnv {
  readonly adapter: ConsentAdapter;
  readonly scriptUrl: string;
  /** Appends `<script async src={url}>`, calling `onload` once it has loaded. */
  injectScript(url: string, onload: () => void): void;
  /** Hands each named Ad slot body to the ad network. */
  fillSlots(): void;
  /** Updates `--consent-reserve` from the banner's visibility and height. */
  syncReserve?(): void;
}

/** Whether `url` is an absolute `https:` address. */
export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/** Runs the gate once. Resolves after the first state has been acted on. Never throws. */
export async function runConsentGate(env: GateEnv): Promise<void> {
  let injected = false;
  const act = (state: ConsentState) => {
    env.syncReserve?.();
    if (state !== "granted" || injected || !isHttpsUrl(env.scriptUrl)) return;
    injected = true;
    env.injectScript(env.scriptUrl, () => env.fillSlots());
  };
  try {
    env.adapter.onChange(act);
    await env.adapter.load();
    if (env.adapter.state() === "not-yet") env.adapter.ask();
    act(env.adapter.state());
  } catch {
    // A broken consent tool never loads ads.
    env.syncReserve?.();
  }
}

/** The ad network's page API, defined by its script. */
interface AdNetwork {
  fill?: (body: Element, name: AdSlotName) => unknown;
}

/** Each named Ad slot body on `doc` with its slot name. */
export function namedSlotBodies(doc: Pick<Document, "querySelectorAll">): { body: Element; name: AdSlotName }[] {
  const out: { body: Element; name: AdSlotName }[] = [];
  for (const body of doc.querySelectorAll("[data-ad-slot-body]")) {
    const name = body.parentElement?.getAttribute("data-ad-slot");
    if (isAdSlotName(name)) out.push({ body, name });
  }
  return out;
}

/** The browser environment of the gate. */
function browserEnv(win: Window & { llAdNetwork?: AdNetwork }, doc: Document): GateEnv {
  const banner = doc.querySelector<HTMLElement>("[data-consent-banner]");
  const root = doc.documentElement;
  const syncReserve = () => {
    const height = banner && !banner.hidden ? banner.getBoundingClientRect().height : 0;
    root.style.setProperty("--consent-reserve", `${Math.ceil(height)}px`);
  };
  if (banner && typeof ResizeObserver === "function") new ResizeObserver(syncReserve).observe(banner);
  return {
    adapter: adapterFor(siteConfig.consentTool.adapter, { win, doc }),
    scriptUrl: siteConfig.adNetwork.scriptUrl,
    injectScript(url, onload) {
      const script = doc.createElement("script");
      script.async = true;
      script.src = url;
      script.addEventListener("load", onload, { once: true });
      doc.head.append(script);
    },
    fillSlots() {
      const fill = win.llAdNetwork?.fill;
      if (typeof fill !== "function") return;
      for (const { body, name } of namedSlotBodies(doc)) {
        try {
          fill.call(win.llAdNetwork, body, name);
        } catch {
          // One failing slot never breaks the page.
        }
      }
    },
    syncReserve,
  };
}

/** Starts the gate on the current page. */
export function startConsentGate(): void {
  void runConsentGate(browserEnv(window, document));
}
