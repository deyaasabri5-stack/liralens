/**
 * View logic for the Sources & Method "Editorial rules" and "Corrections" sections (Story 3.6,
 * FR-10, FR-11, FR-12, FR-12a, FR-40). Pure: constants in, display text out.
 *
 * The reviewed prose (src/content/fixed/sources-editorial/ and sources-corrections/{lang}.md) holds
 * no numbers: `{markerTargetDays}` is filled from MARKER_TARGET_DAYS (the same constant the pipeline's
 * marker alerts use) and `{noExplanation}` and `{causeUnclear}` with the site's own labels (Chart.noExplanation,
 * Events.causeUnclear), in the language the prose is
 * shown in. `{reportError}` (Story 3.7) is the "Report an error" link's own label (ReportError.label).
 * Anything else in braces fails the build.
 */
import type { Locale } from "../../site.config";
import { formatWholeNumber } from "../i18n/format";
import { t } from "../i18n/t";
import { MARKER_TARGET_DAYS } from "./data/constants";
import { fillPlaceholders } from "./fill-placeholders";

/** Every placeholder the editorial and corrections prose may use. */
export const EDITORIAL_PLACEHOLDERS = ["markerTargetDays", "noExplanation", "causeUnclear", "reportError"] as const;
export type EditorialPlaceholder = (typeof EDITORIAL_PLACEHOLDERS)[number];

/** The value of every placeholder in `lang` (the language the prose is shown in). */
export function editorialVars(lang: Locale): Record<EditorialPlaceholder, string> {
  return {
    markerTargetDays: formatWholeNumber(MARKER_TARGET_DAYS, lang),
    noExplanation: t(lang, "Chart.noExplanation"),
    causeUnclear: t(lang, "Events.causeUnclear"),
    reportError: t(lang, "ReportError.label"),
  };
}

/**
 * The rendered prose `html` of fixed text `id` shown in `lang`, with its placeholders filled. Throws,
 * naming the file, on an unknown placeholder or a leftover brace.
 */
export function editorialHtml(id: "sources-editorial" | "sources-corrections", html: string, lang: Locale): string {
  return fillPlaceholders(html, editorialVars(lang), `src/content/fixed/${id}/${lang}.md`);
}
