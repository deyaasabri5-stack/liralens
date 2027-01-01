import { vi } from "vitest";

/**
 * site.config.ts with only Turkish and English enabled, for tests that need a known but disabled
 * language or a two-language build. Arabic and Russian are enabled for real since 2027-01-01. Use:
 * `vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());`
 */
export async function twoLocales() {
  const real = await vi.importActual<typeof import("../../site.config")>("../../site.config");
  const enabled = ["tr", "en"] as unknown as typeof real.siteConfig.locales.enabled;
  const siteConfig = { ...real.siteConfig, locales: { ...real.siteConfig.locales, enabled } };
  return { ...real, siteConfig, default: siteConfig, CONFIGURED_LOCALES: ["tr", "en"] as readonly string[] };
}
