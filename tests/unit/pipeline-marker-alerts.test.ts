import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MARKER_ALERTS_FROM } from "../../pipeline/config";
import { IsoDate } from "../../src/lib/data/schemas";
import { issueRateDate, isOverdue } from "../../pipeline/marker-overdue";
import { UPCOMING_EVENT_TYPES } from "../../src/lib/calendars";
import {
  CALENDAR_WINDOW_DAYS,
  GITHUB_API,
  MARKER_CHECKLIST,
  UPCOMING_TYPE_NAME_EN,
  addDays,
  calendarIssueBody,
  calendarIssueTitle,
  githubClient,
  issueBody,
  issueTitle,
  NO_MARKER_PAIRS,
  openCalendarMarkerIssues,
  openMarkerOwedIssues,
  type GitHubClient,
} from "../../pipeline/marker-alerts";

// Story 2.5: marker-owed GitHub issues. No real GitHub call: mocked clients and a mocked fetch only.

const move = (pair: string, date: string, pctChange = 3.4567) => ({ pair, date, pctChange });

/** An in-memory client: `existing` titles, every create recorded; `fail` makes a call throw. */
function fakeClient(existing: string[] = [], fail: { list?: boolean; create?: (title: string) => boolean } = {}) {
  const created: { title: string; body: string; labels: string[] }[] = [];
  const listCalls: string[] = [];
  const client: GitHubClient = {
    async listIssueTitles(label) {
      listCalls.push(label);
      if (fail.list) throw new Error("GitHub GET /repos/o/r/issues: HTTP 502");
      return [...existing, ...created.map((c) => c.title)];
    },
    async createIssue(issue) {
      if (fail.create?.(issue.title)) throw new Error("GitHub POST /repos/o/r/issues: HTTP 403");
      created.push(issue);
    },
    listOpenIssues: async () => [],
    addLabels: async () => {},
    createComment: async () => {},
  };
  return { client, created, listCalls };
}

async function run(
  moves: ReturnType<typeof move>[],
  events: Parameters<typeof openMarkerOwedIssues>[1],
  client: GitHubClient | null,
  cutoff: string | null = "2026-11-01",
) {
  const log: string[] = [];
  const summary = await openMarkerOwedIssues(moves, events, { cutoff, client, log: (s) => log.push(s), max: 20 });
  return { summary, log };
}

describe("MARKER_ALERTS_FROM", () => {
  it("is null or a valid YYYY-MM-DD calendar date", () => {
    if (MARKER_ALERTS_FROM !== null) expect(IsoDate.safeParse(MARKER_ALERTS_FROM).success).toBe(true);
    else expect(MARKER_ALERTS_FROM).toBeNull();
  });
});

describe("issueTitle and issueBody", () => {
  it("titles the issue `Marker owed: {pair} {date}`", () => {
    expect(issueTitle(move("USD/TRY", "2026-11-27"))).toBe("Marker owed: USD/TRY 2026-11-27");
  });

  it("gives the target date (+7 calendar days), the pair, the formatted change and the checklist", () => {
    const body = issueBody(move("USD/TRY", "2026-11-27", -3.4567));
    expect(body).toContain("USD/TRY");
    expect(body).toContain("2026-12-04");
    expect(body).toContain("Rate Date + 7 calendar days");
    expect(body).toContain("−3.5%"); // formatPercent(−3.4567, "en")
    expect(body).toContain(`## Checklist\n\n${MARKER_CHECKLIST.join("\n")}\n`);
    expect(body).toContain("docs/marker-routine.md");
  });

  it("the checklist has the four steps of the routine, each an unticked Markdown task", () => {
    expect(MARKER_CHECKLIST).toHaveLength(4);
    for (const line of MARKER_CHECKLIST) expect(line).toMatch(/^- \[ \] \S/);
    const [draft, facts, language, pr] = MARKER_CHECKLIST;
    expect(draft).toMatch(/Claude in TR and EN in `src\/content\/events\/\{id\}\/`.*`rateDate`.*Rate Date.*`scope`.*`causeUnclear: true`.*never guess/);
    expect(facts).toMatch(/Fact-check every fact against its source, then set `factChecked: true`/);
    expect(language).toMatch(/separate language review of each language file, then set `languageReviewed: true`/);
    expect(pr).toMatch(/`Closes #<this issue>`.*CI.*PR preview.*target date/);
  });

  it("adds calendar days across months and years", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2028-02-25", 7)).toBe("2028-03-03");
  });
});

