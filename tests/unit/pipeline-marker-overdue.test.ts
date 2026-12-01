import { describe, expect, it } from "vitest";
import { MARKER_OVERDUE_LABEL, MAX_MARKER_ISSUES_PER_RUN } from "../../pipeline/config";
import { GITHUB_API, addDays, githubClient, issueTitle, type GitHubClient, type OpenIssue } from "../../pipeline/marker-alerts";
import { isOverdue, issueRateDate, markOverdueIssues, overdueComment } from "../../pipeline/marker-overdue";

// Story 2.16: overdue marker-owed issues. No real GitHub call: mocked clients and a mocked fetch only.

/** Tue 2026-12-01 00:30 Istanbul (still 2026-11-30 in UTC): the Istanbul date is what counts. */
const NOW = new Date("2026-11-30T21:30:00.000Z");
const TODAY = "2026-12-01";

const issue = (number: number, rateDate: string, extra: Partial<OpenIssue> = {}): OpenIssue => ({
  number,
  title: `Marker owed: USD/TRY ${rateDate}`,
  labels: ["marker-owed"],
  createdAt: `${rateDate}T12:00:00Z`,
  ...extra,
});

/** An in-memory client: `open` issues, every label/comment recorded; `fail` makes one call throw. */
function fakeClient(open: OpenIssue[], fail: { list?: boolean; label?: (n: number) => boolean; comment?: (n: number) => boolean } = {}) {
  const calls: string[] = [];
  const comments: { number: number; body: string }[] = [];
  const client: GitHubClient = {
    listIssueTitles: async () => [],
    createIssue: async () => {},
    async listOpenIssues(label) {
      calls.push(`list ${label}`);
      if (fail.list) throw new Error("GitHub GET /repos/o/r/issues: HTTP 502");
      return open;
    },
    async addLabels(n, labels) {
      calls.push(`label #${n} ${labels.join(",")}`);
      if (fail.label?.(n)) throw new Error(`GitHub POST /repos/o/r/issues/${n}/labels: HTTP 403`);
    },
    async createComment(n, body) {
      calls.push(`comment #${n}`);
      if (fail.comment?.(n)) throw new Error(`GitHub POST /repos/o/r/issues/${n}/comments: HTTP 500`);
      comments.push({ number: n, body });
    },
  };
  return { client, calls, comments };
}

async function run(client: GitHubClient | null, max = MAX_MARKER_ISSUES_PER_RUN) {
  const log: string[] = [];
  const summary = await markOverdueIssues(client, { now: NOW, log: (s) => log.push(s), max });
  return { summary, log };
}

describe("issueRateDate", () => {
  it("is the last YYYY-MM-DD in the title", () => {
    expect(issueRateDate({ title: "Marker owed: USD/TRY 2026-11-27", createdAt: "2026-12-01T00:00:00Z" })).toBe("2026-11-27");
    expect(issueRateDate({ title: "Marker owed: CPI for 2026-10-01 released 2026-11-03", createdAt: "x" })).toBe("2026-11-03");
  });

  it("reads back the Rate Date of every pipeline title", () => {
    for (const move of [{ pair: "USD/TRY", date: "2026-11-27" }, { pair: "EUR/TRY", date: "2027-01-04" }]) {
      expect(issueRateDate({ title: issueTitle(move), createdAt: "2027-02-01T00:00:00Z" })).toBe(move.date);
    }
  });

  it("an impossible title date is no Rate Date (no fallback to created_at)", () => {
    for (const bad of ["2026-02-30", "2026-13-05", "2026-00-10"]) {
      expect(issueRateDate({ title: `Marker owed: USD/TRY ${bad}`, createdAt: "2026-11-01T10:00:00Z" })).toBeNull();
    }
  });

  it("falls back to the UTC date of created_at, else null", () => {
    expect(issueRateDate({ title: "Marker owed: TCMB rate decision", createdAt: "2026-11-20T23:30:00Z" })).toBe("2026-11-20");
    expect(issueRateDate({ title: "Marker owed: ", createdAt: "" })).toBeNull();
  });
});

describe("isOverdue", () => {
  it("is strictly after Rate Date + 7 calendar days", () => {
    expect(isOverdue(addDays(TODAY, -6), TODAY)).toBe(false);
    expect(isOverdue(addDays(TODAY, -7), TODAY)).toBe(false);
    expect(isOverdue(addDays(TODAY, -8), TODAY)).toBe(true);
  });
});

describe("overdueComment", () => {
  it("gives the target date, the Rate Date and links the routine", () => {
    const body = overdueComment("2026-11-20");
    expect(body).toContain("2026-11-27");
    expect(body).toContain("Rate Date 2026-11-20");
    expect(body).toContain("docs/marker-routine.md");
  });
});

