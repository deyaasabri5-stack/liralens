import { describe, expect, it } from "vitest";
import { liveProblem } from "../../scripts/check-live";

const base = { origin: "https://site.test", committed: "{}", attempts: 2, waitMs: 0 };
const answering = (...answers: (Response | Error)[]) =>
  (async () => {
    const next = answers.shift()!;
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;

describe("check:live", () => {
  it("passes when the live file equals the committed one, also on a retry", async () => {
    expect(await liveProblem({ ...base, fetchImpl: answering(new Response("{}")) })).toBeNull();
    expect(await liveProblem({ ...base, fetchImpl: answering(new Response("old"), new Response("{}")) })).toBeNull();
  });

  it("names old data, an HTTP error and a network error", async () => {
    expect(await liveProblem({ ...base, fetchImpl: answering(new Response("old"), new Response("old")) })).toMatch(/the last deploy did not reach the site/);
    expect(await liveProblem({ ...base, fetchImpl: answering(new Response("", { status: 404 }), new Response("", { status: 404 })) })).toMatch(/HTTP 404/);
    expect(await liveProblem({ ...base, fetchImpl: answering(new Error("x"), new Error("offline")) })).toMatch(/could not be read: offline/);
  });
});
