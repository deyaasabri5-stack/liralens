/**
 * Browser behaviour of one currency picker (Story 1.15), for the markup of
 * src/components/CurrencyPicker.astro. The search, the result kinds and every text come from
 * src/lib/picker-view.ts; this module only shows and hides what the build rendered.
 *
 * - The chip toggles the picker (`aria-expanded`); opening focuses the empty search field with
 *   every row shown and the current currency active.
 * - ArrowDown/ArrowUp (no wrap), Home and End move the active row (`aria-activedescendant`);
 *   Enter or a click/tap on a row chooses it and closes, returning focus to the chip.
 * - Escape or Close closes and returns focus to the chip; a pointer down outside, or focus
 *   leaving the picker, closes it without moving focus.
 * - Typing filters the rows (the first match becomes active) or, for a Phase-2 or no-match
 *   search, shows the message lines and the Currencies link. The picker's own live region says
 *   the count or the message; focus never moves.
 */
import type { Locale } from "../../site.config";
import { nextActive, pickerAnnouncement, pickerMessage, pickerResults, type PickerKey } from "./picker-view";

export interface PickerOptions {
  readonly lang: Locale;
  /** The chip that opens and closes the picker. */
  readonly chip: HTMLButtonElement;
  /** Called when the visitor chooses a currency (before the picker closes). */
  readonly onSelect: (code: string) => void;
}

export interface PickerController {
  /** Marks `code` as the chosen currency (`aria-selected`). */
  setCurrent(code: string): void;
  /** Closes the picker; `focusChip` returns focus to the chip. */
  close(focusChip: boolean): void;
}

const MOVE_KEYS: ReadonlySet<string> = new Set<PickerKey>(["ArrowDown", "ArrowUp", "Home", "End"]);
/** The live region speaks this long after the last keystroke (as the Converter's result). */
const ANNOUNCE_DELAY_MS = 500;
/** The phone layout (a full-height sheet, modal); keep in sync with the 768px breakpoint in global.css. */
const SHEET_QUERY = "(width < 768px)";

export function setUpPicker(picker: HTMLElement, { lang, chip, onSelect }: PickerOptions): PickerController {
  const q = <T extends Element>(sel: string) => picker.querySelector<T>(sel) as T;
  const search = q<HTMLInputElement>("[data-picker-search]");
  const list = q<HTMLElement>("[data-picker-list]");
  const message = q<HTMLElement>("[data-picker-message]");
  const lines = q<HTMLElement>("[data-picker-lines]");
  const live = q<HTMLElement>("[data-picker-live]");
  const close = q<HTMLButtonElement>("[data-picker-close]");
  const options = [...list.querySelectorAll<HTMLElement>('[role="option"]')];

  let visible: HTMLElement[] = options;
  let active = -1;
  let announceTimer: ReturnType<typeof setTimeout> | undefined;

  const isOpen = () => !picker.hidden;

  function setActive(index: number, scroll: boolean): void {
    options.forEach((o) => o.removeAttribute("data-active"));
    active = index;
    const row = visible[index];
    if (row === undefined) {
      search.removeAttribute("aria-activedescendant");
      return;
    }
    row.setAttribute("data-active", "");
    search.setAttribute("aria-activedescendant", row.id);
    if (scroll) row.scrollIntoView({ block: "nearest" });
  }

  /** Shows the rows (or the message) for the search field's text. */
  function filter(announce: boolean): void {
    const results = pickerResults(search.value, lang);
    const codes = new Set(results.kind === "list" ? results.codes : []);
    for (const o of options) o.hidden = !codes.has(o.dataset.code ?? "");
    visible = options.filter((o) => !o.hidden);
    const listShown = results.kind === "list";
    list.hidden = !listShown;
    search.setAttribute("aria-expanded", String(listShown));
    message.hidden = listShown;
    lines.replaceChildren(
      ...pickerMessage(lang, results).map((text) => {
        const p = document.createElement("p");
        p.textContent = text;
        return p;
      }),
    );
    setActive(listShown ? 0 : -1, false);
    clearTimeout(announceTimer);
    if (announce) {
      // Cleared first, so a repeated text is spoken again.
      live.textContent = "";
      const text = pickerAnnouncement(lang, results);
      announceTimer = setTimeout(() => {
        live.textContent = text;
      }, ANNOUNCE_DELAY_MS);
    }
  }

  function open(): void {
    if (typeof matchMedia === "function" && matchMedia(SHEET_QUERY).matches) picker.setAttribute("aria-modal", "true");
    else picker.removeAttribute("aria-modal");
    picker.hidden = false;
    chip.setAttribute("aria-expanded", "true");
    search.value = "";
    live.textContent = "";
    filter(false);
    const current = visible.findIndex((o) => o.getAttribute("aria-selected") === "true");
    setActive(current < 0 ? 0 : current, true);
    search.focus();
  }

  function hide(focusChip: boolean): void {
    if (!isOpen()) return;
    clearTimeout(announceTimer);
    picker.hidden = true;
    chip.setAttribute("aria-expanded", "false");
    search.setAttribute("aria-expanded", "false");
    search.removeAttribute("aria-activedescendant");
    if (focusChip) chip.focus();
  }

  function choose(row: HTMLElement | undefined): void {
    const code = row?.dataset.code;
    if (code === undefined) return;
    if (row?.getAttribute("aria-selected") !== "true") onSelect(code);
    hide(true);
  }

  // Safari does not focus a clicked button: focus may still be in the search field being hidden.
  chip.addEventListener("click", () => (isOpen() ? hide(picker.contains(document.activeElement)) : open()));
  close.addEventListener("click", () => hide(true));
  search.addEventListener("input", () => filter(true));
  search.addEventListener("keydown", (e) => {
    if (MOVE_KEYS.has(e.key)) {
      // With a modifier the keys move the caret or select text, as usual.
      if (list.hidden || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      setActive(nextActive(active, e.key as PickerKey, visible.length), true);
    } else if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      choose(visible[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      hide(true);
    }
  });
  picker.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && e.target !== search) {
      e.preventDefault();
      hide(true);
    }
  });
  // Rows are not focusable: keep focus in the search field when a row (or the panel's background) is pressed.
  picker.addEventListener("mousedown", (e) => {
    if (!(e.target instanceof Element) || e.target.closest("input, button, a") === null) e.preventDefault();
  });
  list.addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    const row = e.target.closest<HTMLElement>('[role="option"]');
    if (row !== null && !row.hidden) choose(row);
  });
  document.addEventListener("pointerdown", (e) => {
    if (!isOpen() || !(e.target instanceof Node)) return;
    if (picker.contains(e.target) || chip.contains(e.target)) return;
    hide(false);
  });
  chip.addEventListener("focusout", (e) => {
    const next = e.relatedTarget;
    if (next instanceof Node && !picker.contains(next)) hide(false);
  });
  picker.addEventListener("focusout", (e) => {
    const next = e.relatedTarget;
    if (next instanceof Node && (picker.contains(next) || chip.contains(next))) return;
    // A blur with no new focus target (pointer on a non-focusable area outside) is handled by
    // pointerdown; a blur to elsewhere in the page (Tab) closes here.
    if (next === null) return;
    hide(false);
  });

  return {
    setCurrent(code: string): void {
      for (const o of options) o.setAttribute("aria-selected", String(o.dataset.code === code));
    },
    close: hide,
  };
}
