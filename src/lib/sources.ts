/**
 * The one registry of Data Sources (AD-14, NFR-C1).
 *
 * Only licensed sources belong here. Captions and the Sources & Method page read this file;
 * the `source` field of every Rate record must be one of `RATE_SOURCE_IDS`, and of every series
 * Observation one of these ids.
 * Adding an entry requires updating the allow-list test in tests/unit/sources.test.ts.
 *
 * `label` is per language too (TR approved by the user on 2026-12-07 for TÜİK). The AR and RU labels
 * (Story 7.2) are agent-written and not Language-Reviewed: they belong in the AR/RU Language Review,
 * but src/i18n/ui-review.json does not cover them (only ar.json and ru.json are hashed).
 * `usedFor`, `attribution` and `license` are shown on the Sources & Method page (Story 3.4) in TR and
 * EN; AR and RU show the EN text until Epic 7 (`localizedSourceText`). The TR texts are agent
 * translations awaiting language review (docs/pre-launch-checklist.md). `usedFor` names what the site
 * shows or is built to show: Story 6.4 added the Learn inflation and policy-rate charts.
 */
import type { ContentLang } from "./content/translation.ts";

/** A text in the two languages the registry is written in. */
export interface SourceText {
  readonly tr: string;
  readonly en: string;
}

/** A caption label: in all four languages (Story 7.2). */
export interface SourceLabelText extends SourceText {
  readonly ar: string;
  readonly ru: string;
}

export interface DataSource {
  /** Stable id stored in data files (`Rate.source`). */
  readonly id: string;
  /**
   * Short label for captions, e.g. "TCMB EVDS · 27 Nov 2026" (read it with `sourceLabel`). `label.en`
   * is the canonical form stored in data files (`Observation.sourceLabel`).
   */
  readonly label: SourceLabelText;
  /** What Lira Lens uses the source for, today. */
  readonly usedFor: SourceText;
  /** Attribution text that must accompany any number from this source. */
  readonly attribution: SourceText;
  /** The license condition we rely on, in one sentence (a summary of `termsUrl`). */
  readonly license: SourceText;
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
    label: { en: "TCMB EVDS", tr: "TCMB EVDS", ar: "TCMB EVDS", ru: "TCMB EVDS" },
    usedFor: {
      en: "The primary source of every Turkish lira Rate on Lira Lens, and of the TCMB policy rate shown in the Learn policy rate chart.",
      tr: "Lira Lens'teki her Türk lirası kurunun birincil kaynağı ve Öğren bölümündeki politika faizi grafiğinde gösterilen TCMB politika faizinin kaynağı.",
    },
    attribution: {
      en: "Source: Central Bank of the Republic of Türkiye (TCMB), Electronic Data Delivery System (EVDS): indicative forex buying rates and the TCMB policy rate.",
      tr: "Kaynak: Türkiye Cumhuriyet Merkez Bankası (TCMB), Elektronik Veri Dağıtım Sistemi (EVDS): gösterge niteliğindeki döviz alış kurları ve TCMB politika faizi.",
    },
    // EVDS terms of use §3 (docId=18).
    license: {
      en: "The data may be used and published with TCMB EVDS cited as the source, and no extra charge for the data may be passed on to users.",
      tr: "Veriler, kaynak olarak TCMB EVDS gösterilerek kullanılabilir ve yayımlanabilir; veriler için kullanıcılara ek bir ücret yansıtılamaz.",
    },
    url: "https://evds3.tcmb.gov.tr/",
    termsUrl: "https://evds3.tcmb.gov.tr/igmevdsms-dis/documents/showDocument?docId=18",
    termsCheckedOn: "2026-11-30",
  },
  {
    id: "ECB",
    label: { en: "ECB", tr: "ECB", ar: "ECB", ru: "ECB" },
    usedFor: {
      // No code compares EVDS with the ECB, so the card claims no cross-check (fact-check 2026-12-08).
      en: "A backup for days when TCMB EVDS has no Rate.",
      tr: "TCMB EVDS'de kur bulunmayan günler için yedek kaynak.",
    },
    attribution: {
      en: "Source: European Central Bank (ECB) euro foreign exchange reference rates.",
      tr: "Kaynak: Avrupa Merkez Bankası (ECB) euro referans döviz kurları.",
    },
    // ECB statistics usage policy.
    license: {
      en: "ECB statistics may be reused free of charge, for commercial or non-commercial purposes, provided the source is quoted and the data are not modified.",
      tr: "ECB istatistikleri, kaynak belirtildiği ve veriler değiştirilmediği sürece ticari olsun ya da olmasın ücretsiz yeniden kullanılabilir.",
    },
    url: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html",
    termsUrl: "https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html",
    termsCheckedOn: "2026-11-30",
  },
  {
    // Story 5.7: the survey is delivered through EVDS, so `url`, `termsUrl` and `termsCheckedOn` are
    // the EVDS ones. Whether the EVDS terms cover the survey is a pre-launch human check
    // (docs/pre-launch-checklist.md), as are the TR texts (agent drafts). Never a Rate source.
    id: "TCMB_SURVEY",
    label: {
      en: "TCMB Survey of Market Participants",
      tr: "TCMB Piyasa Katılımcıları Anketi",
      ar: "استطلاع TCMB لآراء المشاركين في السوق",
      ru: "Опрос участников рынка TCMB",
    },
    usedFor: {
      // The Outlook is held for launch (2026-12-08), so the card does not say the panel is shown.
      en: "The median year-end USD/TRY value expected by the professionals TCMB surveys. Lira Lens collects it for a USD/TRY Outlook panel that is not shown on the site at present; it is never used to calculate a Rate.",
      tr: "TCMB'nin anket yaptığı profesyonellerin yıl sonu için beklediği USD/TRY değerinin medyanı. Lira Lens bu değeri, şu anda sitede gösterilmeyen bir USD/TRY Görünümü paneli için toplar; hiçbir kurun hesaplanmasında kullanılmaz.",
    },
    attribution: {
      en: "Source: Central Bank of the Republic of Türkiye (TCMB), Survey of Market Participants, delivered through the Electronic Data Delivery System (EVDS).",
      tr: "Kaynak: Türkiye Cumhuriyet Merkez Bankası (TCMB), Elektronik Veri Dağıtım Sistemi (EVDS) üzerinden sunulan Piyasa Katılımcıları Anketi.",
    },
    // EVDS terms of use §3 (docId=18): the survey is delivered through EVDS.
    license: {
      en: "The survey is delivered through TCMB EVDS, whose terms allow the data to be used and published with TCMB EVDS cited as the source, and no extra charge for the data may be passed on to users.",
      tr: "Anket TCMB EVDS üzerinden sunulur; EVDS koşullarına göre veriler, kaynak olarak TCMB EVDS gösterilerek kullanılabilir ve yayımlanabilir; veriler için kullanıcılara ek bir ücret yansıtılamaz.",
    },
    url: "https://evds3.tcmb.gov.tr/",
    termsUrl: "https://evds3.tcmb.gov.tr/igmevdsms-dis/documents/showDocument?docId=18",
    termsCheckedOn: "2026-11-30",
  },
  {
    // Story 6.4: TÜİK consumer price (CPI) inflation, delivered through EVDS, so `url`, `termsUrl` and
    // `termsCheckedOn` are the EVDS ones. Whether TÜİK's own terms also apply is a pre-launch human
    // check (docs/pre-launch-checklist.md), as are the TR texts (agent drafts). Never a Rate source.
    id: "TUIK_EVDS",
    label: { en: "TÜİK via TCMB EVDS", tr: "TÜİK (TCMB EVDS üzerinden)", ar: "بيانات TÜİK عبر TCMB EVDS", ru: "TÜİK (через TCMB EVDS)" },
    usedFor: {
      en: "The annual consumer price (CPI) inflation rate shown in the Learn inflation chart.",
      tr: "Öğren bölümündeki enflasyon grafiğinde gösterilen yıllık tüketici fiyatları (TÜFE) enflasyonu.",
    },
    attribution: {
      en: "Source: Turkish Statistical Institute (TÜİK), consumer price index, delivered via the Central Bank of the Republic of Türkiye (TCMB) Electronic Data Delivery System (EVDS).",
      tr: "Kaynak: Türkiye İstatistik Kurumu (TÜİK), tüketici fiyat endeksi; Türkiye Cumhuriyet Merkez Bankası (TCMB) Elektronik Veri Dağıtım Sistemi (EVDS) üzerinden sunulur.",
    },
    // EVDS terms of use §3 (docId=18): the CPI series is delivered through EVDS.
    license: {
      en: "The CPI series is delivered through TCMB EVDS, whose terms allow the data to be used and published with TCMB EVDS cited as the source, and no extra charge for the data may be passed on to users.",
      tr: "TÜFE serisi TCMB EVDS üzerinden sunulur; EVDS koşullarına göre veriler, kaynak olarak TCMB EVDS gösterilerek kullanılabilir ve yayımlanabilir; veriler için kullanıcılara ek bir ücret yansıtılamaz.",
    },
    url: "https://evds3.tcmb.gov.tr/",
    termsUrl: "https://evds3.tcmb.gov.tr/igmevdsms-dis/documents/showDocument?docId=18",
    termsCheckedOn: "2026-11-30",
  },
] as const satisfies readonly DataSource[];

