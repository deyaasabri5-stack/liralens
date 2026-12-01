/**
 * Site-wide switches (AD-7, AD-11).
 * This is the single place that decides which optional features and locales are live.
 */
export const siteConfig = {
  /** Public origin used for the sitemap and, later, canonical URLs. */
  url: "https://lira-lens.workers.dev",
  ads: false,
  donations: false,
  analytics: "umami",
  locales: {
    enabled: ["tr", "en"],
    default: "tr",
  },
  /**
   * The owner's contact details (Story 3.1, Law 5651 Art. 3), shown on About & İletişim (#contact),
   * the footer and later Privacy. Validated by src/lib/contact.ts: an empty field or "TODO" fails the
   * build. The values below are clearly marked placeholders: they print a build warning and fail
   * `npm run check:launch` until the owner fills in the real details (Epic 8 checklist).
   */
  contact: {
    name: "[PLACEHOLDER] Owner's full name",
    residence: "[PLACEHOLDER] Place of residence (city), Türkiye",
    email: "iletisim@placeholder.invalid",
    phone: "[PLACEHOLDER] Phone number",
    hosting: {
      name: "Cloudflare, Inc.",
      address: "101 Townsend St, San Francisco, CA 94107, USA",
    },
  },
} as const satisfies {
  url: string;
  ads: boolean;
  donations: boolean;
  analytics: "umami" | "none";
  locales: { enabled: readonly string[]; default: string };
  contact: {
    name: string;
    residence: string;
    email: string;
    phone: string;
    hosting: { name: string; address: string };
  };
};

export type Locale = (typeof siteConfig.locales.enabled)[number];

export default siteConfig;
