/**
 * The Toast (Story 2.6): a short status message shown above the content, then gone. The markup is
 * src/components/Toast.astro (one per page that needs it): an always-present `role="status"` region
 * holding one message element. Showing a message fills and reveals it; after `ms` it is hidden and
 * emptied again. Browser-only and dependency-free, so it costs almost nothing in a page's initial JS.
 */

/** How long a Toast stays, in milliseconds. */
export const TOAST_MS = 4000;

const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
/** The message each Toast should show now, so a late frame never writes an older one. */
const current = new WeakMap<Element, string>();

/**
 * Shows `message` in the page's Toast for `ms` milliseconds; a second call replaces the first and
 * restarts the timer. The text is cleared first and set on the next animation frame (when the page
 * has one), so the same message shown twice is announced twice. Returns false (and does nothing)
 * when the page has no Toast.
 */
export function showToast(doc: Document, message: string, ms: number = TOAST_MS): boolean {
  const box = doc.querySelector<HTMLElement>("[data-toast-message]");
  if (!box) return false;
  const pending = timers.get(box);
  if (pending !== undefined) clearTimeout(pending);
  current.set(box, message);
  box.hidden = false;
  const raf = doc.defaultView?.requestAnimationFrame?.bind(doc.defaultView);
  if (raf) {
    box.textContent = "";
    raf(() => {
      if (current.get(box) === message && !box.hidden) box.textContent = message;
    });
  } else {
    box.textContent = message;
  }
  timers.set(
    box,
    setTimeout(() => {
      box.hidden = true;
      box.textContent = "";
      current.delete(box);
      timers.delete(box);
    }, ms),
  );
  return true;
}