describe(".github/ISSUE_TEMPLATE/marker-owed.md", () => {
  const template = readFileSync(fileURLToPath(new URL("../../.github/ISSUE_TEMPLATE/marker-owed.md", import.meta.url)), "utf8");
  const front = template.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";

  it("has name, about, the title prefix and the marker-owed label", () => {
    expect(front).toMatch(/^name: \S/m);
    expect(front).toMatch(/^about: \S/m);
    expect(front).toMatch(/^title: "Marker owed: "$/m);
    expect(front).toMatch(/^labels: marker-owed$/m);
  });

  it("contains every MARKER_CHECKLIST line verbatim, and no other task", () => {
    const lines = template.split("\n");
    for (const line of MARKER_CHECKLIST) expect(lines).toContain(line);
    expect(lines.filter((l) => l.startsWith("- [ ]"))).toEqual([...MARKER_CHECKLIST]);
  });

  it("asks for the Event, the Rate Date and the target date, and documents the title convention", () => {
    expect(template).toMatch(/\*\*Event:\*\*.*TCMB rate decision.*TÜİK CPI release/);
    expect(template).toContain("**Rate Date:**");
    expect(template).toContain("**Target date:**");
    expect(template).toContain("Marker owed: {what} {YYYY-MM-DD}");
    expect(template).toContain("docs/marker-routine.md");
  });
});

describe("docs/marker-routine.md", () => {
  const read = (p: string) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), "utf8");

  it("gives the 7-day target, the four steps, CI and the overdue label, and is linked from the docs", () => {
    const doc = read("docs/marker-routine.md");
    expect(doc).toMatch(/Rate Date plus 7 calendar days/);
    for (const step of ["Draft the Event with Claude", "Fact-check every fact", "separate language review", "`Closes #<issue>`"]) {
      expect(doc).toContain(step);
    }
    expect(doc).toContain("npm run lint");
    expect(doc).toContain("`overdue`");
    expect(doc).toContain("Marker owed: {what} {YYYY-MM-DD}");
    expect(read("docs/editorial-checklist.md")).toContain("marker-routine.md");
    expect(read("pipeline/README.md")).toContain("docs/marker-routine.md");
  });
});

