# Manual keyboard and screen-reader audit (Story 8.8)

This is a script for a person to follow, step by step. It covers the five user journeys (UJ-1 to
UJ-5) with only a keyboard, with VoiceOver on a Mac and an iPhone, and with TalkBack on an Android
phone if you have one. No agent has run any of it: every box below is empty on purpose. Tick a box
only after you have done the step yourself and heard or seen what it says.

The automated sweep (Story 8.7: axe, page structure, 44px targets, focus rings, reflow, reduced
motion) already runs in CI. It cannot hear speech. This audit is the part only a person can do.

When you are done, write the date and the result in
[`checklist.md` → NFR-4 — Manual keyboard and screen-reader audit (Story 8.8)](checklist.md#nfr-4--manual-keyboard-and-screen-reader-audit-story-88).

## 1. Before you start

### 1.1 Which build to use

The real build has no rates yet (the EVDS backfill is a live step), and its Events, Learn Articles
and trust pages are unreviewed drafts. So most journeys can only be walked on the **fixture build**,
which uses synthetic test data. The numbers you hear there are fake; check the *shape* of what is
said, not the value.

| Build | How to start it | Has rates and charts | Has Events, Outlook, What's Ahead, Learn | Has Arabic and Russian |
|---|---|---|---|---|
| Real build | `npm run build && npx astro preview --port 4322` → `http://localhost:4322/tr/` | No (shows "No official rate … yet") | No (drafts) | No |
| Fixture build | the command below → `http://localhost:4323/tr/` | Yes (synthetic, latest Rate Date 27 Nov 2026) | Yes | Yes |
| PR preview / production | the `pr-<n>-lira-lens.<account>.workers.dev` link the preview job posts, or the live domain after go-live | Only after the EVDS backfill | Only what is published | Only if enabled |

Start the fixture build from the `lira-lens/` folder (this is the same setup Playwright uses in
`playwright.config.ts`; it is a test build and never goes live):

```sh
export LL_DATA_DIR=tests/fixtures/site-data LL_EVENTS_DIR=tests/fixtures/site-events/events \
  LL_PAGES_DIR=tests/fixtures/site-pages LL_UPCOMING_DIR=tests/fixtures/site-upcoming/upcoming \
  LL_FIXED_DIR=tests/fixtures/site-fixed LL_LEARN_DIR=tests/fixtures/site-learn/learn \
  LL_OUT_DIR=dist-fixtures LL_BUILD_NOW=2026-11-30T09:00:00+03:00 \
  PUBLIC_LL_FIXTURE_LOCALES=ar,ru PUBLIC_LL_FIXTURE_ANALYTICS=umami \
  PUBLIC_LL_FIXTURE_ADS=on PUBLIC_LL_FIXTURE_DONATIONS=on
npx astro build && npx astro preview --port 4323 --ignore-lock
```

Open a new terminal afterwards (or run `unset` on those variables) before you run `npm run build`
again: `npm run lint` and `npm run build` refuse to run while the `PUBLIC_LL_FIXTURE_*` switches are
set.

To test on a phone, the phone and the computer must be on the same Wi-Fi. Start the preview with
`--host` added (`npx astro preview --port 4323 --host --ignore-lock`) and open
`http://<your computer's local IP>:4323/tr/` on the phone. A PR preview link is easier if the GitHub
repository is already live.

Notes on the fixture build:

- Its pages were built on 30 Nov 2026 with rates up to 27 Nov 2026. If your computer's date is later,
  the browser turns the Rate Date line ("Latest official rate: {date}.") into the **Stale banner** by
  itself. That is useful: step S-3 checks it.
- Ads and the donation link are switched on in this build only, with fake addresses. The Ad slot
  stays an empty labelled box and no ad loads.
- Arabic and Russian are switched on in this build only.

### 1.2 What to write down

For each step: tick the box if it passes. If it fails, file one GitHub issue (section 9) and write
the issue number next to the step. Keep a plain text file of what you heard, if that helps.

### 1.3 Which languages

Walk every journey in Turkish and in English. Walk them in Arabic and Russian only if `ar` or `ru` is
in `locales.enabled` in `site.config.ts` at launch. If not, mark those rows "not applicable (not
enabled)". UJ-4 is a Russian journey: if Russian is not enabled, do it in Turkish and English and mark
the Russian part not applicable.

## 2. Screen-reader primer

You only need a few commands. Practise them on any website for five minutes first.

### 2.1 VoiceOver on macOS (use Safari)

