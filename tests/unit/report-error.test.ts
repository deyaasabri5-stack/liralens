import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { siteConfig, type Locale } from "../../site.config";
import { decodeEntities } from "../../scripts/check-dist.mjs";
import { REPORT_ERROR_SELECTOR } from "../../src/lib/event-sheet";
import { reportErrorHref } from "../../src/lib/routes";
import { absoluteUrl } from "../../src/lib/seo";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

/** The public origin (site.config.ts): the build and checkDist use it. */
const SITE = siteConfig.siteUrl;

// Story 3.7 (FR-40): reportErrorHref and the ReportErrorLink component.

const { default: ReportErrorLink } = await import("../../src/components/ReportErrorLink.astro");

const EMAIL = siteConfig.contact.email;
const contact = siteConfig.contact as { email: string };

afterEach(() => {
  contact.email = EMAIL;
});

/** The parts of a mailto: href, decoded. */
function parse(href: string): { to: string; subject: string; body: string; raw: string } {
  const m = /^mailto:([^?]+)\?subject=([^&]*)&body=([^&]*)$/.exec(href);
  if (!m) throw new Error(`not a report mailto: ${href}`);
  return { to: m[1]!, subject: decodeURIComponent(m[2]!), body: decodeURIComponent(m[3]!), raw: href };
}

describe("reportErrorHref() (Story 3.7)", () => {
  it("EN: the configured address, the subject and the page address, %20 never +", () => {
    const url = absoluteUrl("/en/currency/usd/");
    const href = reportErrorHref("en", url);
    expect(href).toBe(`mailto:${EMAIL}?subject=Error%20report&body=Page%3A%20${encodeURIComponent(url)}`);
    expect(href.slice(href.indexOf("?"))).not.toContain("+");
    expect(parse(href)).toMatchObject({ to: EMAIL, subject: "Error report", body: `Page: ${url}` });
  });

  it("TR: the Turkish subject and body; non-ASCII in the address decodes back exactly", () => {
    const url = `${SITE}/tr/events/kış-şoku-ı/`;
    const href = reportErrorHref("tr", url);
    expect(href).toContain("?subject=Hata%20bildirimi&body=Sayfa%3A%20https%3A%2F%2F");
    expect(href).not.toMatch(/[ışİ ]/);
    expect(parse(href)).toMatchObject({ subject: "Hata bildirimi", body: `Sayfa: ${url}` });
  });

  it("a query string is kept, its ?, & and = encoded inside the body", () => {
    const url = `${SITE}/en/currency/usd/?event=2023-06-x&a=b`;
    const href = reportErrorHref("en", url);
    const body = href.split("&body=")[1]!;
    expect(body).not.toMatch(/[?&=]/);
    expect(body).toContain("%3Fevent%3D2023-06-x%26a%3Db");
    expect(parse(href).body).toBe(`Page: ${url}`);
  });

  it("throws for a relative or non-http(s) address, and for a disabled locale", () => {
    expect(() => reportErrorHref("en", "/en/currency/usd/")).toThrow("not an absolute URL");
    expect(() => reportErrorHref("en", "ftp://site.test/en/")).toThrow("not an http(s) URL");
    expect(() => reportErrorHref("en", "mailto:a@b.org")).toThrow("not an http(s) URL");
    expect(() => reportErrorHref("ar" as Locale, absoluteUrl("/en/"))).toThrow();
  });

  it("follows site.config.ts contact.email with no other edit", () => {
    contact.email = "errors@changed.example.org";
    expect(parse(reportErrorHref("en", absoluteUrl("/en/"))).to).toBe("errors@changed.example.org");
  });
});

describe("ReportErrorLink.astro (Story 3.7)", () => {
  let container: AstroContainer;
  beforeAll(async () => {
    container = await AstroContainer.create();
  });
  const render = (lang: Locale, pageUrl: string) =>
    container.renderToString(ReportErrorLink, { props: { lang, pageUrl }, request: new Request(`http://localhost/${lang}/`) });

  for (const [lang, label, body] of [
    ["en", "Report an error", "Page: "],
    ["tr", "Hata bildir", "Sayfa: "],
  ] as const) {
    it(`${lang}: one plain link in p.report-error with the label and the page address`, async () => {
      const url = absoluteUrl(`/${lang}/events/2023-06-x/`);
      const html = await render(lang, url);
      expect(html).toMatch(/^<p class="report-error">\s*<a [^>]*data-report-error[^>]*>[^<]+<\/a>\s*<\/p>$/);
      expect(html.match(/<a /g)).toHaveLength(1);
      expect(html).not.toContain("data-footer-email");
      expect(html).not.toContain("<script");
      const a = /<a ([^>]*)>([^<]+)<\/a>/.exec(html)!;
      expect(a[2]).toBe(label);
      const href = decodeEntities(/href="([^"]*)"/.exec(a[1]!)![1]!);
      expect(href).toBe(reportErrorHref(lang, url));
      expect(parse(href).body).toBe(`${body}${url}`);
      // The Event sheet copies exactly this paragraph (src/lib/event-sheet.ts).
      expect(REPORT_ERROR_SELECTOR).toBe("p.report-error");
    });
  }

  it("uses the changed contact address", async () => {
    contact.email = "errors@changed.example.org";
    const html = await render("en", absoluteUrl("/en/"));
    expect(html).toContain('href="mailto:errors@changed.example.org?');
  });
});
