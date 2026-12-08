import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AD_SLOT_POSITIONS, isAdSlotName } from "../../src/lib/ad-slots";

// Render tests for AdSlot.astro (Story 8.3, D3/D4). The ads flag is read from site.config.ts when the
// component module loads, so each case re-imports it after stubbing PUBLIC_LL_FIXTURE_ADS.

async function render(props: Record<string, unknown>, adsOn: boolean): Promise<string> {
  if (adsOn) vi.stubEnv("PUBLIC_LL_FIXTURE_ADS", "on");
  vi.resetModules();
  const { default: AdSlot } = await import("../../src/components/AdSlot.astro");
  const container = await AstroContainer.create();
  return container.renderToString(AdSlot, { props });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("AD_SLOT_POSITIONS", () => {
  it("is the fixed list of named positions", () => {
    expect(AD_SLOT_POSITIONS).toEqual(["home-after-teasers", "learn-after-body"]);
    expect(isAdSlotName("home-after-teasers")).toBe(true);
    expect(isAdSlotName("sidebar")).toBe(false);
    expect(isAdSlotName(undefined)).toBe(false);
  });
});

describe("AdSlot", () => {
  it("renders nothing at all while ads are off", async () => {
    expect((await render({ lang: "en", name: "home-after-teasers" }, false)).trim()).toBe("");
  });

  it.each([
    ["tr", "Reklam", "Reklam"],
    ["en", "Advertisement", "Ad"],
    ["ar", "إعلان", "إعلان"],
    ["ru", "Реклама", "Реклама"],
  ])("with ads on renders the labelled aside, caption and empty reserved body (%s)", async (lang, label, caption) => {
    const html = await render({ lang, name: "learn-after-body" }, true);
    expect(html).toContain(`<aside class="ad-slot" data-ad-slot="learn-after-body" aria-label="${label}">`);
    expect(html).toContain(`<p class="ad-slot__caption">${caption}</p>`);
    expect(html).toMatch(/<div class="ad-slot__body" data-ad-slot-body><\/div>/);
    expect(html).not.toMatch(/<script|<iframe|autoplay/);
  });

  it("throws on a name that is not a named position, with ads on or off", async () => {
    await expect(render({ lang: "en", name: "sidebar" }, true)).rejects.toThrow(/not a named Ad slot position/);
    await expect(render({ lang: "en", name: "sidebar" }, false)).rejects.toThrow(/not a named Ad slot position/);
  });
});
