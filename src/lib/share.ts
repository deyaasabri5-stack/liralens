/**
 * Share (Story 2.6, FR-12a): the order of attempts behind the Share button, pure and injectable so
 * every path is unit-tested (tests/unit/share.test.ts) without a browser.
 *
 * 1. Web Share (`navigator.share({ title, url })`) when present. A user cancel (`AbortError`) ends
 *    it quietly: nothing else happens.
 * 2. When Web Share is missing or fails any other way: the clipboard (`writeText(url)`); the caller
 *    then shows the "Link copied" Toast.
 * 3. When the clipboard is missing or refuses: the caller shows the address in a read-only field.
 */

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