describe("markOverdueIssues", () => {
  it("not overdue: Rate Date today −6 and −7 get no label and no comment", async () => {
    const { client, calls } = fakeClient([issue(1, addDays(TODAY, -6)), issue(2, addDays(TODAY, -7))]);
    const { summary } = await run(client);
    expect(calls).toEqual(["list marker-owed"]);
    expect(summary).toMatchObject({ status: "ran", overdue: [], labelled: [] });
  });

  it("overdue: Rate Date today −8 gets the label first, then one comment", async () => {
    const rateDate = addDays(TODAY, -8);
    const { client, calls, comments } = fakeClient([issue(7, rateDate)]);
    const { summary } = await run(client);
    expect(calls).toEqual(["list marker-owed", `label #7 ${MARKER_OVERDUE_LABEL}`, "comment #7"]);
    expect(comments).toEqual([{ number: 7, body: overdueComment(rateDate) }]);
    expect(summary).toMatchObject({ overdue: [7], labelled: [7], commented: [7], deferred: [] });
  });

  it("uses the Istanbul date of now (00:30 Istanbul is already the next day)", async () => {
    // 2026-11-23 + 7 = 2026-11-30: on time by the UTC date, overdue by the Istanbul date.
    const { client, calls } = fakeClient([issue(3, "2026-11-23")]);
    await run(client);
    expect(calls).toContain("label #3 overdue");
  });

  it("already labelled: no label call and no comment", async () => {
    const { client, calls } = fakeClient([issue(4, addDays(TODAY, -30), { labels: ["marker-owed", "overdue"] })]);
    await run(client);
    expect(calls).toEqual(["list marker-owed"]);
  });

  it("an `Overdue` label in another case counts as already labelled", async () => {
    const { client, calls } = fakeClient([issue(6, addDays(TODAY, -30), { labels: ["marker-owed", "Overdue"] })]);
    await run(client);
    expect(calls).toEqual(["list marker-owed"]);
  });

  it("an impossible title date: skipped with a log line", async () => {
    const { client, calls } = fakeClient([issue(8, "2026-02-30")]);
    const { log } = await run(client);
    expect(calls).toEqual(["list marker-owed"]);
    expect(log.join("\n")).toMatch(/issue #8 has no valid Rate Date.*skipped/);
  });

  it("no date in the title: a manual issue created 8 days ago is overdue", async () => {
    const created = `${addDays(TODAY, -8)}T08:00:00Z`;
    const { client, calls } = fakeClient([issue(5, "x", { title: "Marker owed: TCMB rate decision", createdAt: created })]);
    await run(client);
    expect(calls).toEqual(["list marker-owed", "label #5 overdue", "comment #5"]);
  });

  it("cap: 25 overdue issues → 20 handled, 5 logged for the next run", async () => {
    const many = Array.from({ length: 25 }, (_, i) => issue(i + 1, addDays(TODAY, -8 - i)));
    const { client, comments } = fakeClient(many);
    const { summary, log } = await run(client);
    expect(comments).toHaveLength(20);
    expect(summary.labelled).toHaveLength(20);
    expect(summary.deferred).toEqual([21, 22, 23, 24, 25]);
    expect(log.join("\n")).toMatch(/5 more overdue issue\(s\) over the cap of 20/);
  });

  it("a failing list never throws: logged, nothing labelled", async () => {
    const { client, calls } = fakeClient([issue(1, addDays(TODAY, -8))], { list: true });
    const { summary, log } = await run(client);
    expect(summary.status).toBe("failed");
    expect(calls).toEqual(["list marker-owed"]);
    expect(log.join("\n")).toMatch(/overdue check failed \(the refresh is unaffected\): .*HTTP 502/);
  });

  it("a failing label stops the run: no comment, the rest deferred", async () => {
    const open = [issue(1, addDays(TODAY, -9)), issue(2, addDays(TODAY, -8)), issue(3, addDays(TODAY, -10))];
    const { client, calls } = fakeClient(open, { label: (n) => n === 2 });
    const { summary, log } = await run(client);
    expect(calls).toEqual(["list marker-owed", "label #1 overdue", "comment #1", "label #2 overdue"]);
    expect(summary).toMatchObject({ labelled: [1], commented: [1], deferred: [2, 3] });
    expect(log.join("\n")).toMatch(/could not label issue #2 overdue.*HTTP 403/);
  });

  it("a failing comment is logged, never retried (the label is the dedup key), and stops the run", async () => {
    const open = [issue(1, addDays(TODAY, -9)), issue(2, addDays(TODAY, -8))];
    const { client, calls } = fakeClient(open, { comment: (n) => n === 1 });
    const { summary, log } = await run(client);
    expect(calls).toEqual(["list marker-owed", "label #1 overdue", "comment #1"]);
    expect(summary).toMatchObject({ labelled: [1], commented: [], deferred: [2] });
    expect(log.at(-1)).toMatch(/1 labelled, 0 commented, 1 deferred\.$/);
    expect(log.join("\n")).toMatch(/labelled issue #1 overdue but could not comment \(not retried.*HTTP 500/);
    // Next run: #1 now carries the label (GitHub would return it), so only #2 is handled.
    const next = fakeClient([{ ...open[0]!, labels: ["marker-owed", "overdue"] }, open[1]!]);
    await run(next.client);
    expect(next.calls).toEqual(["list marker-owed", "label #2 overdue", "comment #2"]);
  });

  it("no client: skipped with one log line", async () => {
    const { summary, log } = await run(null);
    expect(summary.status).toBe("no-client");
    expect(log).toEqual(["pipeline: overdue check skipped: GITHUB_TOKEN or GITHUB_REPOSITORY is not set."]);
  });

  it("never throws, even when the client misbehaves", async () => {
    const broken = { listOpenIssues: async () => [{ number: 1, title: null }] } as unknown as GitHubClient;
    const { summary, log } = await run(broken);
    expect(summary.status).toBe("failed");
    expect(log.join("\n")).toMatch(/overdue check failed/);
  });
});

describe("githubClient: overdue methods", () => {
  const TOKEN = "ghs_SECRET123";

  /** A mocked fetch: `pages` of raw issue items for GET (linked with rel="next"); POSTs recorded. */
  function mockFetch(pages: unknown[][], opts: { status?: number } = {}) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fn = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });
      if (opts.status) return new Response("{}", { status: opts.status });
      if (init?.method === "POST") return Response.json([], { status: 200 });
      const page = Number(new URL(url).searchParams.get("page"));
      const headers = new Headers();
      if (page < pages.length) headers.set("link", `<${GITHUB_API}/x?page=${page + 1}>; rel="next", <${GITHUB_API}/x?page=${pages.length}>; rel="last"`);
      return Response.json(pages[page - 1] ?? [], { headers });
    }) as typeof fetch;
    return { fn, calls };
  }

  const raw = (number: number, extra: Record<string, unknown> = {}) => ({
    number,
    title: `Marker owed: USD/TRY 2026-11-0${number}`,
    labels: [{ name: "marker-owed" }],
    created_at: "2026-11-01T10:00:00Z",
    ...extra,
  });

  it("lists every page of open issues with the label, skipping pull requests", async () => {
    const { fn, calls } = mockFetch([[raw(1), raw(2, { pull_request: { url: "x" } })], [raw(3, { labels: [{ name: "marker-owed" }, { name: "overdue" }] })]]);
    const client = githubClient({ fetch: fn, token: TOKEN, repo: "owner/repo" })!;
    expect(await client.listOpenIssues("marker-owed")).toEqual([
      { number: 1, title: "Marker owed: USD/TRY 2026-11-01", labels: ["marker-owed"], createdAt: "2026-11-01T10:00:00Z" },
      { number: 3, title: "Marker owed: USD/TRY 2026-11-03", labels: ["marker-owed", "overdue"], createdAt: "2026-11-01T10:00:00Z" },
    ]);
    expect(calls).toHaveLength(2);
    const u = new URL(calls[0]!.url);
    expect(`${u.origin}${u.pathname}`).toBe(`${GITHUB_API}/repos/owner/repo/issues`);
    expect(u.searchParams.get("state")).toBe("open");
    expect(u.searchParams.get("labels")).toBe("marker-owed");
    expect(u.searchParams.get("per_page")).toBe("100");
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2"]);
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("adds labels and comments with POST to the issue's paths", async () => {
    const { fn, calls } = mockFetch([]);
    const client = githubClient({ fetch: fn, token: TOKEN, repo: "owner/repo" })!;
    await client.addLabels(12, ["overdue"]);
    await client.createComment(12, "Overdue.");
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([
      ["POST", `${GITHUB_API}/repos/owner/repo/issues/12/labels`],
      ["POST", `${GITHUB_API}/repos/owner/repo/issues/12/comments`],
    ]);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ labels: ["overdue"] });
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ body: "Overdue." });
  });

  it("stops after 10 pages", async () => {
    const pages = Array.from({ length: 11 }, (_, i) => [raw(i + 1)]);
    const client = githubClient({ fetch: mockFetch(pages).fn, token: TOKEN, repo: "owner/repo" })!;
    await expect(client.listOpenIssues("marker-owed")).rejects.toThrow(/more than 10 pages/);
  });

  it("throws on a non-2xx answer, naming the status but never the token; the check logs it", async () => {
    const client = githubClient({ fetch: mockFetch([], { status: 401 }).fn, token: TOKEN, repo: "owner/repo" })!;
    for (const p of [client.listOpenIssues("marker-owed"), client.addLabels(1, ["overdue"]), client.createComment(1, "b")]) {
      const e = await p.catch((err: Error) => err);
      expect(e).toBeInstanceOf(Error);
      expect((e as Error).message).toContain("HTTP 401");
      expect((e as Error).message).not.toContain(TOKEN);
    }
    const { summary, log } = await run(client);
    expect(summary.status).toBe("failed");
    expect(log.join("\n")).not.toContain(TOKEN);
  });
});
