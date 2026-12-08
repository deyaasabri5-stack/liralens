import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EVDS_BASE_URL } from "../../pipeline/config";
import { dateChunks, fromEvdsDate, istanbulToday, toEvdsDate } from "../../pipeline/evds";
import { parseEarliest, parseName, runProbe, unitFlag, type ProbeDeps } from "../../pipeline/scripts/probe-evds";

const root = fileURLToPath(new URL("../..", import.meta.url));

const KEY = "s3cr3t-test-key-123";

interface Call {
  url: string;
  headers: Record<string, string>;
}

function harness(earliestFor: (series: string) => string = () => "02-01-2005") {
  const calls: Call[] = [];
  const out: string[] = [];
  const fetchMock = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const series = /(?:series|code)=([^&]+)/.exec(url)?.[1] ?? "";
    if (url.includes("serieList")) {
      return Response.json([{ SERIE_CODE: series, SERIE_NAME_ENG: `(${series}) Buying, 1 unit` }]);
    }
    const field = series.replaceAll(".", "_");
    return Response.json({
      totalCount: 3,
      items: [
        { Tarih: "01-01-2005", [field]: null },
        { Tarih: earliestFor(series), [field]: "1.3363" },
        { Tarih: "27-11-2026", [field]: "50.71" },
      ],
    });
  }) as typeof fetch;
  const deps: ProbeDeps = {
    fetch: fetchMock,
    log: (s) => out.push(s),
    error: (s) => out.push(s),
    today: "2026-11-30",
  };
  return { calls, out, deps };
}

