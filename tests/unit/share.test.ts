import { describe, expect, it, vi } from "vitest";
import { shareEnvOf, shareLink } from "../../src/lib/share";

// Share (Story 2.6): Web Share → clipboard → read-only field, one test per Share row of the spec matrix.

const TITLE = "Fixture: the central bank raises its policy rate · Lira Lens";
const URL_ = "https://example.test/en/events/2023-06-fixture-rate-decision/";
const abort = () => Object.assign(new Error("cancelled"), { name: "AbortError" });

describe("shareLink", () => {
  it("Web Share present: called with the title and the absolute URL; nothing else happens", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    expect(await shareLink({ share, writeText }, TITLE, URL_)).toBe("shared");
    expect(share).toHaveBeenCalledWith({ title: TITLE, url: URL_ });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("Web Share cancelled (AbortError): nothing else happens", async () => {
    const writeText = vi.fn(async () => {});
    expect(await shareLink({ share: async () => Promise.reject(abort()), writeText }, TITLE, URL_)).toBe("aborted");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("no Web Share: the clipboard gets the URL", async () => {
    const writeText = vi.fn(async () => {});
    expect(await shareLink({ writeText }, TITLE, URL_)).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(URL_);
  });

  it("Web Share rejects (not an abort): falls back to the clipboard", async () => {
    const writeText = vi.fn(async () => {});
    const share = async () => Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    expect(await shareLink({ share, writeText }, TITLE, URL_)).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(URL_);
  });

  it("clipboard rejects or is missing: the read-only field", async () => {
    expect(await shareLink({ writeText: async () => Promise.reject(new Error("blocked")) }, TITLE, URL_)).toBe("field");
    expect(await shareLink({}, TITLE, URL_)).toBe("field");
    expect(await shareLink({ share: async () => Promise.reject(new TypeError("x")) }, TITLE, URL_)).toBe("field");
  });
});

describe("shareEnvOf", () => {
  it("binds what the navigator has and leaves the rest undefined", async () => {
    const calls: unknown[] = [];
    const clipboard = { writeText(this: unknown, text: string) { calls.push([this, text]); return Promise.resolve(); } };
    const nav = { clipboard } as unknown as Navigator;
    const env = shareEnvOf(nav);
    expect(env.share).toBeUndefined();
    await env.writeText?.("u");
    expect(calls).toEqual([[clipboard, "u"]]);
    expect(shareEnvOf({} as Navigator)).toEqual({ share: undefined, writeText: undefined });
  });
});
