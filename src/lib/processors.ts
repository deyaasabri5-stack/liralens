/**
 * The processors (veri işleyen) that handle visitor data for Lira Lens (Story 3.2), listed on the
 * Privacy page (#processors). One entry per service; the role and the countries are UI labels in
 * src/i18n (Privacy.*), written only from the provider's own privacy text, which was read on
 * `sourceAccessed`. Re-read the policy and update the entry (and the Privacy page text) when a
 * provider or its terms change.
 */
import type { MessageKey } from "../i18n/t";

export interface Processor {
  readonly id: string;
  /** The provider's name, as it names itself (not translated). */
  readonly name: string;
  /** i18n key: what the provider does for the site. */
  readonly role: MessageKey;
  /** i18n key: the countries visitor data goes to. */
  readonly countries: MessageKey;
  /** The provider's privacy policy (https). */
  readonly policyUrl: string;
  /** The day the policy was read for this entry (YYYY-MM-DD). */
  readonly sourceAccessed: string;
}

export const PROCESSORS: readonly Processor[] = [
  {
    // Cloudflare privacy policy (effective 2025-11-04): a US company that processes customer
    // end-user data as a processor and stores it primarily in the United States and the EEA.
    id: "cloudflare",
    name: "Cloudflare, Inc.",
    role: "Privacy.cloudflareRole",
    countries: "Privacy.cloudflareCountries",
    policyUrl: "https://www.cloudflare.com/privacypolicy/",
    sourceAccessed: "2026-12-01",
  },
  {
    // Umami privacy policy (2026-10-19): no IP addresses in analytics records; docs FAQ: no cookies;
    // Cloud FAQ: data is stored in the US or the EU, the region chosen when the account is set up.
    id: "umami",
    name: "Umami Cloud",
    role: "Privacy.umamiRole",
    countries: "Privacy.umamiCountries",
    policyUrl: "https://umami.is/privacy",
    sourceAccessed: "2026-12-01",
  },
];
