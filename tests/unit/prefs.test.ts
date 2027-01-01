import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PREF_KEYS,
  dismissLangNotice,
  getLang,
  getLastPair,
  isLangNoticeDismissed,
  setLang,
  setLastPair,
} from "../../src/lib/prefs";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

/** A minimal in-memory Storage. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
}

function install(storage: unknown) {
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
}

function installThrowingGetter() {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException("blocked", "SecurityError");
    },
  });
}

const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

afterEach(() => {
  vi.unstubAllGlobals();
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe("prefs with working storage", () => {
  let storage: ReturnType<typeof memoryStorage>;
  beforeEach(() => {
    storage = memoryStorage();
    install(storage);
  });

  it("uses the documented keys", () => {
    expect(PREF_KEYS).toEqual({ lang: "ll.lang", lastPair: "ll.lastPair", langNoticeDismissed: "ll.langNoticeDismissed" });
  });

  it("returns the defaults when nothing is stored", () => {
    expect(getLang()).toBeNull();
    expect(getLastPair()).toBeNull();
    expect(isLangNoticeDismissed()).toBe(false);
  });

  it("round-trips the language", () => {
    setLang("en");
    expect(storage.data.get("ll.lang")).toBe("en");
    expect(getLang()).toBe("en");
    setLang("tr");
    expect(getLang()).toBe("tr");
  });

  it("ignores writes of a disabled or unknown language", () => {
    setLang("ar");
    setLang("xx");
    expect(storage.data.has("ll.lang")).toBe(false);
  });

  it("reads a disabled, unknown or oddly cased language as null", () => {
    for (const value of ["xx", "ar", "ru", "EN", "", " en"]) {
      storage.data.set("ll.lang", value);
      expect(getLang(), value).toBeNull();
    }
  });

  it("round-trips the last pair as FROM/TO", () => {
    setLastPair({ from: "USD", to: "TRY" });
    expect(storage.data.get("ll.lastPair")).toBe("USD/TRY");
    expect(getLastPair()).toEqual({ from: "USD", to: "TRY" });
    setLastPair({ from: "eur", to: "gbp" });
    expect(storage.data.get("ll.lastPair")).toBe("EUR/GBP");
  });

  it("ignores writes of an invalid pair", () => {
    setLastPair({ from: "USD", to: "USD" });
    setLastPair({ from: "XYZ", to: "TRY" });
    expect(storage.data.has("ll.lastPair")).toBe(false);
  });

  it("reads a corrupt pair as null", () => {
    for (const value of ["garbage", "USD", "USD/USD", "XYZ/TRY", "usd/try", "USD/TRY/EUR", "USD-TRY", "{}"]) {
      storage.data.set("ll.lastPair", value);
      expect(getLastPair(), value).toBeNull();
    }
  });

  it("round-trips the notice dismissal", () => {
    dismissLangNotice();
    expect(storage.data.get("ll.langNoticeDismissed")).toBe("1");
    expect(isLangNoticeDismissed()).toBe(true);
  });

  it("reads any other dismissal value as false", () => {
    for (const value of ["0", "true", "", "yes"]) {
      storage.data.set("ll.langNoticeDismissed", value);
      expect(isLangNoticeDismissed(), value).toBe(false);
    }
  });
});

describe("prefs with blocked storage", () => {
  const expectDefaults = () => {
    expect(getLang()).toBeNull();
    expect(getLastPair()).toBeNull();
    expect(isLangNoticeDismissed()).toBe(false);
  };
  const expectSilentWrites = () => {
    expect(() => setLang("en")).not.toThrow();
    expect(() => setLastPair({ from: "USD", to: "TRY" })).not.toThrow();
    expect(() => dismissLangNotice()).not.toThrow();
  };

  it("survives a localStorage getter that throws", () => {
    installThrowingGetter();
    expectDefaults();
    expectSilentWrites();
  });

  it("survives a missing localStorage", () => {
    install(undefined);
    expectDefaults();
    expectSilentWrites();
  });

  it("survives getItem and setItem that throw", () => {
    install({
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    });
    expectDefaults();
    expectSilentWrites();
  });

  it("keeps reads working when only setItem throws", () => {
    const storage = memoryStorage({ "ll.lang": "en" });
    storage.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    install(storage);
    expect(() => setLang("tr")).not.toThrow();
    expect(getLang()).toBe("en");
  });
});
