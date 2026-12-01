import { describe, expect, it } from "vitest";
import { parseChartQuery, withoutTypeParam } from "../../src/lib/chart-query";

describe("parseChartQuery (Story 4.5)", () => {
  it("past-effects link: range=all, type=tcmb-decision", () => {
    expect(parseChartQuery("?range=all&type=tcmb-decision")).toEqual({ range: "All", type: "tcmb-decision" });
  });

  it("CPI link: range=all, type=cpi-release", () => {
    expect(parseChartQuery("?range=all&type=cpi-release")).toEqual({ range: "All", type: "cpi-release" });
  });

  it("maps every lowercase range to its chip, with or without the leading ?", () => {
    expect(parseChartQuery("range=1m").range).toBe("1M");
    expect(parseChartQuery("?range=1y").range).toBe("1Y");
    expect(parseChartQuery("?range=5y").range).toBe("5Y");
    expect(parseChartQuery("?range=all").range).toBe("All");
  });

  it("a known type alone keeps the default range (null)", () => {
    expect(parseChartQuery("?type=tcmb-decision")).toEqual({ range: null, type: "tcmb-decision" });
  });

  it("unknown range is ignored; the type still applies", () => {
    expect(parseChartQuery("?range=10y&type=tcmb-decision")).toEqual({ range: null, type: "tcmb-decision" });
  });

  it.each(["foo", "crisis", "large-move", "other", "TCMB-DECISION", "", "tcmb-decision "])("type %j is ignored", (type) => {
    expect(parseChartQuery(`?type=${encodeURIComponent(type)}`).type).toBeNull();
  });

  it.each(["ALL", "All", "1M", "", "constructor", "toString", "__proto__"])("range %j is ignored", (range) => {
    expect(parseChartQuery(`?range=${encodeURIComponent(range)}`).range).toBeNull();
  });

  it("repeated keys: the first wins", () => {
    expect(parseChartQuery("?range=all&range=1m").range).toBe("All");
    expect(parseChartQuery("?type=cpi-release&type=tcmb-decision").type).toBe("cpi-release");
    expect(parseChartQuery("?type=foo&type=tcmb-decision").type).toBeNull();
  });

  it("no query: nothing", () => {
    expect(parseChartQuery("")).toEqual({ range: null, type: null });
    expect(parseChartQuery("?event=2023-06-fixture-rate-decision")).toEqual({ range: null, type: null });
  });
});

describe("withoutTypeParam (Story 4.5, D2)", () => {
  it("drops only type, keeping the other parameters in order and the hash", () => {
    expect(withoutTypeParam("https://x.test/en/currency/usd/?range=all&type=cpi-release&event=x#h")).toBe(
      "https://x.test/en/currency/usd/?range=all&event=x#h",
    );
  });

  it("past-effects link: back to range=all", () => {
    expect(withoutTypeParam("https://x.test/tr/currency/usd/?range=all&type=tcmb-decision")).toBe("https://x.test/tr/currency/usd/?range=all");
  });

  it("drops an emptied query with its ?", () => {
    expect(withoutTypeParam("https://x.test/en/currency/usd/?type=tcmb-decision")).toBe("https://x.test/en/currency/usd/");
    expect(withoutTypeParam("https://x.test/en/currency/usd/?type=tcmb-decision#h")).toBe("https://x.test/en/currency/usd/#h");
  });

  it("drops every type, including an encoded key, and keeps other values as written", () => {
    expect(withoutTypeParam("/en/currency/usd/?type=a&q=a%20b+c&t%79pe=b&typed=1")).toBe("/en/currency/usd/?q=a%20b+c&typed=1");
  });

  it("drops a bare ?type (no =) and an empty type= segment", () => {
    expect(withoutTypeParam("/en/currency/usd/?type")).toBe("/en/currency/usd/");
    expect(withoutTypeParam("/en/currency/usd/?range=all&type")).toBe("/en/currency/usd/?range=all");
    expect(withoutTypeParam("/en/currency/usd/?type=&range=all")).toBe("/en/currency/usd/?range=all");
    expect(withoutTypeParam("/en/currency/usd/?range=all&type=#h")).toBe("/en/currency/usd/?range=all#h");
  });

  it("leaves an address without a query (or with ? only in the hash) unchanged", () => {
    expect(withoutTypeParam("https://x.test/en/currency/usd/")).toBe("https://x.test/en/currency/usd/");
    expect(withoutTypeParam("https://x.test/en/currency/usd/#a?type=x")).toBe("https://x.test/en/currency/usd/#a?type=x");
  });
});
