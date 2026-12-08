/**
 * The test-only fake consent adapter (Story 8.4, D2). Reachable only in the e2e fixture build
 * (src/lib/consent/registry.ts, `__LL_FIXTURE_ADS__`), so the real build's JS holds none of it.
 *
 * - It loads nothing over the network and uses the built-in banner (src/components/ConsentBanner.astro).
 * - It is armed only when the page has `window.__llFakeConsent === true` (Playwright sets it with
 *   `addInitScript`, tests/e2e/consent.spec.ts). Unarmed it behaves exactly like "none", so the banner
 *   stays out of every other fixture e2e test.
 * - The choice is kept in `localStorage["ll.consent"]` ("granted" / "denied"); it never sets a cookie.
 *   A page closed without a choice stores nothing, so the banner comes back on the next page.
 */
import { createNoneAdapter, type ConsentAdapter, type ConsentState } from "./adapter";

/** The localStorage key holding the fake adapter's stored choice. */
export const FAKE_CONSENT_KEY = "ll.consent";

interface ClickTarget {
  addEventListener(type: "click", listener: () => void): void;
}

/** The built-in banner, as far as the fake adapter needs it. */
export interface FakeBanner {
  hidden: boolean;
  querySelector(selector: string): ClickTarget | null;
}

export interface FakeAdapterEnv {
  /** `window.__llFakeConsent === true`. */
  readonly armed: boolean;
  /** Where the choice is kept (`localStorage`), or null when unavailable. */
  readonly storage: Pick<Storage, "getItem" | "setItem"> | null;
  /** The server-rendered [data-consent-banner], or null. */
  readonly banner: FakeBanner | null;
}

const isChoice = (v: unknown): v is "granted" | "denied" => v === "granted" || v === "denied";

export function createFakeAdapter(env: FakeAdapterEnv): ConsentAdapter {
  if (!env.armed) return createNoneAdapter();
  let current: ConsentState = "not-yet";
  const listeners: ((s: ConsentState) => void)[] = [];
  let wired = false;

  const choose = (s: "granted" | "denied") => {
    current = s;
    try {
      env.storage?.setItem(FAKE_CONSENT_KEY, s);
    } catch {
      // Storage blocked: the choice holds for this page only.
    }
    if (env.banner) env.banner.hidden = true;
    for (const cb of listeners) cb(s);
  };

  return {
    load() {
      try {
        const stored = env.storage?.getItem(FAKE_CONSENT_KEY);
        if (isChoice(stored)) current = stored;
      } catch {
        // Storage blocked: ask again.
      }
      if (env.banner && !wired) {
        wired = true;
        env.banner.querySelector("[data-consent-accept]")?.addEventListener("click", () => choose("granted"));
        env.banner.querySelector("[data-consent-reject]")?.addEventListener("click", () => choose("denied"));
      }
      return Promise.resolve();
    },
    ask() {
      if (current === "not-yet" && env.banner) env.banner.hidden = false;
    },
    state: () => current,
    onChange(cb) {
      listeners.push(cb);
    },
  };
}
