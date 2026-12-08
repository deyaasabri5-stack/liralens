import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, describe, expect, it, vi } from "vitest";

// Render tests for the consent gate's markup (Story 8.4, D3/D4). The ads flag is read from
// site.config.ts when the component modules load, so each case re-imports them after stubbing
// PUBLIC_LL_FIXTURE_ADS.

async function renderBody(lang: string, adsOn: boolean): Promise<string> {
  if (adsOn) vi.stubEnv("PUBLIC_LL_FIXTURE_ADS", "on");
  vi.resetModules();
  const { default: ThirdPartyScripts } = await import("../../src/components/ThirdPartyScripts.astro");
  const container = await AstroContainer.create();
  return container.renderToString(ThirdPartyScripts, { props: { part: "body", lang } });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const dict = (lang: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../../src/i18n/${lang}.json`, import.meta.url), "utf8"));

describe("ThirdPartyScripts part=body", () => {
  it("renders nothing at all while ads are off: no markup, no script, no origin", async () => {
    expect((await renderBody("en", false)).trim()).toBe("");
  });

  it("the head part never renders the consent gate", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_ADS", "on");
    vi.resetModules();
    const { default: ThirdPartyScripts } = await import("../../src/components/ThirdPartyScripts.astro");
    const container = await AstroContainer.create();
    expect(await container.renderToString(ThirdPartyScripts, { props: {} })).not.toContain("data-consent-banner");
  });

  it.each([
    ["tr", "Reklam çerezleri", "Reklamlar yüklenmeden ve çerez kullanılmadan önce iznini istiyoruz.", "Kabul et", "Reddet"],
    ["en", "Advertising cookies", "We ask before any ad loads or uses cookies.", "Accept", "Reject"],
    ["ar", dict("ar")["Consent.title"], dict("ar")["Consent.body"], dict("ar")["Consent.accept"], dict("ar")["Consent.reject"]],
    ["ru", dict("ru")["Consent.title"], dict("ru")["Consent.body"], dict("ru")["Consent.accept"], dict("ru")["Consent.reject"]],
  ])("with ads on renders the hidden, labelled banner with two equal buttons (%s)", async (lang, title, body, accept, reject) => {
    const html = await renderBody(lang, true);
    expect(html).toMatch(/<section class="consent-banner" data-consent-banner aria-labelledby="consent-banner-title" hidden>/);
    expect(html).toContain(`<h2 class="consent-banner__title" id="consent-banner-title">${title}</h2>`);
    expect(html).toContain(`<p class="consent-banner__body">${body}</p>`);
    expect(html).toContain(`<button type="button" class="consent-banner__button" data-consent-accept>${accept}</button>`);
    expect(html).toContain(`<button type="button" class="consent-banner__button" data-consent-reject>${reject}</button>`);
    // Never takes focus, and no ad script or iframe in the markup.
    expect(html).not.toMatch(/autofocus|tabindex|<iframe|ads\.example/);
    // The banner is the last element.
    expect(html.trim()).toMatch(/<\/section>$/);
  });
});

describe("Consent.* dictionary keys", () => {
  it.each(["tr", "en", "ar", "ru"])("%s: has every Consent.* key, and no unused Consent.label", (lang) => {
    const d = dict(lang);
    for (const key of ["Consent.title", "Consent.body", "Consent.accept", "Consent.reject"]) expect(d[key], key).toBeTruthy();
    expect(d["Consent.label"]).toBeUndefined();
  });
});