describe("openMarkerOwedIssues", () => {
  const moves = [move("USD/TRY", "2026-11-26"), move("USD/TRY", "2026-11-27"), move("EUR/TRY", "2026-11-27")];

  it("opens one labelled issue per unexplained move after the cut-off", async () => {
    const { client, created, listCalls } = fakeClient();
    const { summary } = await run(moves, [], client);
    expect(created.map((c) => c.title)).toEqual([
      "Marker owed: USD/TRY 2026-11-26",
      "Marker owed: USD/TRY 2026-11-27",
      "Marker owed: EUR/TRY 2026-11-27",
    ]);
    expect(created.every((c) => c.labels.length === 1 && c.labels[0] === "marker-owed")).toBe(true);
    expect(created[0]!.body).toBe(issueBody(moves[0]!));
    expect(listCalls).toEqual(["marker-owed"]);
    expect(summary.status).toBe("ran");
    expect(summary.opened).toHaveLength(3);
  });

  it("lira-wide Event explains every pair on its Rate Date", async () => {
    const { client, created } = fakeClient();
    await run(moves, [{ id: "e", rateDate: "2026-11-27", scope: "lira-wide" }], client);
    expect(created.map((c) => c.title)).toEqual(["Marker owed: USD/TRY 2026-11-26"]);
  });

  it("pair-scoped Event explains only its pairs", async () => {
    const { client, created } = fakeClient();
    await run(moves, [{ id: "e", rateDate: "2026-11-27", scope: "pairs", pairs: ["EUR/TRY"] }], client);
    expect(created.map((c) => c.title)).toEqual(["Marker owed: USD/TRY 2026-11-26", "Marker owed: USD/TRY 2026-11-27"]);
  });

  it("an Event on another pair or another Rate Date does not explain", async () => {
    const { client, created } = fakeClient();
    await run(
      [move("USD/TRY", "2026-11-27")],
      [
        { id: "a", rateDate: "2026-11-26", scope: "lira-wide" },
        { id: "b", rateDate: "2026-11-27", scope: "pairs", pairs: ["GBP/TRY"] },
      ],
      client,
    );
    expect(created.map((c) => c.title)).toEqual(["Marker owed: USD/TRY 2026-11-27"]);
  });

  it("dedups by exact title against existing (open or closed) issues; a rerun opens none", async () => {
    const { client, created } = fakeClient(["Marker owed: USD/TRY 2026-11-27", "Marker owed: USD/TRY 2026-11-2"]);
    await run(moves, [], client);
    expect(created.map((c) => c.title)).toEqual(["Marker owed: USD/TRY 2026-11-26", "Marker owed: EUR/TRY 2026-11-27"]);
    const again = await run(moves, [], client);
    expect(created).toHaveLength(2);
    expect(again.summary.opened).toEqual([]);
  });

  it("Lira Basket moves never open an issue; USD/TRY and EUR/TRY moves on the same day still do (user decision 2026-12-07)", async () => {
    expect([...NO_MARKER_PAIRS]).toEqual(["BASKET/TRY"]);
    const { client, created } = fakeClient();
    const { summary } = await run([...moves, move("BASKET/TRY", "2026-11-27")], [], client);
    expect(created.map((c) => c.title)).toEqual([
      "Marker owed: USD/TRY 2026-11-26",
      "Marker owed: USD/TRY 2026-11-27",
      "Marker owed: EUR/TRY 2026-11-27",
    ]);
    expect(summary.owed).not.toContain("Marker owed: BASKET/TRY 2026-11-27");
  });

  it("only Lira Basket moves: nothing is owed and GitHub is never called", async () => {
    const { client, created, listCalls } = fakeClient();
    const { summary } = await run([move("BASKET/TRY", "2026-11-26"), move("BASKET/TRY", "2026-11-27")], [], client);
    expect(created).toEqual([]);
    expect(listCalls).toEqual([]);
    expect(summary).toMatchObject({ status: "ran", owed: [], opened: [] });
  });

  it("cut-off: only moves strictly after it alert; none at all when nothing is owed (no API call)", async () => {
    const { client, created, listCalls } = fakeClient();
    await run(moves, [], client, "2026-11-26");
    expect(created.map((c) => c.title)).toEqual(["Marker owed: USD/TRY 2026-11-27", "Marker owed: EUR/TRY 2026-11-27"]);
    const late = fakeClient();
    const { log } = await run(moves, [], late.client, "2026-11-27");
    expect(late.created).toEqual([]);
    expect(late.listCalls).toEqual([]);
    expect(log.join("\n")).toMatch(/no unexplained Large Move after 2026-11-27/);
    expect(listCalls).toHaveLength(1);
  });

  it("cut-off null: alerts off with one log line, no API call", async () => {
    const { client, created, listCalls } = fakeClient();
    const { summary, log } = await run(moves, [], client, null);
    expect(summary.status).toBe("off");
    expect(created).toEqual([]);
    expect(listCalls).toEqual([]);
    expect(log).toEqual(["pipeline: marker-owed alerts are off (MARKER_ALERTS_FROM is null in pipeline/config.ts)."]);
  });

  it("no client (missing token or repository): skipped with one log line", async () => {
    const { summary, log } = await run(moves, [], null);
    expect(summary.status).toBe("no-client");
    expect(log).toEqual(["pipeline: marker-owed alerts skipped: GITHUB_TOKEN or GITHUB_REPOSITORY is not set."]);
  });

  it("opens at most `max` issues per run; the rest are logged and open on the next run", async () => {
    const many = Array.from({ length: 25 }, (_, i) => move("USD/TRY", addDays("2026-11-02", i)));
    const { client, created } = fakeClient();
    const first = await run(many, [], client);
    expect(created).toHaveLength(20);
    expect(first.summary.deferred).toHaveLength(5);
    expect(first.log.join("\n")).toMatch(/5 more issue\(s\) over the cap of 20/);
    await run(many, [], client);
    expect(created).toHaveLength(25);
    expect(new Set(created.map((c) => c.title)).size).toBe(25);
  });

  it("a failing list never throws: logged, nothing created", async () => {
    const { client, created } = fakeClient([], { list: true });
    const { summary, log } = await run(moves, [], client);
    expect(summary.status).toBe("failed");
    expect(created).toEqual([]);
    expect(log.join("\n")).toMatch(/marker-owed alerts failed \(the refresh is unaffected\): GitHub GET .*HTTP 502/);
  });

  it("a failing create never throws: logged, and it stops the run, deferring every remaining title", async () => {
    const attempts: string[] = [];
    const { client, created } = fakeClient([], {
      create: (t) => {
        attempts.push(t);
        return t.includes("USD/TRY 2026-11-27") || t.includes("EUR");
      },
    });
    const { summary, log } = await run(moves, [], client);
    expect(attempts).toEqual(["Marker owed: USD/TRY 2026-11-26", "Marker owed: USD/TRY 2026-11-27"]);
    expect(created.map((c) => c.title)).toEqual(["Marker owed: USD/TRY 2026-11-26"]);
    expect(summary.deferred).toEqual(["Marker owed: USD/TRY 2026-11-27", "Marker owed: EUR/TRY 2026-11-27"]);
    expect(log.join("\n")).toMatch(/could not open issue "Marker owed: USD\/TRY 2026-11-27".*HTTP 403/);
    expect(log.at(-1)).toBe("pipeline: marker-owed alerts: 3 owed, 0 already filed, 1 opened, 2 deferred.");
  });
});

