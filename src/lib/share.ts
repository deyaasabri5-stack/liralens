/**
 * Share (Story 2.6, FR-12a): the order of attempts behind the Share button, pure and injectable so
 * every path is unit-tested (tests/unit/share.test.ts) without a browser.
 *
 * 1. Web Share (`navigator.share({ title, url })`) when present. A user cancel (`AbortError`) ends
 *    it quietly: nothing else happens.
 * 2. When Web Share is missing or fails any other way: the clipboard (`writeText(url)`); the caller
 *    then shows the "Link copied" Toast.
 * 3. When the clipboard is missing or refuses: the caller shows the address in a read-only field.
 *
 * `wireShare` (Story 2.10) wires one `[data-share]` block (src/components/events/ShareButton.astro):
 * the Event page wires its own, and the Event sheet wires the copy it takes from the fetched page.
 */
import { showToast } from "./toast";

export interface ShareEnv {
  /** `navigator.share`, bound, or undefined when the browser has none. */
  readonly share?: ((data: { title: string; url: string }) => Promise<void>) | undefined;
  /** `navigator.clipboard.writeText`, bound, or undefined when the browser has none. */
  readonly writeText?: ((text: string) => Promise<void>) | undefined;
}

/** What happened: shared, cancelled by the user, copied, or left for the read-only field. */
export type ShareOutcome = "shared" | "aborted" | "copied" | "field";

const isAbort = (err: unknown): boolean =>
  typeof err === "object" && err !== null && (err as { name?: unknown }).name === "AbortError";

/** Tries Web Share, then the clipboard, and says which (if any) worked. Never throws. */
export async function shareLink(env: ShareEnv, title: string, url: string): Promise<ShareOutcome> {
  if (typeof env.share === "function") {
    try {
      await env.share({ title, url });
      return "shared";
    } catch (err) {
      if (isAbort(err)) return "aborted";
    }
  }
  if (typeof env.writeText === "function") {
    try {
      await env.writeText(url);
      return "copied";
    } catch {
      // Blocked or refused: fall through to the field.
    }
  }
  return "field";
}

/** The Share environment of a browser `navigator` (methods bound, missing ones left undefined). */
export function shareEnvOf(nav: Navigator): ShareEnv {
  const share = typeof nav.share === "function" ? nav.share.bind(nav) : undefined;
  const clipboard = nav.clipboard as Clipboard | undefined;
  const writeText = clipboard && typeof clipboard.writeText === "function" ? clipboard.writeText.bind(clipboard) : undefined;
  return { share, writeText };
}

/**
 * Wires the Share block `root` (`[data-share]`, ShareButton.astro) and reveals its button. It shares
 * the absolute address of `data-share-path` on the current origin with `document.title`: the "Link
 * copied" Toast on a copy, else the read-only field, focused and selected. A block missing its parts
 * is left alone. Returns true when wired.
 */
export function wireShare(root: HTMLElement): boolean {
  const button = root.querySelector<HTMLButtonElement>("[data-share-button]");
  const field = root.querySelector<HTMLElement>("[data-share-field]");
  const input = root.querySelector<HTMLInputElement>("[data-share-input]");
  if (!button || !field || !input) return false;
  const doc = root.ownerDocument;
  const url = new URL(root.dataset.sharePath ?? "", doc.location.origin).href;
  let busy = false;
  button.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      const outcome = await shareLink(shareEnvOf(navigator), doc.title, url);
      // The field is only for this attempt's failure: a later success hides it again.
      field.hidden = outcome !== "field";
      if (outcome === "copied") {
        showToast(doc, root.dataset.shareCopied ?? "");
      } else if (outcome === "field") {
        input.value = url;
        field.hidden = false;
        input.focus();
        input.select();
      }
    } finally {
      busy = false;
    }
  });
  button.hidden = false;
  return true;
}
