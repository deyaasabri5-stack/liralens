/**
 * The "Street-rate premiums" list of a Learn Article (Story 6.8), pure so it is unit-tested directly.
 * An Article may declare `streetPremiums` in meta.yaml (never for a currency the registry marks
 * `streetFigures: "never"`; the schema rejects those). The page shows them after the body, before the
 * charts and "Sources": each row is the currency name, the premium over the official rate
 * (`formatLevelPercent`), its date (`formatRateDate`) and the news source as an external citation
 * link, with the same markup as inline citations (src/lib/learn-citations.ts): a new tab, a "↗"
 * hidden from assistive technology and a visually hidden "opens in a new tab".
 * A one-line caveat under the h2 says street rates are unofficial and only an indication.
 * Returns `""` when there is nothing to show.
 */
import { currencyName } from "../i18n/currency-name";
import { formatLevelPercent, formatRateDate } from "../i18n/format";
import { t } from "../i18n/t";
import type { Locale } from "../../site.config";
import type { LearnSource, StreetPremium } from "./content/learn-schemas";
import { escapeHtml } from "./learn-citations";

export function renderStreetPremiums(
  premiums: readonly StreetPremium[] | undefined,
  sources: readonly LearnSource[],
  lang: Locale,
  id: string,
): string {
  if (premiums === undefined || premiums.length === 0) return "";
  const rows = premiums.map((p) => {
    const source = sources.find((s) => s.id === p.sourceId);
    // The schema guarantees the source; a missing one fails the build rather than render a bare figure.
    if (source === undefined) throw new Error(`streetPremiums: source "${p.sourceId}" is not listed`);
    const text = t(lang, "Learn.streetPremiumRow", {
      currency: currencyName(p.currency, lang),
      premium: formatLevelPercent(p.premium, lang),
      date: formatRateDate(p.date, lang),
    });
    const link =
      `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer" class="cite">${escapeHtml(source.title)}` +
      `<span aria-hidden="true" class="cite__mark">↗</span><span class="visually-hidden"> (${escapeHtml(t(lang, "Learn.opensNewTab"))})</span></a>`;
    return (
      `<li class="learn-premiums__item" data-premium-currency="${escapeHtml(p.currency)}">` +
      `${escapeHtml(text)} ${escapeHtml(t(lang, "Learn.streetPremiumSource"))} ${link}</li>`
    );
  });
  return (
    `<section class="learn-article__premiums" aria-labelledby="${escapeHtml(id)}" data-learn-premiums>` +
    `<h2 class="learn-article__sources-title" id="${escapeHtml(id)}">${escapeHtml(t(lang, "Learn.streetPremiums"))}</h2>` +
    `<p class="learn-premiums__caveat">${escapeHtml(t(lang, "Learn.streetPremiumsCaveat"))}</p>` +
    `<ul class="learn-premiums">${rows.join("")}</ul></section>`
  );
}