export type SourceId = (typeof SOURCES)[number]["id"];

/** Every source id, in registry order. */
export const SOURCE_IDS = SOURCES.map((s) => s.id) as [SourceId, ...SourceId[]];

/**
 * The sources a Rate may come from (Story 5.7): `Rate.source`, the `meta.json` source keys and the
 * holiday calendars. The survey and TÜİK CPI (Story 6.4) are not among them.
 */
export const RATE_SOURCE_IDS = ["TCMB_EVDS", "ECB"] as const satisfies readonly SourceId[];
export type RateSourceId = (typeof RATE_SOURCE_IDS)[number];

/** Look up a source by id; throws on an unknown id. */
export function sourceById(id: SourceId): (typeof SOURCES)[number] {
  const found = SOURCES.find((s) => s.id === id);
  if (!found) throw new Error(`Unknown data source: ${id}`);
  return found;
}

/**
 * `text` in `lang` when the text has that language, else EN: `usedFor`, `attribution` and `license`
 * exist only in TR and EN, so AR and RU read EN until Story 7.7; `label` has all four.
 */
export function localizedSourceText(text: SourceText & Partial<Record<ContentLang, string>>, lang: ContentLang): string {
  const own = Object.hasOwn(text, lang) ? text[lang] : undefined;
  return typeof own === "string" ? own : text.en;
}

/** The caption label of source `id` in `lang`. */
export function sourceLabel(id: SourceId, lang: ContentLang): string {
  return localizedSourceText(sourceById(id).label, lang);
}
