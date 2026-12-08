import { afterEach, describe, expect, it, vi } from "vitest";
import { createNoneAdapter, type ConsentAdapter, type ConsentState } from "../../src/lib/consent/adapter";
import { FAKE_CONSENT_KEY, createFakeAdapter, type FakeBanner } from "../../src/lib/consent/fake";
import { isHttpsUrl, namedSlotBodies, runConsentGate, type GateEnv } from "../../src/lib/consent/gate";

// Story 8.4 (D2, D3): the consent adapters and the gate, with plain fakes (no DOM).

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** A banner with Accept/Reject buttons whose click handlers the test can fire. */
function fakeBanner(): FakeBanner & { click(which: "accept" | "reject"): void } {
  const handlers: Record<string, (() => void)[]> = { accept: [], reject: [] };
  return {
    hidden: true,
    querySelector(selector: string) {
      const which = selector === "[data-consent-accept]" ? "accept" : selector === "[data-consent-reject]" ? "reject" : null;
      if (which === null) return null;
      return { addEventListener: (_type: "click", fn: () => void) => handlers[which]!.push(fn) };
    },
    click(which) {
      for (const fn of handlers[which]!) fn();
    },
  };
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

/** A gate env around `adapter` that records script injections and slot fills. */
function gateEnv(adapter: ConsentAdapter, scriptUrl = "https://ads.example/ad.js") {
  const injected: string[] = [];
  let loaded: (() => void) | undefined;
  let fills = 0;
  let reserveSyncs = 0;
  const env: GateEnv = {
    adapter,
    scriptUrl,
    injectScript(url, onload) {
      injected.push(url);
      loaded = onload;
    },
    fillSlots: () => void (fills += 1),
    syncReserve: () => void (reserveSyncs += 1),
  };
  return {
    env,
    injected,
    fireLoad: () => loaded?.(),
    get fills() {
      return fills;
    },
    get reserveSyncs() {
      return reserveSyncs;
    },
  };
}

/** An adapter fixed at `state`, counting ask() calls. */
function fixedAdapter(state: ConsentState) {
  let asks = 0;
  const adapter: ConsentAdapter = {
    load: () => Promise.resolve(),
    ask: () => void (asks += 1),
    state: () => state,
    onChange: () => {},
  };
  return { adapter, asks: () => asks };
}

describe("the none adapter", () => {
  it("never grants, never asks and loads nothing", async () => {
    const a = createNoneAdapter();
    await a.load();
    a.ask();
    expect(a.state()).toBe("not-yet");
    const g = gateEnv(a);
    await runConsentGate(g.env);
    expect(g.injected).toEqual([]);
    expect(g.fills).toBe(0);
  });
});

describe("runConsentGate", () => {
  it("granted: injects the ad script once, then fills the slots after it loads", async () => {
    const { adapter, asks } = fixedAdapter("granted");
    const g = gateEnv(adapter);
    await runConsentGate(g.env);
    expect(g.injected).toEqual(["https://ads.example/ad.js"]);
    expect(asks()).toBe(0);
    expect(g.fills).toBe(0);
    g.fireLoad();
    expect(g.fills).toBe(1);
  });

  it.each(["denied", "not-yet"] as const)("%s: injects nothing", async (state) => {
    const { adapter, asks } = fixedAdapter(state);
    const g = gateEnv(adapter);
    await runConsentGate(g.env);
    expect(g.injected).toEqual([]);
    expect(asks()).toBe(state === "not-yet" ? 1 : 0);
  });

  it("never injects a non-https script, even when granted", async () => {
    for (const url of ["", "http://ads.example/ad.js", "/ad.js", "javascript:void 0"]) {
      const g = gateEnv(fixedAdapter("granted").adapter, url);
      await runConsentGate(g.env);
      expect(g.injected, url).toEqual([]);
    }
    expect(isHttpsUrl("https://ads.example/ad.js")).toBe(true);
  });

  it("fails closed when the adapter's load() rejects", async () => {
    const adapter: ConsentAdapter = { ...fixedAdapter("granted").adapter, load: () => Promise.reject(new Error("x")) };
    const g = gateEnv(adapter);
    await runConsentGate(g.env);
    expect(g.injected).toEqual([]);
  });
});

describe("the fake adapter", () => {
  it("unarmed: behaves like none (no ask, never grants), whatever is stored", async () => {
    const banner = fakeBanner();
    const storage = memoryStorage({ [FAKE_CONSENT_KEY]: "granted" });
    const a = createFakeAdapter({ armed: false, storage, banner });
    const g = gateEnv(a);
    await runConsentGate(g.env);
    expect(banner.hidden).toBe(true);
    expect(a.state()).toBe("not-yet");
    banner.click("accept");
    expect(g.injected).toEqual([]);
    expect(storage.data.get(FAKE_CONSENT_KEY)).toBe("granted"); // untouched
  });

  it("armed, no choice: asks (un-hides the banner) and loads nothing", async () => {
    const banner = fakeBanner();
    const storage = memoryStorage();
    const g = gateEnv(createFakeAdapter({ armed: true, storage, banner }));
    await runConsentGate(g.env);
    expect(banner.hidden).toBe(false);
    expect(g.injected).toEqual([]);
    expect(storage.data.size).toBe(0);
  });

  it("Accept: stores granted, hides the banner and injects the script once", async () => {
    const banner = fakeBanner();
    const storage = memoryStorage();
    const g = gateEnv(createFakeAdapter({ armed: true, storage, banner }));
    await runConsentGate(g.env);
    const syncsBefore = g.reserveSyncs;
    banner.click("accept");
    banner.click("accept");
    expect(banner.hidden).toBe(true);
    expect(storage.data.get(FAKE_CONSENT_KEY)).toBe("granted");
    expect(g.injected).toEqual(["https://ads.example/ad.js"]);
    expect(g.reserveSyncs).toBeGreaterThan(syncsBefore);
  });

  it("Reject: stores denied, hides the banner and injects nothing", async () => {
    const banner = fakeBanner();
    const storage = memoryStorage();
    const g = gateEnv(createFakeAdapter({ armed: true, storage, banner }));
    await runConsentGate(g.env);
    banner.click("reject");
    expect(banner.hidden).toBe(true);
    expect(storage.data.get(FAKE_CONSENT_KEY)).toBe("denied");
    expect(g.injected).toEqual([]);
  });

  it("a stored choice is used without asking", async () => {
    for (const [stored, injected] of [
      ["granted", ["https://ads.example/ad.js"]],
      ["denied", []],
      ["junk", []],
    ] as const) {
      const banner = fakeBanner();
      const g = gateEnv(createFakeAdapter({ armed: true, storage: memoryStorage({ [FAKE_CONSENT_KEY]: stored }), banner }));
      await runConsentGate(g.env);
      expect(g.injected, stored).toEqual(injected);
      expect(banner.hidden, stored).toBe(stored !== "junk");
    }
  });

  it("works with storage blocked", async () => {
    const banner = fakeBanner();
    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const g = gateEnv(createFakeAdapter({ armed: true, storage: throwing, banner }));
    await runConsentGate(g.env);
    expect(banner.hidden).toBe(false);
    banner.click("accept");
    expect(g.injected).toEqual(["https://ads.example/ad.js"]);
  });
});

describe("namedSlotBodies", () => {
  it("lists only bodies whose parent is a named Ad slot", () => {
    const el = (slot: string | null) => ({ parentElement: { getAttribute: (n: string) => (n === "data-ad-slot" ? slot : null) } });
    const bodies = [el("home-after-teasers"), el("sidebar"), el(null), el("learn-after-body"), { parentElement: null }];
    const doc = { querySelectorAll: () => bodies } as unknown as Document;
    expect(namedSlotBodies(doc).map((b) => b.name)).toEqual(["home-after-teasers", "learn-after-body"]);
  });
});

describe("adapterFor (registry)", () => {
  const page = (armed: boolean) => ({ win: { __llFakeConsent: armed }, doc: { querySelector: () => null } });

  it("gives the fail-closed none adapter for none and unknown names", async () => {
    const { adapterFor } = await import("../../src/lib/consent/registry");
    for (const name of ["none", "certified-cmp", ""]) {
      const a = adapterFor(name, page(true));
      await a.load();
      a.ask();
      expect(a.state(), name).toBe("not-yet");
    }
  });

  it("gives none for fake outside the fixture build", async () => {
    vi.resetModules();
    const { adapterFor } = await import("../../src/lib/consent/registry");
    const a = adapterFor("fake", { win: { __llFakeConsent: true, localStorage: memoryStorage({ [FAKE_CONSENT_KEY]: "granted" }) as unknown as Storage }, doc: { querySelector: () => null } });
    await a.load();
    expect(a.state()).toBe("not-yet");
  });

  it("gives the fake adapter for fake in the fixture build (PUBLIC_LL_FIXTURE_ADS=on)", async () => {
    vi.stubEnv("PUBLIC_LL_FIXTURE_ADS", "on");
    vi.resetModules();
    const { adapterFor } = await import("../../src/lib/consent/registry");
    const a = adapterFor("fake", { win: { __llFakeConsent: true, localStorage: memoryStorage({ [FAKE_CONSENT_KEY]: "granted" }) as unknown as Storage }, doc: { querySelector: () => null } });
    await a.load();
    expect(a.state()).toBe("granted");
  });
});
