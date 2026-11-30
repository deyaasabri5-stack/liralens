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
} as const satisfies {
  url: string;
  ads: boolean;
  donations: boolean;
  analytics: "umami" | "none";
  locales: { enabled: readonly string[]; default: string };
};

export type Locale = (typeof siteConfig.locales.enabled)[number];

export default siteConfig;