describe("probe-evds", () => {
  it("exits 1 with a clear message when EVDS_KEY is unset, without fetching", async () => {
    const h = harness();
    expect(await runProbe({}, h.deps)).toBe(1);
    expect(await runProbe({ EVDS_KEY: "  " }, h.deps)).toBe(1);
    expect(h.calls).toHaveLength(0);
    expect(h.out.join("\n")).toMatch(/EVDS_KEY is not set/);
  });

  it("sends the key only in the `key` header, at the configured base URL", async () => {
    const h = harness();
    expect(await runProbe({ EVDS_KEY: KEY }, h.deps)).toBe(0);
    expect(h.calls.length).toBeGreaterThan(0);
    for (const c of h.calls) {
      expect(c.headers).toEqual({ key: KEY });
      expect(c.url.startsWith(EVDS_BASE_URL)).toBe(true);
      expect(c.url).not.toContain(KEY);
    }
    const dataCalls = h.calls.filter((c) => !c.url.includes("serieList"));
    expect(dataCalls.length).toBeGreaterThan(0);
    for (const c of dataCalls) expect(c.url).toContain("startDate=01-01-1990");
  });

  it("queries every direct Launch Currency series and reports its earliest date", async () => {
    const h = harness();
    await runProbe({ EVDS_KEY: KEY }, h.deps);
    const text = h.out.join("\n");
    for (const code of ["USD", "EUR", "GBP", "AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD"]) {
      expect(text).toContain(`| ${code} | TP.DK.${code}.A |`);
    }
    expect(text).toContain("2005-01-02");
    expect(text).toContain("| USD | TP.DK.USD.A | (TP.DK.USD.A) Buying, 1 unit | ok (per 1) |");
    expect(text).not.toMatch(/\| (JOD|BHD|OMR|TRY) \|/);
  });

  it("finds the true start despite the EVDS 1000-row cap: oldest ranges first, stops at the first value", async () => {
    // A fake EVDS3: one row per calendar day, values from 2005-01-03, and, like the live service,
    // only the LAST 1000 rows of a longer range. One 1990..today request would report 2024.
    const urls: string[] = [];
    const out: string[] = [];
    const iso = (m: RegExpExecArray) => `${m[3]}-${m[2]}-${m[1]}`;
    const capped = (async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      const series = /(?:series|code)=([^&]+)/.exec(url)?.[1] ?? "";
      if (url.includes("serieList")) return Response.json([{ SERIE_CODE: series, SERIE_NAME_ENG: `(${series}) Buying` }]);
      const items: Record<string, unknown>[] = [];
      const end = iso(/endDate=(\d{2})-(\d{2})-(\d{4})/.exec(url)!);
      for (let d = iso(/startDate=(\d{2})-(\d{2})-(\d{4})/.exec(url)!); d <= end; d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) {
        items.push({ Tarih: toEvdsDate(d), [series.replaceAll(".", "_")]: d >= "2005-01-03" ? "1.3363" : null });
      }
      const kept = items.slice(-1000);
      return Response.json({ totalCount: kept.length, items: kept });
    }) as typeof fetch;
    const deps: ProbeDeps = { fetch: capped, log: (s) => out.push(s), error: (s) => out.push(s), today: "2026-12-08" };
    expect(await runProbe({ EVDS_KEY: KEY }, deps)).toBe(0);
    expect(out.join("\n")).toContain("| USD | TP.DK.USD.A | (TP.DK.USD.A) Buying | ok (per 1) | 2005-01-03 | 1.3363 |  |");
    const usd = urls.filter((u) => u.includes("series=TP.DK.USD.A&"));
    expect(usd[0]).toContain("startDate=01-01-1990");
    expect(usd.at(-1)).not.toContain("endDate=08-12-2026"); // stopped early, at the range holding 2005-01-03
    expect(usd).toHaveLength(dateChunks("1990-01-01", "2026-12-08").findIndex(([, b]) => b >= "2005-01-03") + 1);
  });

  it("never prints the key, even when an error message contains it", async () => {
    const h = harness();
    h.deps.fetch = (async () => {
      throw new Error(`connection failed with key ${KEY}`);
    }) as typeof fetch;
    expect(await runProbe({ EVDS_KEY: KEY }, h.deps)).toBe(1);
    expect(h.out.join("\n")).not.toContain(KEY);
    expect(h.out.join("\n")).toContain("***");
  });

  it("exits 2 when Outlook-currency history starts after 2005-01-03", async () => {
    const h = harness((s) => (s === "TP.DK.GBP.A" ? "04-01-2010" : "02-01-2005"));
    expect(await runProbe({ EVDS_KEY: KEY }, h.deps)).toBe(2);
    expect(h.out.join("\n")).toMatch(/history does not reach 2005-01-03 for GBP/);
  });

  it("exits 1 on an HTTP error", async () => {
    const h = harness();
    h.deps.fetch = (async () => new Response("nope", { status: 403 })) as typeof fetch;
    expect(await runProbe({ EVDS_KEY: KEY }, h.deps)).toBe(1);
  });

  it("parses EVDS dates and skips empty values", () => {
    expect(toEvdsDate("2005-01-03")).toBe("03-01-2005");
    expect(fromEvdsDate("03-01-2005")).toBe("2005-01-03");
    expect(fromEvdsDate("2005-01-03")).toBeNull();
    const body = { items: [{ Tarih: "03-01-2005", TP_DK_USD_A: null }, { Tarih: "04-01-2005", TP_DK_USD_A: "1.35" }] };
    expect(parseEarliest(body, "TP.DK.USD.A")).toEqual({ date: "2005-01-04", value: 1.35 });
    expect(parseEarliest({}, "TP.DK.USD.A")).toBeNull();
  });

  it("accepts history starting exactly on 2005-01-03", async () => {
    const h = harness(() => "03-01-2005");
    expect(await runProbe({ EVDS_KEY: KEY }, h.deps)).toBe(0);
  });

  it("still prints the history verdict when a series fails, and exit 1 wins", async () => {
    const h = harness((s) => (s === "TP.DK.EUR.A" ? "04-01-2010" : "02-01-2005"));
    const inner = h.deps.fetch;
    h.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
      String(input).includes("TP.DK.KWD.A") && !String(input).includes("serieList")
        ? new Response("down", { status: 503 })
        : inner(input, init)) as typeof fetch;
    expect(await runProbe({ EVDS_KEY: KEY }, h.deps)).toBe(1);
    const text = h.out.join("\n");
    expect(text).toMatch(/history does not reach 2005-01-03 for EUR/);
    expect(text).toMatch(/HTTP 503/);
  });

  it("reports a non-JSON response clearly", async () => {
    const h = harness();
    h.deps.fetch = (async () => new Response("<html>maintenance</html>", { status: 200 })) as typeof fetch;
    expect(await runProbe({ EVDS_KEY: KEY }, h.deps)).toBe(1);
    expect(h.out.join("\n")).toMatch(/non-JSON response/);
  });

  it("passes an abort signal with every request", async () => {
    const h = harness();
    const signals: unknown[] = [];
    const inner = h.deps.fetch;
    h.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      signals.push(init?.signal);
      return inner(input, init);
    }) as typeof fetch;
    await runProbe({ EVDS_KEY: KEY }, h.deps);
    expect(signals.length).toBeGreaterThan(0);
    for (const sig of signals) expect(sig).toBeInstanceOf(AbortSignal);
  });

  it("reads the series name, preferring English", () => {
    expect(parseName([{ SERIE_NAME_ENG: "Buying, 1 unit", SERIE_NAME: "Alış" }])).toBe("Buying, 1 unit");
    expect(parseName([{ SERIE_NAME: "Alış" }])).toBe("Alış");
    expect(parseName({ SERIE_NAME_ENG: "x" })).toBeNull();
    expect(parseName([])).toBeNull();
  });

  it("flags names that carry a multiplier other than 1, or no name at all", () => {
    expect(unitFlag("(USD) Buying, 1 unit")).toBe("ok (per 1)");
    // Live EVDS3 names (2026-12-08): no number means per 1 unit; a multiplier is written out.
    expect(unitFlag("(USD) US Dollar (Buying) (Archive)")).toBe("ok (per 1)");
    expect(unitFlag("(KZT)  Kazakhstan  Tenge  (Buying) (Archive)")).toBe("ok (per 1)");
    expect(unitFlag("(JPY) 100 Japanese Yen (Buying) (Archive)")).toBe("CHECK UNIT");
    expect(unitFlag("(IRR) 100 Iranian Riyal (Buying) (Archive)")).toBe("CHECK UNIT");
    expect(unitFlag("(JPY) Buying, 100 units")).toBe("CHECK UNIT");
  });

  it("computes today in Europe/Istanbul", () => {
    expect(istanbulToday(new Date("2026-11-30T21:30:00Z"))).toBe("2026-12-01");
    expect(istanbulToday(new Date("2026-11-30T20:59:00Z"))).toBe("2026-11-30");
  });

  it("exits 1 from the command line when EVDS_KEY is empty", () => {
    const res = spawnSync(process.execPath, ["pipeline/scripts/probe-evds.ts"], {
      cwd: root,
      env: { ...process.env, EVDS_KEY: "" },
      encoding: "utf8",
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("EVDS_KEY is not set");
  });
});
