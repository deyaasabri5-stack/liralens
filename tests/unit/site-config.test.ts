import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFIGURED_ADS, CONFIGURED_DONATION_URL, CONFIGURED_DONATIONS, CONFIGURED_LOCALES, LOCALE_CODES, siteConfig } from "../../site.config";

describe("site config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("enables only Turkish and English", () => {
    expect(CONFIGURED_LOCALES).toEqual(["tr", "en", "ar", "ru"]);
    expect(siteConfig.locales.enabled).toEqual(["tr", "en", "ar", "ru"]);
  });

  it("knows all four locales", () => {
    expect(LOCALE_CODES).toEqual(["tr", "en", "ar", "ru"]);
  });

  it("appends the test-only fixture locales (PUBLIC_LL_FIXTURE_LOCALES) to the effective list, not the configured one", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_LOCALES", "ar, ru,en");
    vi.resetModules();
    const fresh = await import("../../site.config");
    expect(fresh.siteConfig.locales.enabled).toEqual(["tr", "en", "ar", "ru"]);
    expect(fresh.CONFIGURED_LOCALES).toEqual(["tr", "en", "ar", "ru"]);
  });

  it("keeps ads and donations off", () => {
    expect(siteConfig.ads).toBe(false);
    expect(siteConfig.donations).toBe(false);
    expect(siteConfig.donationUrl).toBe("");
    expect(CONFIGURED_ADS).toBe(false);
    expect(CONFIGURED_DONATIONS).toBe(false);
    expect(CONFIGURED_DONATION_URL).toBe("");
  });

  it("turns on only ads with the test-only PUBLIC_LL_FIXTURE_ADS=on (Story 8.3, D1)", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_ADS", "on");
    vi.resetModules();
    const fresh = await import("../../site.config");
    expect(fresh.siteConfig.ads).toBe(true);
    expect(fresh.siteConfig.donations).toBe(false);
    expect(fresh.siteConfig.donationUrl).toBe("");
    expect(fresh.CONFIGURED_ADS).toBe(false);
  });

  it("turns on only donations, with the fake reserved-TLD URL, with PUBLIC_LL_FIXTURE_DONATIONS=on (Story 8.3, D1)", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_DONATIONS", "on");
    vi.resetModules();
    const fresh = await import("../../site.config");
    expect(fresh.siteConfig.donations).toBe(true);
    expect(fresh.siteConfig.donationUrl).toBe("https://donate.example/lira-lens");
    expect(fresh.siteConfig.ads).toBe(false);
    expect(fresh.CONFIGURED_DONATIONS).toBe(false);
    expect(fresh.CONFIGURED_DONATION_URL).toBe("");
  });

  it("keeps the consent tool and ad network at their fail-closed defaults (Story 8.4, D1)", async () => {
    const { CONFIGURED_CONSENT_TOOL, CONFIGURED_AD_NETWORK, CONSENT_ADAPTER_NAMES } = await import("../../site.config");
    expect(CONSENT_ADAPTER_NAMES).toEqual(["none", "fake"]);
    expect(siteConfig.consentTool).toEqual({ adapter: "none", origins: [] });
    expect(siteConfig.adNetwork).toEqual({ scriptUrl: "", origins: [] });
    expect(CONFIGURED_CONSENT_TOOL).toEqual({ adapter: "none", origins: [] });
    expect(CONFIGURED_AD_NETWORK).toEqual({ scriptUrl: "", origins: [] });
  });

  it("PUBLIC_LL_FIXTURE_ADS=on also sets the fake adapter and the .example consent and ad origins (Story 8.4, D1)", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_ADS", "on");
    vi.resetModules();
    const fresh = await import("../../site.config");
    expect(fresh.siteConfig.consentTool).toEqual({ adapter: "fake", origins: ["https://consent.example"] });
    expect(fresh.siteConfig.adNetwork).toEqual({ scriptUrl: "https://ads.example/ad.js", origins: ["https://ads.example"] });
    expect(fresh.CONFIGURED_CONSENT_TOOL).toEqual({ adapter: "none", origins: [] });
    expect(fresh.CONFIGURED_AD_NETWORK).toEqual({ scriptUrl: "", origins: [] });
  });

  it("ignores any other monetization switch value", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_ADS", "yes");
    vi.stubEnv("PUBLIC_LL_FIXTURE_DONATIONS", "true");
    vi.resetModules();
    const fresh = await import("../../site.config");
    expect(fresh.siteConfig.ads).toBe(false);
    expect(fresh.siteConfig.donations).toBe(false);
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
