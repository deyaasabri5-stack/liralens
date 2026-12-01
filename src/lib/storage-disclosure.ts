/**
 * The device storage list on the Privacy page (Story 3.2, #device-storage): one row per
 * src/lib/prefs.ts `PREF_KEYS` entry, so a new key cannot go undescribed. Each row's label is the
 * UI label `Privacy.storage{Name}` (`lang` → `Privacy.storageLang`); the type below makes a missing
 * label a type error, and tests/unit/privacy.test.ts checks it too.
 */
import type { MessageKey } from "../i18n/t";
import { PREF_KEYS } from "./prefs";

export type PrefName = keyof typeof PREF_KEYS;

export interface StorageRow {
  readonly name: PrefName;
  /** The localStorage key, e.g. `ll.lang`. */
  readonly key: string;
  readonly labelKey: MessageKey;
}

/** The label key of one pref: `Privacy.storage` + the name with a capital first letter. */
export function storageLabelKey<N extends PrefName>(name: N): `Privacy.storage${Capitalize<N>}` {
  return `Privacy.storage${name.charAt(0).toUpperCase()}${name.slice(1)}` as `Privacy.storage${Capitalize<N>}`;
}

/** Every stored key, in `PREF_KEYS` order. */
export function storageRows(): StorageRow[] {
  return (Object.keys(PREF_KEYS) as PrefName[]).map((name) => ({
    name,
    key: PREF_KEYS[name],
    labelKey: storageLabelKey(name) satisfies MessageKey,
  }));
}
