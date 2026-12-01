import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_MS, showToast } from "../../src/lib/toast";

// The Toast helper (Story 2.6) against a minimal fake document.

const fakeDoc = () => {
  const box = { textContent: "", hidden: true };
  return { box, doc: { querySelector: (sel: string) => (sel === "[data-toast-message]" ? box : null) } as unknown as Document };
};

describe("showToast", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows the message for 4 s, then hides and empties it", () => {
    const { box, doc } = fakeDoc();
    expect(TOAST_MS).toBe(4000);
    expect(showToast(doc, "Link copied")).toBe(true);
    expect(box).toEqual({ textContent: "Link copied", hidden: false });
    vi.advanceTimersByTime(3999);
    expect(box.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(box).toEqual({ textContent: "", hidden: true });
  });

  it("a second message restarts the timer", () => {
    const { box, doc } = fakeDoc();
    showToast(doc, "a", 1000);
    vi.advanceTimersByTime(800);
    showToast(doc, "b", 1000);
    vi.advanceTimersByTime(800);
    expect(box).toEqual({ textContent: "b", hidden: false });
    vi.advanceTimersByTime(200);
    expect(box.hidden).toBe(true);
  });

  it("with animation frames: clears the text, then sets it on the next frame (re-announced)", () => {
    const { box, doc } = fakeDoc();
    const frames: (() => void)[] = [];
    (doc as unknown as { defaultView: unknown }).defaultView = { requestAnimationFrame: (cb: () => void) => frames.push(cb) };
    showToast(doc, "Link copied");
    expect(box).toEqual({ textContent: "", hidden: false });
    frames.shift()!();
    expect(box.textContent).toBe("Link copied");
    showToast(doc, "Link copied");
    expect(box.textContent).toBe("");
    frames.shift()!();
    expect(box.textContent).toBe("Link copied");
  });

  it("does nothing without a Toast on the page", () => {
    expect(showToast({ querySelector: () => null } as unknown as Document, "x")).toBe(false);
  });
});
