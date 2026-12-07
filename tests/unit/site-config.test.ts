import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFIGURED_LOCALES, LOCALE_CODES, siteConfig } from "../../site.config";

describe("site config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("enables only Turkish and English", () => {
    expect(CONFIGURED_LOCALES).toEqual(["tr", "en"]);
    expect(siteConfig.locales.enabled).toEqual(["tr", "en"]);
  });

  it("knows all four locales", () => {
    expect(LOCALE_CODES).toEqual(["tr", "en", "ar", "ru"]);
  });

  it("appends the test-only fixture locales (PUBLIC_LL_FIXTURE_LOCALES) to the effective list, not the configured one", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_LOCALES", "ar, ru,en");
    vi.resetModules();
    const fresh = await import("../../site.config");
    expect(fresh.siteConfig.locales.enabled).toEqual(["tr", "en", "ar", "ru"]);
    expect(fresh.CONFIGURED_LOCALES).toEqual(["tr", "en"]);
  });

  it("keeps ads and donations off", () => {
    expect(siteConfig.ads).toBe(false);
    expect(siteConfig.donations).toBe(false);
  });

  it("uses Umami for analytics", () => {
    expect(siteConfig.analytics).toBe("umami");
  });
});
