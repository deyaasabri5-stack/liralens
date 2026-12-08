# Calendars

This folder holds the two holiday calendars (`tcmb.json`, `target.json`) and the Upcoming Event
calendar (`events.json`, below).

## Holiday calendars

Hand-edited. Each file is validated by the `CalendarFile` schema in `src/lib/data/schemas.ts`
(one entry per source and year, real `YYYY-MM-DD` dates inside that year, strictly ascending) and
by `tests/unit/calendar-files.test.ts`. The finance core (`src/lib/analytics/freshness.ts`) uses
them so that a source's own holidays never count as missed publishing days. Weekends never count
anyway; holidays that fall on a weekend are still listed so each year is complete.

The years in each file must be contiguous. A year that is not listed makes the freshness check
throw rather than guess, so **add the next year before it starts** (both files).

### `tcmb.json` (source `TCMB_EVDS`)

Turkish official holidays under Law 2429 (*Ulusal Bayram ve Genel Tatiller Hakkında Kanun*),
plus the religious-holiday dates announced by the Diyanet İşleri Başkanlığı. The half-day eves are
**not** listed: EVDS has a Rate on every weekday eve (see "Half-day eves" below).

| Holiday | 2026 | 2027 |
| --- | --- | --- |
| New Year's Day | 01-01 | 01-01 |
| Ramazan Bayramı, days 1–3 | 03-20 to 03-22 | 03-09 to 03-11 |
| National Sovereignty and Children's Day | 04-23 | 04-23 |
| Labour and Solidarity Day | 05-01 | 05-01 |
| Commemoration of Atatürk, Youth and Sports Day | 05-19 | 05-19 |
| Kurban Bayramı, days 1–4 | 05-27 to 05-30 | 05-16 to 05-19 |
| Democracy and National Unity Day | 07-15 | 07-15 |
| Victory Day | 08-30 | 08-30 |
| Republic Day | 10-29 | 10-29 |

In 2027, 19 May is both a Kurban Bayramı day and Youth and Sports Day; it is listed once.

Sources:

- Law 2429 (Resmî Gazete 17284, 19.03.1981): <https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=2429&MevzuatTur=1&MevzuatTertip=5>
- Diyanet religious days 2026: <https://vakithesaplama.diyanet.gov.tr/dinigunler.php?yil=2026>
  (checked 2026-11-30: arefe 19 March, Ramazan Bayramı 20–22 March; arefe 26 May, Kurban Bayramı 27–30 May)
- Diyanet religious days 2027: <https://vakithesaplama.diyanet.gov.tr/icerik.php?icerik=154>
  (checked 2026-11-30: arefe 8 March, Ramazan Bayramı 9–11 March; arefe 15 May, Kurban Bayramı 16–19 May)

#### Half-day eves: EVDS publishes on them (checked live 2026-12-08)

The story asked to list a half-day eve only if TCMB does not publish its indicative rates on it. The
live EVDS query of 2026-12-08 (agent-observed, `TP.DK.USD.A`, `TP.DK.EUR.A`, `TP.DK.KWD.A`) has a
Rate on every weekday eve checked from 2021 to 2026, each different from the day before:
2021-05-12, 2021-07-19, 2021-10-28, 2022-07-08, 2022-10-28, 2023-04-20, 2023-06-27, 2024-04-09,
2024-10-28, 2025-06-05, 2025-10-28, 2026-03-19, 2026-05-26 and 2026-10-28 (USD/TRY 2026-03-19:
44.1325, after 44.1207 on 03-18). So the eves were removed from this file.

Why a third-party archive showed no table on those dates (the earlier evidence, bigpara.hurriyet.com.tr,
2025-10-28, 2026-03-19, 2026-05-26): EVDS dates each indicative rate by the day it applies to. The
2026-12-08 row was already in EVDS at 15:01 Istanbul time that day, before the 15:30 announcement,
and the first working day after each holiday repeats the eve's value exactly. So the table announced
at 15:30 on a working day is the EVDS Rate of the next working day; no table is announced on an eve
afternoon (the half day ends at noon), which a site listing tables by announcement date shows as a
gap on the eve.

### `target.json` (source `ECB`)

ECB euro reference rates are published on TARGET (T2) working days. T2 is closed on Saturdays,
Sundays, 1 January, Good Friday, Easter Monday, 1 May, 25 December and 26 December.

| Holiday | 2026 | 2027 |
| --- | --- | --- |
| New Year's Day | 01-01 | 01-01 |
| Good Friday | 04-03 | 03-26 |
| Easter Monday | 04-06 | 03-29 |
| Labour Day | 05-01 | 05-01 |
| Christmas Day | 12-25 | 12-25 |
| 26 December | 12-26 | 12-26 |

Source: ECB, T2 operating days, <https://www.ecb.europa.eu/paym/target/t2/html/index.en.html>
(checked 2026-11-30). Easter Sunday is 5 April 2026 and 28 March 2027.

## `events.json` (Upcoming Events, Story 4.1)

Hand-edited: the one file in `data/` the pipeline reads but never writes (`pipeline/run.ts`
validates it at the start of every run; a missing or invalid file only logs a warning there, since
the rates do not depend on it). The build validates
it with the `UpcomingCalendarFile` schema in `src/lib/data/schemas.ts` and publishes it unchanged at
`/data/calendar/events.json`; `tests/unit/upcoming-calendar.test.ts` checks it in CI.

Rules (a failure names the entry by index and id, e.g.
`entry 2 (cpi-release-2026-12-03): dates out of order`):

- Each entry is exactly `{ "id", "type", "date", "officialUrl" }`; no other field.
- `type` is `tcmb-decision` or `cpi-release` (the Event type names, verbatim).
- `date` is a real `YYYY-MM-DD` date: the Istanbul local date of the release or decision.
- `id` is `{type}-{date}`, e.g. `tcmb-decision-2026-12-10`; ids are unique.
- Entries are sorted by date, ascending; on the same date `tcmb-decision` comes before `cpi-release`.
- `officialUrl` is an `https:` URL (no user name, password or port) whose host matches the type:
  `tcmb.gov.tr` (or a subdomain) for `tcmb-decision`, `tuik.gov.tr` (or a subdomain) for
  `cpi-release`. Always use the type's calendar page (listed in `src/lib/calendars.ts`), because a
  decision's own page only exists after the decision.
- Only scheduled dates copied from the official calendars below. Never an invented date and never
  an unscheduled event (elections, geopolitics). An empty list `[]` is valid.

Sources (checked 2026-12-01 by the agent; **not yet checked by the builder**):

- TCMB, *Para Politikası Kurulu Toplantıları ve Rapor Takvimi*:
  <https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/main+menu/duyurular/takvim>
  (column "Para Politikası Kurulu Toplantı Kararı"). Dates from 2026-12-01: 2026-12-10, 2027-01-21,
  2027-03-18, 2027-04-22, 2027-06-10. The page lists no 2027 dates after June.
- TÜİK, *Ulusal Veri Yayımlama Takvimi*: <https://www.tuik.gov.tr/Kurumsal/Veri_Takvimi>
  (data from <https://www.tuik.gov.tr/Kurumsal/GetYillikHaberBulteniListesi?yil=2026>). "Tüketici
  Fiyat Endeksi (TÜFE)" on 2026-12-03. The 2027 list (`?yil=2027`) is still empty.

**To do: add the TÜİK 2027 CPI release dates and the TCMB decision dates for the second half of
2027 as soon as each is published.** The builder should also re-open both pages and confirm the
dates above.
