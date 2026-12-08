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

  it("keeps analytics off until the Umami LIVE STEP, with a placeholder website id (Story 8.2, D1)", () => {
    expect(siteConfig.analytics).toBe("none");
    expect(siteConfig.umami.origin).toBe("https://cloud.umami.is");
    expect(siteConfig.umami.websiteId).toBe("00000000-0000-0000-0000-000000000000");
  });

  it("turns analytics on with the test-only PUBLIC_LL_FIXTURE_ANALYTICS=umami (Story 8.2, D2)", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_ANALYTICS", "umami");
    vi.resetModules();
    const fresh = await import("../../site.config");
    expect(fresh.siteConfig.analytics).toBe("umami");
    expect(fresh.FIXTURE_ANALYTICS_ENV).toBe("PUBLIC_LL_FIXTURE_ANALYTICS");
  });

  it("ignores any other PUBLIC_LL_FIXTURE_ANALYTICS value", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_ANALYTICS", "plausible");
    vi.resetModules();
    const fresh = await import("../../site.config");
    expect(fresh.siteConfig.analytics).toBe("none");
  });
});