- Turn on and off: **Cmd + F5** (or press Touch ID three times quickly).
- "VO" means **Control + Option** held together.
- Next / previous item: **VO + →** / **VO + ←**.
- Click the item VoiceOver is on: **VO + Space**.
- Rotor (lists of headings, links, landmarks, form controls): **VO + U**, then ← → to pick a list,
  ↑ ↓ to pick an item, Enter to go there.
- Read from here: **VO + A**. Stop speech: **Control**.
- Plain **Tab** and **Shift + Tab** still move keyboard focus while VoiceOver is on. Inside the chart
  and the picker, use plain arrow keys (not VO + arrow). If plain arrows do nothing in the chart, try
  **VO + Shift + ↓** to "interact" with it, then the arrow keys, and note what happened (section 8,
  item D-1).
- Safari setting: Safari → Settings → Advanced → tick "Press Tab to highlight each item on a
  webpage". Without it, Tab skips links.

### 2.2 VoiceOver on iOS (use Safari)

- Turn on: Settings → Accessibility → VoiceOver. Easier: Settings → Accessibility → Accessibility
  Shortcut → VoiceOver, then press the side button three times to switch it on or off.
- Swipe right / left with one finger: next / previous item. Double-tap: activate.
- Rotor: turn two fingers on the screen like a dial. Pick "Headings" or "Links", then swipe up/down.
- Scroll: swipe up or down with three fingers.
- To drag something (the chart), double-tap and hold, then move your finger.

### 2.3 TalkBack on Android (use Chrome)

- Turn on: Settings → Accessibility → TalkBack. Or hold both volume keys for three seconds once the
  shortcut is set up.
- Swipe right / left: next / previous item. Double-tap: activate.
- Scroll: swipe up or down with two fingers.
- Reading controls (headings, links): swipe up then down in one movement, or use the TalkBack menu
  (swipe down then right, or a three-finger tap on newer versions).
- To drag (the chart), double-tap and hold, then move.

### 2.4 Keyboard only (desktop, any browser)

- **Tab** / **Shift + Tab**: next / previous control. **Enter** follows links and presses buttons.
  **Space** presses buttons and ticks radio chips.
- Watch for the focus ring: a clear outline around the focused control. It must be visible at every
  stop.
- Unplug or ignore the mouse. Every step must work without it.

## 3. Strings you should hear

These are the real templates from `src/i18n/en.json` and `src/i18n/tr.json`. `{…}` parts are filled
in with values. Arabic and Russian strings are in `src/i18n/ar.json` and `ru.json` under the same keys.

