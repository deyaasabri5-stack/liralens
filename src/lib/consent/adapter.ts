/**
 * The consent adapter interface (Story 8.4, D2). A consent tool plugs in behind it: the gate
 * (src/lib/consent/gate.ts) calls `load()`, reads `state()`, calls `ask()` when the visitor has not
 * chosen yet, and listens with `onChange()`. Ads load only on "granted".
 *
 * - `"none"` (createNoneAdapter, the real config today) fails closed: always "not-yet", never asks,
 *   loads nothing.
 * - `"fake"` (src/lib/consent/fake.ts) is test-only, for the e2e fixture build.
 * - A certified IAB TCF + KVKK consent tool gets its own adapter in src/lib/consent/registry.ts as a
 *   monetization-gate LIVE STEP (docs/launch/checklist.md).
 */

/** The visitor's consent answer: given, refused, or not asked or not answered yet. */
export type ConsentState = "granted" | "denied" | "not-yet";

export interface ConsentAdapter {
  /** Loads the tool (its script, a stored choice); resolves when `state()` is meaningful. */
  load(): Promise<void>;
  /** Asks the visitor (shows the tool's banner). Never moves focus. */
  ask(): void;
  /** The current answer. */
  state(): ConsentState;
  /** Calls `cb` with each new answer. */
  onChange(cb: (s: ConsentState) => void): void;
}

/** The `"none"` adapter: fails closed. It reports "not-yet" forever, never asks and loads nothing. */
export function createNoneAdapter(): ConsentAdapter {
  return {
    load: () => Promise.resolve(),
    ask: () => {},
    state: () => "not-yet",
    onChange: () => {},
  };
}
