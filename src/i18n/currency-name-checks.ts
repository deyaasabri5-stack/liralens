/**
 * Currency-name checks (Story 7.1), run by scripts/check-currency-names.ts in `npm run lint` and
 * `npm run build`. Pure: the caller passes the parsed src/i18n/currency-names.json, the parsed
 * src/i18n/currency-names-review.json, the registry codes and the enabled locales.
 *
 * - Every registry code has a non-empty (not blank) `native`, `tr`, `en`, `ar` and `ru` name.
 * - Neither file lists a code that is not in the registry.
 * - The review record is `{ "ar": { [code]: reviewedName }, "ru": { ... } }`: for each registry code
 *   whose name in that language is Language-Reviewed, the exact text that was reviewed. TR/EN names
 *   are not tracked (accepted in Epic 1).
 * - Only for `ar`/`ru` when that language is enabled: every registry code is in its reviewed record
 *   with the current name text (editing a reviewed name un-reviews it), so unreviewed names block
 *   enabling the language, not the TR/EN build.
 *
 * Plain, erasable TypeScript only: the check script loads this file with Node's type stripping.
 */

/** The name fields every registry code needs. */
export const NAME_FIELDS = ["native", "tr", "en", "ar", "ru"] as const;

/** The languages whose names carry a Language-Reviewed record. */
export const REVIEWED_LANGS = ["ar", "ru"] as const;

const NAMES_FILE = "src/i18n/currency-names.json";
const REVIEW_FILE = "src/i18n/currency-names-review.json";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Every problem with the currency names and their review record, one string each (empty when all
 * is well). A missing name is reported as `CODE.field`, e.g. `USD.ar: missing name (…)`.
 */
export function currencyNameErrors(
  names: unknown,
  review: unknown,
  codes: readonly string[],
  enabled: readonly string[],
): string[] {
  const errors: string[] = [];
  const known = new Set(codes);

  if (!isRecord(names)) {
    errors.push(`${NAMES_FILE}: not an object of currency codes`);
  } else {
    for (const code of codes) {
      const entry = names[code];
      for (const field of NAME_FIELDS) {
        const name = isRecord(entry) ? entry[field] : undefined;
        if (typeof name !== "string" || name.trim() === "") errors.push(`${code}.${field}: missing name (${NAMES_FILE})`);
      }
    }
    for (const code of Object.keys(names)) {
      if (!known.has(code)) errors.push(`${code}: listed in ${NAMES_FILE} but not a registry code (src/lib/currencies.ts)`);
    }
  }

  const reviewed = new Map<string, Record<string, unknown>>();
  if (!isRecord(review)) {
    errors.push(`${REVIEW_FILE}: not an object { "ar": {...}, "ru": {...} }`);
  } else {
    for (const key of Object.keys(review)) {
      if (!(REVIEWED_LANGS as readonly string[]).includes(key)) errors.push(`${REVIEW_FILE}: unexpected key "${key}" (only ${REVIEWED_LANGS.join(", ")})`);
    }
    for (const lang of REVIEWED_LANGS) {
      const record = review[lang];
      if (!isRecord(record) || !Object.values(record).every((v) => typeof v === "string")) {
        errors.push(`${REVIEW_FILE}: "${lang}" must be an object of currency code → reviewed name text`);
        continue;
      }
      reviewed.set(lang, record);
      for (const code of Object.keys(record)) {
        if (!known.has(code)) errors.push(`${REVIEW_FILE}: ${lang} lists ${code}, which is not a registry code (src/lib/currencies.ts)`);
      }
    }
  }

  for (const lang of REVIEWED_LANGS) {
    if (!enabled.includes(lang)) continue;
    const record = reviewed.get(lang);
    if (record === undefined) continue; // the shape error above already fails the check
    for (const code of codes) {
      if (!Object.hasOwn(record, code)) {
        errors.push(`${code}.${lang}: name is not Language-Reviewed (${REVIEW_FILE}), but ${lang} is enabled in site.config.ts`);
        continue;
      }
      const entry = isRecord(names) ? names[code] : undefined;
      const current = isRecord(entry) ? entry[lang] : undefined;
      if (typeof current === "string" && current.trim() !== "" && record[code] !== current) {
        errors.push(`${code}.${lang}: name changed since its Language-Review (${NAMES_FILE} no longer matches ${REVIEW_FILE}), but ${lang} is enabled in site.config.ts`);
      }
    }
  }
  return errors;
}