describe("openCalendarMarkerIssues (Story 4.7)", () => {
  const TCMB_URL = "https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/main+menu/duyurular/takvim";
  const TUIK_URL = "https://www.tuik.gov.tr/Kurumsal/Veri_Takvimi";
  const entry = (type: "tcmb-decision" | "cpi-release", date: string) => ({
    id: `${type}-${date}`,
    type,
    date,
    officialUrl: type === "tcmb-decision" ? TCMB_URL : TUIK_URL,
  });
  const TODAY = "2026-12-12";

  async function cal(
    entries: ReturnType<typeof entry>[],
    client: GitHubClient | null,
    opts: { published?: string[]; today?: string; max?: number } = {},
  ) {
    const log: string[] = [];
    const summary = await openCalendarMarkerIssues(entries, new Set(opts.published ?? []), {
      today: opts.today ?? TODAY,
      client,
      log: (s) => log.push(s),
      max: opts.max ?? 20,
    });
    return { summary, log };
  }

  it("has an English name for every Upcoming Event type", () => {
    expect(Object.keys(UPCOMING_TYPE_NAME_EN).sort()).toEqual([...UPCOMING_EVENT_TYPES].sort());
    expect(UPCOMING_TYPE_NAME_EN["tcmb-decision"]).toBe("TCMB rate decision");
    expect(UPCOMING_TYPE_NAME_EN["cpi-release"]).toBe("TÜİK CPI release");
  });

  it("passed without a published summary: one labelled issue with type, date, URL, target date, folder and checklist", async () => {
    const { client, created, listCalls } = fakeClient();
    const e = entry("tcmb-decision", "2026-12-10");
    const { summary } = await cal([e], client);
    expect(created.map((c) => c.title)).toEqual(["Marker owed: tcmb-decision-2026-12-10"]);
    expect(created[0]!.labels).toEqual(["marker-owed"]);
    const body = created[0]!.body;
    expect(body).toBe(calendarIssueBody(e));
    expect(body).toContain("`tcmb-decision` (TCMB rate decision)");
    expect(body).toContain("**Event date:** 2026-12-10");
    expect(body).toContain(TCMB_URL);
    expect(body).toContain("**Target date:** 2026-12-17 (event date + 7 calendar days)");
    expect(body).toContain("Create the Event Summary in `src/content/events/tcmb-decision-2026-12-10/` (the calendar id)");
    expect(body).toContain(`## Checklist\n\n${MARKER_CHECKLIST.join("\n")}\n`);
    expect(body).toContain("docs/marker-routine.md");
    expect(calendarIssueBody(entry("cpi-release", "2026-12-03"))).toContain("`cpi-release` (TÜİK CPI release)");
    expect(listCalls).toEqual(["marker-owed"]);
    expect(summary).toEqual({ status: "ran", owed: [calendarIssueTitle(e)], opened: [calendarIssueTitle(e)], deferred: [] });
  });

  it("the title's last date is the event date, so the overdue check reads it", () => {
    const title = calendarIssueTitle(entry("cpi-release", "2026-12-03"));
    const rateDate = issueRateDate({ title, createdAt: "2026-12-05T08:00:00Z" });
    expect(rateDate).toBe("2026-12-03");
    expect(isOverdue(rateDate!, "2026-12-11")).toBe(true);
    expect(isOverdue(rateDate!, "2026-12-10")).toBe(false);
  });

  it("a published Event with the calendar id clears the debt; another id does not", async () => {
    const { client, created } = fakeClient();
    await cal([entry("tcmb-decision", "2026-12-10"), entry("cpi-release", "2026-12-03")], client, { published: ["tcmb-decision-2026-12-10", "other"] });
    expect(created.map((c) => c.title)).toEqual(["Marker owed: cpi-release-2026-12-03"]);
  });

  it("today and future entries are not owed yet (no API call)", async () => {
    const { client, created, listCalls } = fakeClient();
    const { summary, log } = await cal([entry("tcmb-decision", TODAY), entry("cpi-release", "2027-01-05")], client);
    expect(created).toEqual([]);
    expect(listCalls).toEqual([]);
    expect(summary.status).toBe("ran");
    expect(log.join("\n")).toMatch(/no passed calendar event in the last 30 days/);
  });

  it("an entry exactly 30 days old is owed; 31 days old is skipped", async () => {
    expect(CALENDAR_WINDOW_DAYS).toBe(30);
    const { client, created } = fakeClient();
    await cal([entry("cpi-release", addDays(TODAY, -31)), entry("cpi-release", addDays(TODAY, -30))], client);
    expect(created.map((c) => c.title)).toEqual(["Marker owed: cpi-release-2026-11-12"]);
  });

  it("dedups by exact title against existing (open or closed) issues; a rerun opens none", async () => {
    const { client, created } = fakeClient(["Marker owed: tcmb-decision-2026-12-10"]);
    const e = [entry("cpi-release", "2026-12-03"), entry("tcmb-decision", "2026-12-10")];
    const { log } = await cal(e, client);
    expect(created.map((c) => c.title)).toEqual(["Marker owed: cpi-release-2026-12-03"]);
    expect(log.at(-1)).toBe("pipeline: calendar marker-owed alerts: 2 owed, 1 already filed, 1 opened, 0 deferred.");
    const again = await cal(e, client);
    expect(created).toHaveLength(1);
    expect(again.summary.opened).toEqual([]);
  });

  it("no client: skipped with one log line", async () => {
    const { summary, log } = await cal([entry("tcmb-decision", "2026-12-10")], null);
    expect(summary.status).toBe("no-client");
    expect(log).toEqual(["pipeline: calendar marker-owed alerts skipped: no GitHub client (GITHUB_TOKEN or GITHUB_REPOSITORY is not set)."]);
  });

  it("a failing list never throws: logged, nothing created, everything deferred", async () => {
    const { client, created } = fakeClient([], { list: true });
    const { summary, log } = await cal([entry("tcmb-decision", "2026-12-10")], client);
    expect(summary.status).toBe("failed");
    expect(summary.deferred).toEqual(["Marker owed: tcmb-decision-2026-12-10"]);
    expect(created).toEqual([]);
    expect(log.join("\n")).toMatch(/calendar marker-owed alerts failed \(the refresh is unaffected\): GitHub GET .*HTTP 502/);
  });

  it("a failing create never throws: logged, and it stops the run, deferring the rest", async () => {
    const { client, created } = fakeClient([], { create: (t) => t.includes("2026-12-03") });
    const e = [entry("cpi-release", "2026-12-03"), entry("tcmb-decision", "2026-12-10")];
    const { summary, log } = await cal(e, client);
    expect(created).toEqual([]);
    expect(summary.status).toBe("ran");
    expect(summary.deferred).toEqual(["Marker owed: cpi-release-2026-12-03", "Marker owed: tcmb-decision-2026-12-10"]);
    expect(log.join("\n")).toMatch(/could not open issue "Marker owed: cpi-release-2026-12-03".*HTTP 403/);
  });

  it("opens at most `max` issues per run; the rest open on the next run", async () => {
    const many = Array.from({ length: 5 }, (_, i) => entry("cpi-release", addDays("2026-12-01", i)));
    const { client, created } = fakeClient();
    const first = await cal(many, client, { max: 3 });
    expect(created).toHaveLength(3);
    expect(first.summary.deferred).toHaveLength(2);
    expect(first.log.join("\n")).toMatch(/2 more issue\(s\) over the cap of 3/);
    await cal(many, client, { max: 3 });
    expect(new Set(created.map((c) => c.title)).size).toBe(5);
  });
});