| What | Key | English | Turkish |
|---|---|---|---|
| Skip link | `Shell.skipToContent` | "Skip to content" | "İçeriğe geç" |
| Language switcher name | `LangSwitcher.label` + language name | "Language: English" | "Dil: Türkçe" |
| Converter result (live region, about 0.5 s after typing stops) | built in `src/lib/converter-view.ts` | "{amount} {from} = {amount} {to}, {source}, {date}" e.g. "2,500 TRY = 287.40 SAR, TCMB EVDS, 27 Nov 2026" | same pattern, Turkish number and date format |
| Converter amount field | `Converter.amountIn` | "Amount in {code}" | "{code} cinsinden tutar" |
| Converter currency chip | `Converter.chip` | "Currency: {name}, change" | "Para birimi: {name}, değiştir" |
| Converter swap | `Converter.swap` | "Swap currencies" | "Para birimlerinin yerini değiştir" |
| Converter bad input | `Converter.invalid` | "Enter a number like {example}" | "{example} gibi bir sayı girin" |
| Picker search field | `Picker.search` | "Search currencies" | "Para birimi ara" |
| Picker result count | `Picker.countOne` / `countOther` | "1 currency" / "{count} currencies" | "1 para birimi" / "{count} para birimi" |
| Picker Phase-2 search | `Picker.phase2` | "{name} isn't available yet. We only show currencies with a licensed official source." | "{name} henüz kullanılamıyor. Yalnızca lisanslı resmî bir kaynağı olan para birimlerini gösteriyoruz." |
| Picker no match | `Picker.none` | "No currency found" | "Para birimi bulunamadı" |
| Change badge (read as words) | `Change.rose` / `fell` / `flat` | "{pair} rose {pct} since {date}" | "{pair}, {date} tarihinden bu yana {pct} yükseldi" |
| Chart name | `Chart.name` | "{pair} history chart, {period}" | "{pair} geçmiş grafiği, {period}" |
| Chart summary | `Chart.summaryRose` etc. | "{pair} rose from {first} to {last} {period} ({pct})." | "{pair} {period} {first} seviyesinden {last} seviyesine yükseldi ({pct})." |
| Crosshair step | `Chart.crosshairAnnounce` | "{date}, {rate} lira per {code}, {change}, source {source}" | "{date}, {code} başına {rate} lira, {change}, kaynak {source}" |
| Crosshair step on an Event | `Chart.crosshairAnnounceEvent` | "{date}, {rate} lira per {code}, {change}, Event: {event}, source {source}" | "{date}, {code} başına {rate} lira, {change}, Olay: {event}, kaynak {source}" |
| Change in a crosshair step | `Chart.crosshairUp` / `Down` | "up {pct}" / "down {pct}" | "{pct} yükseliş" / "{pct} düşüş" |
| Large Move with no Event | `Chart.noExplanation` | "No explanation recorded yet for this move." | "Bu hareket için henüz bir açıklama kaydedilmedi." |
| Event Marker | `Event.markerName` | "Event: {type}, {date}" | "Olay: {type}, {date}" |
| Marker cluster | `Chart.clusterName` | "{count} events, {dates}" | "{count} olay, {dates}" |
| Keyboard help under the chart | `Chart.keyboardShortcuts` | "Keyboard shortcuts: ← → previous or next day · Page Up / Page Down one month back or forward · Home / End first or last day · [ / ] previous or next Event · Enter open the Event · Esc hide the label" | Turkish version of the same |
| External link | `Event.opensNewTab` | "opens in a new tab" | "yeni sekmede açılır" |
| Event sheet close | `EventSheet.close` | "Close" | "Kapat" |
| Share confirmation | `Share.copied` | "Link copied" | "Bağlantı kopyalandı" |
| Share fallback field | `Share.fieldLabel` | "Link to this page" | "Bu sayfanın bağlantısı" |
| Stale banner | `Stale.banner` | "Rates may be out of date. Latest official rate: {date}." | "Kurlar güncel olmayabilir. En son resmî kur: {date}." |
| Rate Date line (fresh, not announced) | `Stale.rateDate` | "Latest official rate: {date}." | "En son resmî kur: {date}." |
| Language notice | `LangNotice.alsoAvailable` | "This page is also in English" | "Bu sayfa Türkçe de mevcut" |
| Missing translation | `TranslationNotice.notYet` + `showOther` | "Not yet available in {language}. Showing {language}." | "Henüz {language} değil. {language} gösteriliyor." |
| Outlook caution | `Outlook.cautionOne` | "Shown with a caution: in the {period} test this range held {hitRate} of the time (target {target})." | "Uyarıyla gösteriliyor: …" |
| Outlook held back | `Outlook.held` | "Not shown: didn't pass our accuracy check." | "Gösterilmiyor: doğruluk kontrolümüzden geçmedi." |
| Outlook band edge | `Outlook.bandLabel` | "{days} trading days: {lower}–{upper}" | "{days} işlem günü: {lower}–{upper}" |
| Learn chart step | `SeriesChart.announce` | "{date}, {value} percent, source {source}" | "{date}, yüzde {value}, kaynak {source}" |
| Chart failed | `Chart.loadFailed` + `Chart.retry` | "The chart couldn't load." / "Try again" | "Grafik yüklenemedi." / "Tekrar dene" |
| Ad slot | `AdSlot.label` | "Advertisement" | "Reklam" |

A "polite" announcement waits until the screen reader finishes what it is saying. It must never move
your focus.

## 4. Shell checks (do these once per language, on Home)

| # | Step | Expected | UX-DR | Pass |
|---|---|---|---|---|
| S-1 | Load `/en/`. Press Tab once. | The first stop is the skip link "Skip to content", visible with a focus ring. VoiceOver/TalkBack read "Skip to content, link". | UX-DR77 | [ ] |
| S-2 | Press Enter on the skip link, then Tab. | Focus moves into the main content (the first control in `<main>`), not back to the header. The screen reader says you are in the main region. | UX-DR77 | [ ] |
| S-3 | On the fixture build with a computer date after 1 Dec 2026, reload any Currency page. | The Stale banner "Rates may be out of date. Latest official rate: {date}." is read once without you moving there (the quiet "Latest official rate" line it replaces is not read on its own); focus stays where it was. | UX-DR82 | [ ] |
| S-4 | Set the browser language to English, then open `/tr/`. | The Language notice "This page is also in English" is read without moving focus. Its Dismiss button can be reached by Tab. | UX-DR39 | [ ] |
| S-5 | Tab to the language switcher. | It reads "Dil: Türkçe" (TR) or "Language: English" (EN), then the menu opens with Enter or Space, and Esc closes it. Note: the visible text is only "TR"; see D-7. | UX-DR11 | [ ] |
| S-6 | Tab through the header and footer to the end of the page. | Focus order follows the visual order. Every stop has a focus ring. The last item read on the page is the Disclaimer. No stop is invisible. | UX-DR77 | [ ] |
| S-7 | Footer donation link (fixture build only). | Reads "Donate, opens in a new tab" (or "Bağış yap, yeni sekmede açılır"). | UX-DR32 | [ ] |
| S-8 | Ad slot (fixture build only). Use the rotor's landmarks list. | A complementary region named "Advertisement" (EN) or "Reklam" (TR). It is not read as part of a data card. | 8.7 item 2 | [ ] |

