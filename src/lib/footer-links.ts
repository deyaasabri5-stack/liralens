/**
 * The footer links (Story 3.1, Epic 3): Sources & Method, About & contact, Privacy, Terms, in that
 * order, on every page. Each trust page story adds its entry to `FOOTER_LINKS` once its page exists,
 * and a link shows for a locale only while that page is published (natively or through the
 * fallback) for it, so a footer link is never dead. scripts/check-dist.mjs re-checks the built
 * footers against its copy of `FOOTER_ORDER` (kept equal by a unit test).
 */
import type { Locale } from "../../site.config";
import type { MessageKey } from "../i18n/t";
import { aboutPath, privacyPath, sourcesPath, termsPath } from "./routes";
import type { TrustPageId } from "./content/page-items";

/** The final order of the footer links. */
export const FOOTER_ORDER = ["sources", "about", "privacy", "terms"] as const;
export type FooterLinkId = (typeof FOOTER_ORDER)[number];

interface FooterLinkDef {
  /** The trust page (src/content/pages/{page}/) the link goes to. */
  readonly page: TrustPageId;
  /** i18n key of the visible label. */
  readonly labelKey: MessageKey;
  readonly path: (lang: Locale) => string;
}

/** The links whose page is built: every one in FOOTER_ORDER since Sources & Method (Story 3.4). */
export const FOOTER_LINKS: Readonly<Partial<Record<FooterLinkId, FooterLinkDef>>> = {
  sources: { page: "sources", labelKey: "Footer.sources", path: sourcesPath },
  about: { page: "about", labelKey: "Footer.about", path: aboutPath },
  privacy: { page: "privacy", labelKey: "Footer.privacy", path: privacyPath },
  terms: { page: "terms", labelKey: "Footer.terms", path: termsPath },
};

export interface FooterLink {
  readonly id: FooterLinkId;
  readonly labelKey: MessageKey;
  readonly href: string;
}

/**
 * The footer links for `lang`, in `FOOTER_ORDER`: only built pages that `isPublished(page)` says
 * resolve for `lang`.
 */
export function footerLinks(lang: Locale, isPublished: (page: TrustPageId) => boolean): FooterLink[] {
  return FOOTER_ORDER.flatMap((id) => {
    const def = FOOTER_LINKS[id];
    if (!def || !isPublished(def.page)) return [];
    return [{ id, labelKey: def.labelKey, href: def.path(lang) }];
  });
}
