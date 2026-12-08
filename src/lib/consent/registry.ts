/**
 * Consent adapter name → adapter (Story 8.4, D2). The names are site.config.ts CONSENT_ADAPTER_NAMES.
 * Any name it does not know, and `"fake"` outside the e2e fixture build, gives the fail-closed
 * `"none"` adapter. A real certified consent tool's adapter is added here as a monetization-gate
 * LIVE STEP (docs/launch/checklist.md).
 */
import { fixtureAds, type ConsentAdapterName } from "../../../site.config";
import { createNoneAdapter, type ConsentAdapter } from "./adapter";
import { createFakeAdapter, type FakeBanner } from "./fake";

// Build constant from astro.config.mjs `vite.define`: true only in the fixture build, so the real
// build folds the fake branch (and the whole fake.ts module) away. Undefined in Vitest, which reads
// the switch.
declare const __LL_FIXTURE_ADS__: boolean | undefined;
const FAKE_REACHABLE = typeof __LL_FIXTURE_ADS__ === "undefined" ? fixtureAds() === "on" : __LL_FIXTURE_ADS__;

/** What an adapter may read from the page. */
export interface AdapterPage {
  readonly win: { readonly __llFakeConsent?: unknown; readonly localStorage?: Storage };
  readonly doc: { querySelector(selector: string): unknown };
}

/** The adapter for `name` on `page`. */
export function adapterFor(name: ConsentAdapterName | string, page: AdapterPage): ConsentAdapter {
  if (FAKE_REACHABLE && name === "fake") {
    let storage: Storage | null = null;
    try {
      storage = page.win.localStorage ?? null;
    } catch {
      storage = null;
    }
    return createFakeAdapter({
      armed: page.win.__llFakeConsent === true,
      storage,
      banner: (page.doc.querySelector("[data-consent-banner]") as FakeBanner | null) ?? null,
    });
  }
  return createNoneAdapter();
}
