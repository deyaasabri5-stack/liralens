/**
 * The one registry of Data Sources (AD-14, NFR-C1).
 *
 * Only licensed sources belong here. Captions and the Sources & Method page read this file;
 * the `source` field of every Rate record must be one of these ids.
 * Adding an entry requires updating the allow-list test in tests/unit/sources.test.ts.
 */

export interface DataSource {
  /** Stable id stored in data files (`Rate.source`). */
  readonly id: string;
  /** Short label for captions, e.g. "TCMB EVDS · 27 Nov 2026". */
  readonly label: string;
  /** Attribution text that must accompany any number from this source. */
  readonly attribution: string;
  /** The license condition we rely on, in one sentence. */
  readonly license: string;
  /** Official page describing the source. */
  readonly url: string;
  /** The source's own terms-of-use document that `license` summarises. */
  readonly termsUrl: string;
  /** ISO date `termsUrl` was last read to confirm `license`. */
  readonly termsCheckedOn: string;
}

export const SOURCES = [
  {
    id: "TCMB_EVDS",
    label: "TCMB EVDS",
    attribution:
      "Source: Central Bank of the Republic of Türkiye (TCMB), Electronic Data Delivery System (EVDS), indicative forex buying rates.",
    license:
      "Free EVDS API access with a personal key; data may be republished with the source cited as TCMB EVDS.",
    url: "https://evds3.tcmb.gov.tr/",
    termsUrl: "https://evds3.tcmb.gov.tr/igmevdsms-dis/documents/showDocument?docId=18",
    termsCheckedOn: "2026-11-30",
  },
  {
    id: "ECB",
    label: "ECB",
    attribution: "Source: European Central Bank (ECB) euro foreign exchange reference rates.",
    license:
      "ECB statistics may be reused free of charge provided the source is acknowledged; reference rates are for information purposes only.",
    url: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html",
    termsUrl: "https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html",
    termsCheckedOn: "2026-11-30",
  },
] as const satisfies readonly DataSource[];

export type SourceId = (typeof SOURCES)[number]["id"];

/** Every source id, in registry order. */
export const SOURCE_IDS = SOURCES.map((s) => s.id) as [SourceId, ...SourceId[]];

/** Look up a source by id; throws on an unknown id. */
export function sourceById(id: SourceId): (typeof SOURCES)[number] {
  const found = SOURCES.find((s) => s.id === id);
  if (!found) throw new Error(`Unknown data source: ${id}`);
  return found;
}
