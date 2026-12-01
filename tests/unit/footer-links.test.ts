import { describe, expect, it } from "vitest";
import { FOOTER_LINKS, FOOTER_ORDER, footerLinks } from "../../src/lib/footer-links";
import { TRUST_PAGE_IDS } from "../../src/lib/content/page-items";

// Story 3.1: the footer links, in their final order, only for published pages.

describe("footer links", () => {
  it("has the final order Sources & Method, About, Privacy, Terms", () => {
    expect(FOOTER_ORDER).toEqual(["sources", "about", "privacy", "terms"]);
  });

  it("has an entry only for built trust pages", () => {
    expect(Object.keys(FOOTER_LINKS)).toEqual(["sources", "about", "privacy", "terms"]);
    for (const def of Object.values(FOOTER_LINKS)) expect(TRUST_PAGE_IDS).toContain(def.page);
  });

  it("shows Sources & Method, About, Privacy, then Terms, each only while it is published for the locale", () => {
    expect(footerLinks("tr", () => true)).toEqual([
      { id: "sources", labelKey: "Footer.sources", href: "/tr/sources/" },
      { id: "about", labelKey: "Footer.about", href: "/tr/about/" },
      { id: "privacy", labelKey: "Footer.privacy", href: "/tr/privacy/" },
      { id: "terms", labelKey: "Footer.terms", href: "/tr/terms/" },
    ]);
    expect(footerLinks("en", (page) => page !== "privacy")).toEqual([
      { id: "sources", labelKey: "Footer.sources", href: "/en/sources/" },
      { id: "about", labelKey: "Footer.about", href: "/en/about/" },
      { id: "terms", labelKey: "Footer.terms", href: "/en/terms/" },
    ]);
    expect(footerLinks("en", (page) => page === "privacy")).toEqual([
      { id: "privacy", labelKey: "Footer.privacy", href: "/en/privacy/" },
    ]);
    expect(footerLinks("en", (page) => page === "about")).toEqual([{ id: "about", labelKey: "Footer.about", href: "/en/about/" }]);
    expect(footerLinks("en", (page) => page === "sources")).toEqual([
      { id: "sources", labelKey: "Footer.sources", href: "/en/sources/" },
    ]);
    expect(footerLinks("en", () => false)).toEqual([]);
  });

  it("never links a donation page", () => {
    expect(FOOTER_ORDER.join(" ")).not.toMatch(/don|bağış/i);
  });
});
