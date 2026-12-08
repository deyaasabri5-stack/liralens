import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ECB_BASE_URL } from "../../pipeline/config";
import { ecbDataUrl, ecbQuoteCodes, parseCsv, parseEcbCsv, seriesId } from "../../pipeline/ecb";
import { fetchEcbRates } from "../../pipeline/fetch-ecb";
import { ECB_FIXTURE, fixtureFetch } from "./pipeline-helpers";

describe("ECB URL builder", () => {
  it("asks for TRY, USD and GBP per EUR, daily, for the requested range only, as SDMX-CSV", () => {
    expect(ecbQuoteCodes()).toEqual(["TRY", "USD", "GBP"]);
    expect(ecbDataUrl(ecbQuoteCodes(), "2026-11-26", "2026-11-27")).toBe(
      `${ECB_BASE_URL}EXR/D.TRY+USD+GBP.EUR.SP00.A?startPeriod=2026-11-26&endPeriod=2026-11-27&format=csvdata&detail=dataonly`,
    );
    expect(ECB_BASE_URL).toBe("https://data-api.ecb.europa.eu/service/data/");
    expect(seriesId("TRY")).toBe("EXR.D.TRY.EUR.SP00.A");
  });
});

describe("ECB SDMX-CSV parser", () => {
  it("handles quoted fields, doubled quotes, CRLF and a trailing newline", () => {
    expect(parseCsv('a,"b,c","d ""e"""\r\n1,2,3\n')).toEqual([
      ["a", "b,c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });

  it("reads currency, date and value by column name, in any column order", () => {
    const csv = "﻿OBS_VALUE,TIME_PERIOD,TITLE,CURRENCY_DENOM,CURRENCY\r\n49.5,2026-11-26,\"Turkish lira, euro\",EUR,TRY\r\n,2026-11-27,x,EUR,TRY\r\n1.1,2026-11-26,x,USD,EUR\r\n";
    expect(parseEcbCsv(csv)).toEqual([
      { date: "2026-11-26", currency: "TRY", value: 49.5 },
      { date: "2026-11-27", currency: "TRY", value: null },
    ]);
  });

  it("returns null for a body without the SDMX-CSV columns", () => {
    expect(parseEcbCsv("<html>maintenance</html>")).toBeNull();
    expect(parseEcbCsv("")).toBeNull();
  });

  it("parses the synthetic fixture", () => {
    const obs = parseEcbCsv(readFileSync(ECB_FIXTURE, "utf8"))!;
    expect(obs.length).toBeGreaterThan(0);
    expect(obs.some((o) => o.date === "2026-12-25")).toBe(false);
    expect(new Set(obs.map((o) => o.currency))).toEqual(new Set(["TRY", "USD", "GBP"]));
  });
});

describe("fetchEcbRates", () => {
  it("makes no request for no dates", async () => {
    const f = fixtureFetch();
    expect(await fetchEcbRates([], { fetch: f.fetch })).toEqual({ status: "ok", records: [] });
    expect(f.calls).toHaveLength(0);
  });

  it("returns TRY, USD and GBP per EUR for the requested dates only, in one request", async () => {
    const f = fixtureFetch();
    const result = await fetchEcbRates(["2026-11-30", "2026-11-26"], { fetch: f.fetch });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.url).toContain("startPeriod=2026-11-26&endPeriod=2026-11-30");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.records.map((r) => `${r.date} ${r.currency}`)).toEqual([
      "2026-11-26 TRY",
      "2026-11-26 USD",
      "2026-11-26 GBP",
      "2026-11-30 TRY",
      "2026-11-30 USD",
      "2026-11-30 GBP",
    ]);
    expect(result.records.every((r) => r.value > 0)).toBe(true);
  });

  it("throws on a client 4xx (exit 1, not unavailable), naming the status", async () => {
    for (const status of [400, 401, 403]) {
      const f = (async () => new Response("No results found.", { status })) as typeof fetch;
      await expect(fetchEcbRates(["2026-11-26"], { fetch: f })).rejects.toThrow(new RegExp(`ECB: HTTP ${status}`));
    }
  });

  it("treats a 404 (the ECB's empty-range answer) as ok with no records", async () => {
    const f = (async () => new Response("No results found.", { status: 404 })) as typeof fetch;
    expect(await fetchEcbRates(["2026-11-26"], { fetch: f })).toEqual({ status: "ok", records: [] });
  });

  it("treats an empty 200 body (the live ECB answer for a range with no data yet) as ok with no records", async () => {
    for (const body of ["", "\r\n", "  "]) {
      const f = (async () => new Response(body, { status: 200, headers: { "content-type": "text/csv" } })) as typeof fetch;
      expect(await fetchEcbRates(["2026-12-08"], { fetch: f })).toEqual({ status: "ok", records: [] });
    }
  });

  it("is unavailable on a 408 or 429 (throttled)", async () => {
    for (const status of [408, 429]) {
      const f = (async () => new Response("slow down", { status })) as typeof fetch;
      const result = await fetchEcbRates(["2026-11-26"], { fetch: f });
      expect(result).toEqual({ status: "unavailable", reason: expect.stringMatching(new RegExp(`HTTP ${status}`)) });
    }
  });

  it("is unavailable on a 5xx, a timeout, a network error or a garbled body", async () => {
    const answers: (() => Promise<Response>)[] = [
      async () => new Response("down", { status: 503 }),
      async () => {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      },
      async () => {
        throw new TypeError("fetch failed");
      },
      async () => new Response("<html>oops</html>"),
      async () => new Response("CURRENCY,CURRENCY_DENOM,TIME_PERIOD,OBS_VALUE\r\nTRY,EUR,2026-11-26,abc\r\n"),
      async () => new Response("CURRENCY,CURRENCY_DENOM,TIME_PERIOD,OBS_VALUE\r\nTRY,EUR,26-11-2026,49\r\n"),
      async () => new Response("CURRENCY,CURRENCY_DENOM,TIME_PERIOD,OBS_VALUE\r\nTRY,EUR,2026-11-26,49\r\nTRY,EUR,2026-11-26,49\r\n"),
    ];
    for (const answer of answers) {
      const result = await fetchEcbRates(["2026-11-26"], { fetch: answer as typeof fetch });
      expect(result.status).toBe("unavailable");
    }
  });
});
