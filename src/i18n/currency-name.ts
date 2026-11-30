/**
 * Currency names (AD-15): the only reader of src/i18n/currency-names.json. A name is looked up by
 * registry code and by field: a language code (`tr`, `en`, `ar`, `ru`) or `native` (the name in the
 * currency's own language, tagged by `Currency.nativeLang` in src/lib/currencies.ts).
 */
import names from "./currency-names.json";
import type { LocaleCode } from "./locales";

export type NameField = LocaleCode | "native";

const TABLE = names as Readonly<Record<string, Readonly<Record<NameField, string>> | undefined>>;

/** The name of `code` in `field`; throws for a code or field with no name. */
export function currencyName(code: string, field: NameField): string {
  const name = TABLE[code]?.[field];
  if (name === undefined || name === "") throw new Error(`No ${field} name for currency ${JSON.stringify(code)} (src/i18n/currency-names.json)`);
  return name;
}
