import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";

describe("site config", () => {
  it("enables only Turkish and English", () => {
    expect(siteConfig.locales.enabled).toEqual(["tr", "en"]);
  });

  it("keeps ads and donations off", () => {
    expect(siteConfig.ads).toBe(false);
    expect(siteConfig.donations).toBe(false);
  });

  it("uses Umami for analytics", () => {
    expect(siteConfig.analytics).toBe("umami");
  });
});