describe("githubClient", () => {
  const TOKEN = "ghs_SECRET123";

  /** A mocked fetch: `pages` issue lists (linked with rel="next"), POSTs recorded. */
  function mockFetch(pages: string[][], opts: { status?: number; throws?: boolean } = {}) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fn = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });
      if (opts.throws) throw new TypeError("fetch failed");
      if (opts.status) return new Response("{}", { status: opts.status });
      if (init?.method === "POST") return Response.json({ number: 1 }, { status: 201 });
      const page = Number(new URL(url).searchParams.get("page"));
      const headers = new Headers();
      if (page < pages.length) headers.set("link", `<${GITHUB_API}/x?page=${page + 1}>; rel="next", <${GITHUB_API}/x?page=${pages.length}>; rel="last"`);
      return Response.json(
        (pages[page - 1] ?? []).map((title) => ({ title })),
        { headers },
      );
    }) as typeof fetch;
    return { fn, calls };
  }

  it("is null without a token or a repository (or a malformed one)", () => {
    const { fn } = mockFetch([]);
    expect(githubClient({ fetch: fn, token: undefined, repo: "o/r" })).toBeNull();
    expect(githubClient({ fetch: fn, token: " ", repo: "o/r" })).toBeNull();
    expect(githubClient({ fetch: fn, token: TOKEN, repo: undefined })).toBeNull();
    expect(githubClient({ fetch: fn, token: TOKEN, repo: "no-slash" })).toBeNull();
  });

  it("lists every page of open and closed issues with the label, with a Bearer token", async () => {
    const { fn, calls } = mockFetch([["A", "B"], ["C"], ["D"]]);
    const client = githubClient({ fetch: fn, token: TOKEN, repo: "owner/repo" })!;
    expect(await client.listIssueTitles("marker-owed")).toEqual(["A", "B", "C", "D"]);
    expect(calls).toHaveLength(3);
    const u = new URL(calls[0]!.url);
    expect(`${u.origin}${u.pathname}`).toBe(`${GITHUB_API}/repos/owner/repo/issues`);
    expect(u.searchParams.get("state")).toBe("all");
    expect(u.searchParams.get("labels")).toBe("marker-owed");
    expect(u.searchParams.get("per_page")).toBe("100");
    expect(calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(headers.Accept).toBe("application/vnd.github+json");
    expect(calls.every((c) => !c.url.includes(TOKEN))).toBe(true);
  });

  it("creates an issue with POST and a JSON body", async () => {
    const { fn, calls } = mockFetch([]);
    const client = githubClient({ fetch: fn, token: TOKEN, repo: "owner/repo" })!;
    await client.createIssue({ title: "Marker owed: USD/TRY 2026-11-27", body: "b", labels: ["marker-owed"] });
    expect(calls[0]!.url).toBe(`${GITHUB_API}/repos/owner/repo/issues`);
    expect(calls[0]!.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ title: "Marker owed: USD/TRY 2026-11-27", body: "b", labels: ["marker-owed"] });
  });

  it("throws on a non-2xx answer or a network error, naming the status but never the token", async () => {
    for (const opts of [{ status: 401 }, { status: 500 }, { throws: true }]) {
      const client = githubClient({ fetch: mockFetch([], opts).fn, token: TOKEN, repo: "owner/repo" })!;
      const list = await client.listIssueTitles("marker-owed").catch((e: Error) => e);
      const create = await client.createIssue({ title: "t", body: "b", labels: [] }).catch((e: Error) => e);
      for (const e of [list, create]) {
        expect(e).toBeInstanceOf(Error);
        expect((e as Error).message).not.toContain(TOKEN);
        if (opts.status) expect((e as Error).message).toContain(`HTTP ${opts.status}`);
      }
    }
  });

  it("end to end with the alerts: an API failure is logged and nothing throws", async () => {
    const client = githubClient({ fetch: mockFetch([], { status: 503 }).fn, token: TOKEN, repo: "owner/repo" });
    const { summary, log } = await run([move("USD/TRY", "2026-11-27")], [], client);
    expect(summary.status).toBe("failed");
    expect(log.join("\n")).toContain("HTTP 503");
    expect(log.join("\n")).not.toContain(TOKEN);
  });
});