## 5. The five journeys

Each journey has the same layout: start address, keyboard steps with the expected focus order, then
what each screen reader should say. Do the keyboard part first with no screen reader, then repeat
with each screen reader.

### UJ-1: Why did the dollar jump?

**Start:** fixture build, `http://localhost:4323/en/` (then `/tr/`). The fixture Event
"2023-06-fixture-rate-decision" sits on 22 Jun 2023; "2024-08-fixture-unclear-move" is a cause-unclear
Event.

| # | Do this | Expected focus and result | VoiceOver macOS / iOS, TalkBack should say | UX-DR | Pass |
|---|---|---|---|---|---|
| 1.1 | From Home, Tab to the USD/TRY Rate header link and press Enter (or use the Charts tab in the nav). | You land on `/en/currency/usd/`. | Page title, then the `h1`. | UX-DR77 | [ ] |
| 1.2 | Move to the Change badge next to the rate. | — | Words, not glyphs: e.g. "USD/TRY rose 2.1% since 26 Nov 2026". Never "up-pointing triangle" or "plus". | UX-DR13 | [ ] |
| 1.3 | Tab to the Range chips. Choose 5Y with the arrow keys or Space. | The chip group is one Tab stop; arrows move between 1M, 1Y, 5Y, All. | "Range", the chip name and "selected"/"checked". | UX-DR77 | [ ] |
| 1.4 | Tab to the chart. | The plot takes focus with a visible ring. | "USD/TRY history chart, 5 years", then the summary sentence, e.g. "USD/TRY rose from … to … over 5 years (…)". | UX-DR23 | [ ] |
| 1.5 | Press → three times, then ←. | The crosshair moves one data point each time. ← is always earlier. | After each key press only: "{date}, {rate} lira per USD, up/down {pct}, source TCMB EVDS". Order: date, rate with unit, change, Event (if any), source. Nothing is read while the mouse just moves. | UX-DR24, UX-DR27, UX-DR81 | [ ] |
| 1.6 | Press PageUp, then PageDown. | One month back, one month forward. | The new point is read as in 1.5. | UX-DR24 | [ ] |
| 1.7 | Press Home, then End. | First and last point of the range. | Read as in 1.5. | UX-DR24 | [ ] |
| 1.8 | Press `[` and `]`. | The crosshair jumps to the previous / next Event Marker. | "… Event: {event title}, source …". | UX-DR24 | [ ] |
| 1.9 | Step onto a Large Move that has no Event Marker (use the fixture's large moves; `/en/currency/eur/` 5Y has one around Mar 2022 with an Event, and others without). | — | The step text ends with "No explanation recorded yet for this move." | UX-DR63 | [ ] |
| 1.10 | Press Esc. | The crosshair label hides. Focus stays on the chart. | Nothing extra, or the screen reader's own "escape". | UX-DR24 | [ ] |
| 1.11 | Press `]` to reach the 22 Jun 2023 Event, then Enter. | Desktop (window 768px or wider): the Event panel opens beside the chart. Phone width: the Event sheet opens from the bottom. Focus moves to the Event title. | The Event title (a heading), then the summary as you read on. | UX-DR30 | [ ] |
| 1.12 | On phone width, Tab through the open sheet. | Tab stays inside the sheet and wraps from the last control to the first. This is the only intended keyboard trap. On desktop the panel does not trap Tab. | — | UX-DR11, UX-DR30 | [ ] |
| 1.13 | Tab to each Event Source link. | Official source first, then news. | "{title}, {outlet}, opens in a new tab, link". | UX-DR32 | [ ] |
| 1.14 | Tab to Share and press Enter (desktop). | On a desktop browser without a share menu (e.g. Firefox), the address is copied. If the clipboard is blocked, a read-only field "Link to this page" appears with the address selectable. On macOS Safari the system share menu may open instead; that is fine. | "Link copied" is read without moving focus. | UX-DR33, UX-DR41 | [ ] |
| 1.15 | Press Esc (or Tab to "Close" and press Enter). | The sheet or panel closes. Focus goes back to the control that opened it (the marker). If that is gone, to its cluster button. If that is gone too, to the chart. | The name of the control that now has focus. | UX-DR30, UX-DR31 | [ ] |
| 1.16 | Open the cause-unclear Event (24 Aug 2024 in the fixture) the same way. | — | It says the cause is unclear and lists what happened at the time. | UX-DR63 | [ ] |
| 1.17 | Open a marker cluster (a marker with a number) with Enter. | A list of its Events opens; each one can be reached by Tab and opened with Enter. | "{count} events, {dates}". | UX-DR24 | [ ] |

### UJ-2: What's ahead?

**Start:** fixture build, `/en/ahead/` (nav item "Ahead"), then `/en/outlook/usd/`.

| # | Do this | Expected | Should say | UX-DR | Pass |
|---|---|---|---|---|---|
| 2.1 | Tab through What's Ahead. | Each upcoming date is a card or row in date order; its "why it matters" note can be read in order. | The date, "TCMB" or "TÜİK", the title and the note. | UX-DR77 | [ ] |
| 2.2 | Tab to "Past rate decisions on the chart" (or the TÜİK link) and press Enter. | The Currency chart opens with past Events of that type highlighted. | The status line under the Range chips, "Showing past TCMB rate decisions." (TR: "Geçmiş TCMB faiz kararları gösteriliyor.") | UX-DR77 | [ ] |
| 2.3 | On `/en/outlook/usd/`, Tab to the Horizon chips and move between them with the arrow keys. | One Tab stop; arrows move. A held-back horizon cannot show a band. | Each chip's name and state. For a caution horizon: "Shown with a caution: in the {period} test this range held {hitRate} of the time (target {target})." For a held one: "Not shown: didn't pass our accuracy check." | UX-DR77 | [ ] |
| 2.4 | Move to the Outlook chart and its band edges. | — | Band edges are read meaningfully, e.g. "20 trading days: {lower}–{upper}". | 8.7 item 5 | [ ] |
| 2.5 | Survey Marker panel (USD/TRY, fixture only). | — | The survey sentence names TCMB's survey, the value, median or mean and the survey date. | UX-DR69 | [ ] |
| 2.6 | Tab through the whole page. | The Disclaimer is the last thing on the page. | — | UX-DR77 | [ ] |

### UJ-3: Convert 2,500 TRY to SAR

**Start:** fixture build, `/en/` (then `/tr/`, and `/ar/` if Arabic is enabled at launch).

| # | Do this | Expected | Should say | UX-DR | Pass |
|---|---|---|---|---|---|
| 3.1 | Tab to the top currency chip and press Enter. | The picker opens; focus goes into the empty search field; the current currency is the active row. | "Search currencies", then the count, e.g. "28 currencies" (the exact number depends on the list). | UX-DR20 | [ ] |
| 3.2 | Type `try`. | The list filters; the first match becomes active. Focus stays in the field. | About 0.5 s after you stop typing: "1 currency" (or the count). The active option is read as you press ↓ / ↑. | UX-DR20 | [ ] |
| 3.3 | Press Enter. | The picker closes and focus returns to the chip, now TRY. | "Currency: Turkish lira, change". | UX-DR20 | [ ] |
| 3.4 | Do the same for the bottom chip with `sar` (Saudi riyal). | — | "Currency: Saudi riyal, change". | UX-DR20 | [ ] |
| 3.5 | Open a picker again and type `syp`, then `irr`. | No row; a message and a link to the list of currencies. Focus stays in the field. | "Syrian pound isn't available yet. We only show currencies with a licensed official source." | UX-DR20, UX-DR66 | [ ] |
| 3.6 | Press Esc. | The picker closes; focus returns to its chip. | — | UX-DR20 | [ ] |
| 3.7 | Tab to "Amount in TRY" and type `2500`. | The result fills in. Focus stays in the field. | Once, about 0.5 s after typing stops: "2,500 TRY = {amount} SAR, TCMB EVDS, {date}". In TR: "2.500 TRY = … SAR, TCMB EVDS, {tarih}". It must not read every keystroke. | UX-DR19 | [ ] |
| 3.8 | Type `2,5,0` (a bad number). | An error under the field; the field is marked invalid. | "Enter a number like {example}", read with the field. | 8.7 item 4 | [ ] |
| 3.9 | Tab to "Swap currencies" and press Enter. | The two currencies change places; the result updates. | The new result, politely. | UX-DR19 | [ ] |
| 3.10 | On a phone (VoiceOver iOS, TalkBack): open the picker. | It opens as a full-height sheet; Close works; swiping is not the only way out. | As in 3.1. | UX-DR73 | [ ] |

### UJ-4: Convert AZN to TRY in Russian

**Only if Russian is enabled at launch.** Otherwise walk it in Turkish and English and mark the
Russian rows "not applicable (not enabled)".

**Start:** fixture build, `/ru/`. Check the page has `lang="ru"` (the screen reader should switch to a
Russian voice).

| # | Do this | Expected | Should say | UX-DR | Pass |
|---|---|---|---|---|---|
| 4.1 | Open the top chip's picker and type `манат` (also try `azn`). | Azerbaijani manat is found by its Russian name and by its code. | The Russian count string and the active option. | UX-DR20 | [ ] |
| 4.2 | Choose it; set the bottom currency to TRY; type `100`. | Result shows. | In a Russian voice, once: "100 AZN = … TRY, TCMB EVDS, {date}" with the Russian number and date format. | UX-DR19 | [ ] |
| 4.3 | Parts that are not Russian (fallback English text, the source name) | — | The voice switches to English for an English part marked `lang="en"`, then back. | 7.12 item 1 | [ ] |
| 4.4 | A page whose content has no Russian text yet (e.g. an Event). | — | The missing-translation notice is read in Russian without moving focus. | UX-DR39 | [ ] |
| 4.5 | The not-an-official-translation line in the footer. | It is just before the Disclaimer. | It is read in its own language. | NFR-L8 | [ ] |

### UJ-5: Check Sources & Method

**Start:** fixture build, `/en/sources/` (footer link "Sources & Method"; also reachable from a Rate
caption's source name).

| # | Do this | Expected | Should say | UX-DR | Pass |
|---|---|---|---|---|---|
| 5.1 | Use the rotor's headings list. | Headings are in a sensible order (one `h1`, then `h2` sections such as Data Sources, calculations, editorial rules, corrections, Outlook method and backtest). | The heading names and levels. | UX-DR77 | [ ] |
| 5.2 | Tab through the Data Source cards. | Each external link says it opens a new tab. | "…, opens in a new tab, link". | UX-DR32 | [ ] |
| 5.3 | Read the peg and ECB-backup tables and the backtest table. | Tables have headers. | The screen reader reads the column header with each cell. | UX-DR77 | [ ] |
| 5.4 | From a Currency page, follow the "TCMB EVDS" source link in the Rate caption. | It lands on the Data Sources section (`#data-sources`) and the screen reader starts there. | The section heading. | UX-DR77 | [ ] |
| 5.5 | Learn chart (fixture `/en/learn/…` Article with an inflation or policy-rate chart): Tab to it and press → and ←. | — | "{date}, {value} percent, source {source}" after each key press only. | UX-DR23 | [ ] |

## 6. Touch-gesture checks (phone, screen reader off and then on)

Use an iPhone (Safari) and, if you have one, an Android phone (Chrome), on `/en/currency/usd/`.

| # | Do this | Expected | UX-DR | Pass |
|---|---|---|---|---|
| T-1 | Tap once on the chart. | The crosshair appears at that point with its label. | UX-DR23 | [ ] |
| T-2 | Put a finger on the chart and move it sideways. | The crosshair follows only once the movement is clearly sideways (the gesture "locks" horizontal). | UX-DR73 | [ ] |
| T-3 | Put a finger on the chart and move it up or down. | The page scrolls. The chart does not trap the scroll. | UX-DR73 | [ ] |
| T-4 | Lift your finger after a drag (screen reader on). | The point is read once, at touch end, not during the drag. | UX-DR23, UX-DR81 | [ ] |
| T-5 | Tap an Event Marker. | The Event sheet opens from the bottom. | UX-DR30 | [ ] |
| T-6 | Close the sheet by swiping down. Open it again and close it with X. With a keyboard attached, close it with Esc. | All three ways work. | UX-DR73 | [ ] |
| T-7 | Look for anything that only works by swiping or by hovering. | Nothing. Every swipe has a button; nothing hides behind a hover. | UX-DR73 | [ ] |
| T-8 | Tap Share in an Event. | The phone's own share sheet opens. Cancelling it shows no error. | UX-DR33 | [ ] |
| T-9 | Hold the phone sideways (landscape). | Charts reflow and the page still works. | UX-DR76 | [ ] |

## 7. Arabic mirroring checklist

**Use this section only if Arabic is enabled at launch** (`ar` in `locales.enabled`). Otherwise write
"not applicable (Arabic not enabled)" in the checklist and skip it.

Walk UJ-3 in Arabic on the fixture build (`/ar/`), on desktop (1280px wide) and on a phone.

Mirrored (should be right-to-left):

- [ ] The navigation: Home is on the right; the order runs right to left.
- [ ] Tab order runs right to left in each row, matching what you see.
- [ ] Cards and link rows: text starts on the right.
- [ ] The Range chips run right to left (1M on the right).
- [ ] Chevrons (›) point the other way (left means "forward").
- [ ] On desktop, the Event side panel opens on the left of the chart.

Not mirrored (must stay as in English):

- [ ] ▲ and ▼ on the Change badge.
- [ ] The swap icon ↕.
- [ ] The globe icon of the language switcher.
- [ ] External-link icons.
- [ ] The chart itself: time still runs left to right, oldest on the left.
- [ ] In the chart, ← still moves to an *earlier* day (never later).
- [ ] The Lira Lens logo.
- [ ] Numbers, amounts and codes such as "2,500 TRY = … SAR" keep their order inside the Arabic text.

Also check:

- [ ] The 8 Arabic screenshot baselines in `tests/e2e/bidi-screenshots.spec.ts-snapshots/` look right
  to an Arabic reader (Change badge, Converter result and caption, Crosshair label, chart source
  caption; light and dark). In Arabic the converter shows "1.00 USD" on the right, so an Arabic reader
  meets it first. (Deferred from Story 7.6.)

## 8. Items deferred to this audit from earlier stories

These were found during earlier stories and can only be settled with a real screen reader. Each
comes from `_bmad-output/implementation-artifacts/deferred-work.md` (in the planning folder next to
this repository). Do each one and file an issue if it fails.

| # | Item | Source | Pass |
|---|---|---|---|
| D-1 | **Chart keys in browse mode.** The chart plot has `role="img"`. Some screen readers stay in browse mode on it and take the arrow, Home/End and PageUp/PageDown keys for themselves, so the crosshair never moves. With VoiceOver (and NVDA or JAWS on Windows if you can), focus the chart and press → and PageDown. Write down whether the crosshair moves, and whether you had to "interact" (VO + Shift + ↓) or press NVDA + Space first. If the keys do not reach the chart, that is a blocker for UJ-1. | Story 2.3 | [ ] |
| D-2 | **Home "Coming up" card language.** Its `aria-label` drops the `lang` of a fallback title. On `/en/` with a Turkish fallback title (or the reverse), listen whether the title is read in the wrong voice. | Story 4.6 | [ ] |
| D-3 | **Second chart load failure.** If a chart fails to load twice, the same `role="alert"` text appears again and some screen readers do not read it the second time. Test: in Safari's developer tools (Network), block the chart script or go offline, load a Currency page, press "Try again" with the network still off. Is "The chart couldn't load." read both times? (RateChart and the Learn SeriesChart.) | Story 6.5 | [ ] |
| D-4 | **Voice switching in live regions (AR/RU).** Move the crosshair on `/ar/currency/jod/` and `/ru/currency/jod/`, and on `/ar/currency/usd/` (5Y, 22 Jun 2023). The fallback peg text and Event title are English `<span lang="en">` parts. Does the voice switch to English for them and back? | Story 7.12 item 1 | [ ] |
| D-5 | **Reading order of bidi-isolated parts (AR).** The Change badge, the Coming up card, the Converter result, and dates and pair codes inside Arabic text are isolated. Are they read in a sensible order? Is the Change badge's name read as the Arabic phrase? | Story 7.12 item 2 (Story 7.6 isolates) | [ ] |
| D-6 | **Event sheet and panel in Arabic.** Open and close both. Are the announcements right, and does focus return to the opener? | Story 7.12 item 3 | [ ] |
| D-7 | **Language switcher label in name.** Its accessible name is "Dil: Türkçe" but the visible text is "TR". Voice-control users who say "click TR" may miss it. With macOS Voice Control (System Settings → Accessibility → Voice Control) say "click TR" and note what happens. Not a blocker unless the switcher cannot be used by voice at all. | Story 1.10 | [ ] |
| D-8 | **Notices in the Interface Language (AR/RU).** The Stale banner, the "Link copied" Toast, the Language notice, the missing-translation notice and the picker result count are read in the page's language and do not move focus. | Story 7.12 item 4 | [ ] |
| D-9 | **Skip link.** It is read and jumps to the main content. | Story 8.7 item 1 (also S-1, S-2) | [ ] |
| D-10 | **Ad slot and consent banner.** The Ad slot `<aside>` is read as "Reklam" / "Advertisement". The consent banner is a labelled region that does not take focus, and Accept and Reject can both be reached. (Fixture build only; ads stay off at launch. The banner needs a test hook, so if you cannot make it appear, mark this "not applicable at launch: ads off".) | Story 8.7 item 2 | [ ] |
| D-11 | **Donation link.** It says it opens in a new tab. | Story 8.7 item 3 (also S-7) | [ ] |
| D-12 | **Stale banner and converter error.** The built-in Stale banner and the one the browser switches on (the Rate Date line turning into the warning) are both read. The converter error is read with the field (it is linked with `aria-describedby` and the field has `aria-invalid`). | Story 8.7 item 4 (also S-3, 3.8) | [ ] |
| D-13 | **Outlook notes.** The held-back and caution notes and the band edge labels make sense when read. | Story 8.7 item 5 (also 2.3, 2.4) | [ ] |
| D-14 | **Empty states.** An empty Events list, an empty Learn index and an empty What's Ahead read as clear states, not as a blank page. Use the real build (`http://localhost:4322/en/events/` and `/en/learn/`). | Story 8.7 item 6 | [ ] |
| D-15 | **Open and close announcements.** The Event sheet, the Event panel and the picker say when they open and close, and focus returns to the right place. | Story 8.7 item 7 (also 1.15, 3.3, 3.6) | [ ] |

## 9. Filing problems

- File **one GitHub issue per problem** with the "Accessibility problem" template
  (`.github/ISSUE_TEMPLATE/a11y.md`). It adds the label `a11y`.
- Write the journey, the address and language, the assistive technology with browser and version,
  the steps, the step number from this script, and what you heard or saw.
- **Blocker: yes** when a journey step cannot be completed, or information is lost or read wrongly
  (for example a wrong number, a missing source or date, focus lost or trapped, a control with no
  name). Everything else is **Blocker: no**.
- Every blocker must be fixed and re-tested with the same assistive technology before launch.
  Non-blockers may wait; list them in the checklist.
- Until the GitHub repository exists, keep the issues in a text file and file them once it does.

## 10. Results

Fill in one row per journey, assistive technology and language. Use "n/a" with a reason when a
language is not enabled or a device is not available.

| Journey | Assistive technology | Language | Date | Result (pass / fail) | Issues |
|---|---|---|---|---|---|
| UJ-1 | Keyboard only | TR | ____ | [ ] ____ | ____ |
| UJ-1 | Keyboard only | EN | ____ | [ ] ____ | ____ |
| UJ-1 | VoiceOver macOS | TR | ____ | [ ] ____ | ____ |
| UJ-1 | VoiceOver macOS | EN | ____ | [ ] ____ | ____ |
| UJ-1 | VoiceOver iOS | TR | ____ | [ ] ____ | ____ |
| UJ-1 | VoiceOver iOS | EN | ____ | [ ] ____ | ____ |
| UJ-1 | TalkBack | TR / EN | ____ | [ ] ____ | ____ |
| UJ-2 | Keyboard only | TR / EN | ____ | [ ] ____ | ____ |
| UJ-2 | VoiceOver macOS | TR / EN | ____ | [ ] ____ | ____ |
| UJ-2 | VoiceOver iOS | TR / EN | ____ | [ ] ____ | ____ |
| UJ-2 | TalkBack | TR / EN | ____ | [ ] ____ | ____ |
| UJ-3 | Keyboard only | TR / EN | ____ | [ ] ____ | ____ |
| UJ-3 | VoiceOver macOS | TR / EN | ____ | [ ] ____ | ____ |
| UJ-3 | VoiceOver iOS | TR / EN | ____ | [ ] ____ | ____ |
| UJ-3 | TalkBack | TR / EN | ____ | [ ] ____ | ____ |
| UJ-3 | Keyboard + VoiceOver | AR (if enabled) | ____ | [ ] ____ | ____ |
| UJ-4 | Keyboard + VoiceOver | RU (if enabled) | ____ | [ ] ____ | ____ |
| UJ-4 | Keyboard + VoiceOver | TR / EN | ____ | [ ] ____ | ____ |
| UJ-5 | Keyboard only | TR / EN | ____ | [ ] ____ | ____ |
| UJ-5 | VoiceOver macOS | TR / EN | ____ | [ ] ____ | ____ |
| UJ-5 | VoiceOver iOS / TalkBack | TR / EN | ____ | [ ] ____ | ____ |
| Touch gestures (section 6) | iPhone / Android | EN | ____ | [ ] ____ | ____ |
| Arabic mirroring (section 7) | Keyboard + VoiceOver | AR (if enabled) | ____ | [ ] ____ | ____ |
| Deferred items (section 8) | as listed | as listed | ____ | [ ] ____ | ____ |

Summary for the launch checklist:

- [ ] Audit finished. Date: ____
- [ ] Issues filed (label `a11y`): ____ total, ____ blockers.
- [ ] Every blocker fixed and re-tested with the same assistive technology. Date: ____
- [ ] Result written into [`checklist.md` → NFR-4](checklist.md#nfr-4--manual-keyboard-and-screen-reader-audit-story-88).
