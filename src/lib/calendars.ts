/**
 * Type-level facts for the Upcoming Events (Epic 4, Story 4.1): the one place that maps each
 * Upcoming Event type to its official calendar page, its i18n label keys and the Event type its
 * past-effects link highlights on the History Chart. Components never hard-code these.
 *
 * Dependency-free (type imports only), so browser code can use it.
 */
import type { EventTypeName } from "./content/event-types.ts";
import type { MessageKey } from "../i18n/t.ts";

/** The official host of each Upcoming Event type: its `officialUrl` must be on it or a subdomain. */
export const OFFICIAL_HOST: Readonly<Record<UpcomingEventType, string>> = {
  "tcmb-decision": "tcmb.gov.tr",
  "cpi-release": "tuik.gov.tr",
};

/** The Event types that appear in `data/calendar/events.json`, verbatim from `EVENT_TYPES`. */
export const UPCOMING_EVENT_TYPES = ["tcmb-decision", "cpi-release"] as const satisfies readonly EventTypeName[];

export type UpcomingEventType = (typeof UPCOMING_EVENT_TYPES)[number];

export interface CalendarFacts {
  /** The official calendar page that lists the scheduled dates of this type. */
  readonly calendarUrl: string;
  /** Label of the official source link ("Source: TCMB calendar"). */
  readonly sourceLabelKey: MessageKey;
  /** Story 4.6: the source's short name in the Home "Coming up" caption ("TCMB", "TÜİK"). */
  readonly sourceNameKey: MessageKey;
  /** Label of the past-effects link ("Past rate decisions on the chart"). */
  readonly pastEffectsLabelKey: MessageKey;
  /** The Event type highlighted by the past-effects link (the type itself, D4). */
  readonly pastEffectsType: EventTypeName;
  /** Story 4.5: the chart's status line when markers of this type are highlighted ("Showing past TCMB rate decisions"). */
  readonly highlightStatusKey: MessageKey;
  /** Story 4.5: the status line when none of this type is marked in the drawn window. */
  readonly highlightNoneKey: MessageKey;
  /** Story 4.5: the text summary's count sentence for one highlighted marker ("1 TCMB rate decision is marked."). */
  readonly highlightCountOneKey: MessageKey;
  /** Story 4.5: the count sentence for `{n}` highlighted markers. */
  readonly highlightCountKey: MessageKey;
}

export const CALENDARS: Readonly<Record<UpcomingEventType, CalendarFacts>> = {
  "tcmb-decision": {
    calendarUrl: "https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/main+menu/duyurular/takvim",
    sourceLabelKey: "Calendar.sourceTcmb",
    sourceNameKey: "Calendar.nameTcmb",
    pastEffectsLabelKey: "Calendar.pastTcmb",
    pastEffectsType: "tcmb-decision",
    highlightStatusKey: "Chart.highlightTcmb",
    highlightNoneKey: "Chart.highlightNoneTcmb",
    highlightCountOneKey: "Chart.highlightCountTcmbOne",
    highlightCountKey: "Chart.highlightCountTcmb",
  },
  "cpi-release": {
    calendarUrl: "https://www.tuik.gov.tr/Kurumsal/Veri_Takvimi",
    sourceLabelKey: "Calendar.sourceTuik",
    sourceNameKey: "Calendar.nameTuik",
    pastEffectsLabelKey: "Calendar.pastTuik",
    pastEffectsType: "cpi-release",
    highlightStatusKey: "Chart.highlightTuik",
    highlightNoneKey: "Chart.highlightNoneTuik",
    highlightCountOneKey: "Chart.highlightCountTuikOne",
    highlightCountKey: "Chart.highlightCountTuik",
  },
};

/** The type-level facts of an Upcoming Event type. */
export function calendarFor(type: UpcomingEventType): CalendarFacts {
  return CALENDARS[type];
}

/** Hostnames an `officialUrl` may use, each also allowing its subdomains. */
export const OFFICIAL_HOSTS: readonly string[] = Object.values(OFFICIAL_HOST);

/**
 * True when `url` is an `https:` URL whose hostname is one of `hosts` (default: every official
 * host) or a subdomain, checked on the parsed hostname (never a substring), so `evil-tcmb.gov.tr`
 * and `tcmb.gov.tr.evil.com` fail. A URL with surrounding whitespace, a user name, a password or a
 * port is never official.
 */
export function isOfficialUrl(url: string, hosts: readonly string[] = OFFICIAL_HOSTS): boolean {
  if (url !== url.trim()) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.username !== "" || parsed.password !== "" || parsed.port !== "") return false;
  const host = parsed.hostname;
  return hosts.some((h) => host === h || host.endsWith(`.${h}`));
}
