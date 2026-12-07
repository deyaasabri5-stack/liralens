/**
 * The ways into the Outlook (Story 5.8): the Home link, the "See the outlook" row on Currency pages
 * with an Outlook, the pointer line on every other Currency page and the Outlook page's "See the full
 * history" row. Which pairs have an Outlook comes only from the registry `outlook` flag
 * (`outlookCodes()`), and every link is shown only while `outlookPagesBuilt(lang)` holds, so the
 * links never point at a page that was not built.
 */
import { formatListParts } from "../i18n/format";
import { t } from "../i18n/t";
import type { Locale } from "../../site.config";
import { BASKET_CODE } from "./currencies";
import { getFixedText } from "./content/fixed";
import { outlookCodes } from "./outlook-method-view";
import { outlookPath } from "./routes";

/**
 * Whether `lang`'s Outlook pages are built: exactly while the fixed text `outlook-explanation`
 * resolves for it (translation fallback included), the gate `[lang]/outlook/[code].astro` uses.
 */
export async function outlookPagesBuilt(lang: Locale): Promise<boolean> {
  return (await getFixedText("outlook-explanation", lang)) !== null;
}

/** One piece of the pointer line: plain text, or a pair's name linked to its Outlook page. */
export type OutlookPointerPart =
  | { readonly type: "text"; readonly value: string }
  | { readonly type: "link"; readonly code: string; readonly label: string; readonly href: string };

/** How the pointer line names a pair: its code, or the Lira Basket's own label. */
function pointerName(code: string, lang: Locale): string {
  return code === BASKET_CODE ? t(lang, "Currency.outlookBasketName") : code;
}

/** Marks where `{list}` sits in the filled template; never in a label. */
export const LIST_MARK = "\u0000";

/**
 * The filled `Currency.outlookPointer` template split around its one `{list}`: [before, after].
 * Throws, naming the key and language, unless `{list}` (marked by `LIST_MARK`) appears exactly once.
 */
export function splitAtList(filled: string, lang: Locale): [string, string] {
  const pieces = filled.split(LIST_MARK);
  if (pieces.length !== 2) {
    throw new Error(`i18n key "Currency.outlookPointer" (${lang}) must hold {list} exactly once, found ${pieces.length - 1}`);
  }
  return [pieces[0] as string, pieces[1] as string];
}

/**
 * The pointer line ("An Outlook is available for USD, EUR, GBP and the Lira Basket.") in pieces:
 * every pair with an Outlook, in registry order, each a link to its Outlook page, joined with the
 * language's list conjunction inside `Currency.outlookPointer`. Adjacent text pieces are merged.
 */
export function outlookPointerParts(lang: Locale): OutlookPointerPart[] {
  const codes = outlookCodes();
  const names = codes.map((code) => pointerName(code, lang));
  const [before, after] = splitAtList(t(lang, "Currency.outlookPointer", { list: LIST_MARK }), lang);
  const raw: OutlookPointerPart[] = [
    { type: "text", value: before },
    ...formatListParts(names, lang).map((part): OutlookPointerPart => {
      if (part.type === "text") return part;
      const code = codes[part.index] as string;
      return { type: "link", code, label: names[part.index] as string, href: outlookPath(lang, code) };
    }),
    { type: "text", value: after },
  ];
  const parts: OutlookPointerPart[] = [];
  for (const part of raw) {
    if (part.type === "text") {
      if (part.value === "") continue;
      const last = parts.at(-1);
      if (last?.type === "text") {
        parts[parts.length - 1] = { type: "text", value: last.value + part.value };
        continue;
      }
    }
    parts.push(part);
  }
  return parts;
}
