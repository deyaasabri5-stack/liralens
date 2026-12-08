# Pre-launch checklist

The site may build and deploy to a preview while these items are open, but it must not launch until
each one is done. Epic 8 completes this list; each story that adds a launch blocker adds it here.

The launch hub is [`docs/launch/checklist.md`](launch/checklist.md) (Epic 8): it records the name
check, account age rules, domain and audits, and links back here for the gate and human checks.

## Automated gate

Run `npm run check:launch` (scripts/check-launch.ts). It must exit 0. It exits 1, listing each
problem, when:

- **Contact details are placeholders.** A `contact` field in `site.config.ts` still holds a value
  marked `[PLACEHOLDER]`, or the e-mail is on a reserved domain (`.invalid`, `.test`, `.example`,
  `.localhost`, example.com/net/org). Law 5651 Art. 3 asks a content
  provider to publish its full name, place of residence, e-mail and phone, and the hosting provider,
  under an "İletişim" heading reachable from the homepage. Fill in the real details. The e-mail
  address must be one the owner reads, since official notices can be served by e-mail.
- **A trust page is not published.** A trust page (About & İletişim, Privacy, Terms of use, Sources &
  Method) has no published text, native or through the translation fallback, for an enabled
  language. A language file publishes only once a human has set `factChecked: true` and
  `languageReviewed: true` in `src/content/pages/{id}/{lang}.md`. Agent-written drafts ship with both
  flags `false`. Privacy and Terms also need `legalReviewed: true` in their `meta.yaml`
  (`src/content/pages/{privacy,terms}/meta.yaml`, set only after the lawyer reviews below).
- **Privacy is published without a native Turkish text.** Once Privacy publishes in any language,
  `src/content/pages/privacy/tr.md` must be published too (KVKK aydınlatma metni in Turkish, never
  only as a fallback). The build fails on this as well.
- **`siteUrl` is a placeholder (Story 8.1).** `siteUrl` in `site.config.ts` is not a bare
  `https://host` origin, or its host is a reserved or temporary one (`.example`, `.invalid`, `.test`,
  `.localhost`, example.com/net/org, any `*.workers.dev` address, or a host containing
  "placeholder"). Set the real production domain (steps in `docs/launch/checklist.md`).
- **Analytics is off or its website id is a placeholder (Story 8.2).** `analytics` in
  `site.config.ts` is not `"umami"`, or `umami.websiteId` is still the all-zero placeholder (or
  contains "placeholder"). Create the Umami Cloud website and switch analytics on (steps in
  `docs/launch/checklist.md` → NFR-L8 — Analytics (Umami) and Cloudflare settings).
- **A trust page text still holds `[PLACEHOLDER]`.** A `src/content/pages/{id}/{lang}.md` file marks
  a fact that is not confirmed yet with `[PLACEHOLDER] …`. Replace each with the confirmed fact. Today
  Privacy (TR and EN) has three: the Umami Cloud region, the Umami Cloud plan and its retention, and
  the retention of Cloudflare's request logs.

- **Story 8.11: everything else still open.** The CLI also lists, grouped by area: a Privacy or
  Terms page whose `meta.yaml` still has `legalReviewed: false` (see
  [`docs/launch/legal-signoff.md`](launch/legal-signoff.md)); missing real data (`data/latest.json`,
  a launch currency's `data/rates/{CODE}.json`, an Outlook `data/derived/outlook-{code}.json`); EVDS
  series not yet `verified` and pegs with no `verifiedOn` in `src/lib/currencies.ts`;
  `MARKER_ALERTS_FROM` still `null` in `pipeline/config.ts`; and every unticked or `blocked` item of
  [`docs/launch/checklist.md`](launch/checklist.md) outside the Monetization gate (items tagged
  *(at or after go-live)* are not counted). It prints notes that do not block (the Survey Marker
  panel hidden, AR/RU off, the street-rate Article unpublished). The order to work through it all is
  [`docs/launch/go-live.md`](launch/go-live.md).

`npm run build` prints the contact placeholders and the unpublished trust pages as warnings (it does
not fail on them). It does not print the `[PLACEHOLDER]` text check; only `check:launch` reports it.
The build fails outright when Privacy is published without a native TR text, or when a published
Privacy text still holds `[PLACEHOLDER]`.

`check:launch` is run by hand, not by `deploy.yml` or `npm run deploy` (Story 8.11 decision): the same
deploy path ships the daily data refresh, and after launch a new open item (for example an
unreviewed note for a new calendar date) would then stop the day's Rates from going live. It is a
required step before the go-live deploy ([`docs/launch/go-live.md`](launch/go-live.md) phase G).

The tests that touch the contact details and the About page are data-driven: they read
`siteConfig.contact` and check whether About is published, so filling in the real details or
reviewing the About text does not break them.

## Human checks

The gate only sees that a value is no longer a marked placeholder; it cannot tell whether it is right.

- **Name, place of residence and phone.** Check each value in `site.config.ts` `contact` is the
  owner's real, current detail, written as it should appear on the İletişim section.
- **E-mail.** The address is real and its inbox is monitored (official notices can arrive by e-mail).
- **Hosting provider.** Confirm `contact.hosting` (today "Cloudflare, Inc.", 101 Townsend St, San
  Francisco, CA 94107, USA) is the correct legal entity and address for the actual deployment.
- **Lawyer review of the contact details (NFR-L3, NFR-L8).** Confirm what the İletişim section must
  show and that the published details are complete and current.
- **Lawyer review of the Privacy notice (NFR-L3, NFR-L8).** Confirm the KVKK Art. 10 aydınlatma
  metni and the GDPR text in `src/content/pages/privacy/` (purposes, legal basis 5(2)(f) / 6(1)(f),
  rights, complaint routes), then set `legalReviewed: true` in its `meta.yaml`.
- **KVKK Art. 9 transfers abroad.** Get the lawyer's view on transferring visitor data to Cloudflare
  (US, EEA) and Umami Cloud (US or EU): whether a standard contract is needed and notified to the
  Kurum within 5 business days of signing, and update the Privacy text to match.
- **Umami Cloud region and plan.** Check the region chosen for the Umami Cloud account (US or EU;
  prefer EU) and the plan (Hobby keeps data 6 months, Pro 2 years, per the Umami Cloud FAQ read on
  2026-12-01). Write both into the Privacy texts and the `Privacy.umamiCountries` label if needed.
- **Cloudflare log retention.** Find how long Cloudflare keeps request logs for this site (its privacy
  policy, effective 2025-11-04, gives no end-user figure) and write it into the Privacy texts.
- **Privacy UI labels.** The lawyer also reviews the `Privacy.*` and `Footer.privacy` labels in
  `src/i18n/{tr,en}.json`. They carry legal claims (for example that device storage "needs no
  consent") and, unlike the Markdown texts, are not gated by review flags.
- **EN Privacy text at launch.** Decide whether `src/content/pages/privacy/en.md` must be natively
  published at launch for EU visitors (GDPR Art. 12: information in clear, plain language), rather than
  showing the TR text as a fallback.
- **"Anonymous" wording.** Confirm with the lawyer that calling the statistics "anonymous" fits the
  legitimate-interest basis (KVKK 5(2)(f), GDPR 6(1)(f)) and what Umami actually records.
- **Lawyer review of the Terms of use (NFR-L3, NFR-L8).** Confirm the agent-written texts in
  `src/content/pages/terms/` (general information only, no warranty, no buy or sell signals, Rate
  data always free, content and Data Source terms, links, changes, the law of the Republic of
  Türkiye) and the `Terms.*` and `Footer.terms` labels in `src/i18n/{tr,en}.json` (not gated by
  review flags), then set `legalReviewed: true` in `src/content/pages/terms/meta.yaml`.
- **Terms: jurisdiction and courts.** The draft names only the governing law. Ask the lawyer whether
  a jurisdiction clause (which courts and enforcement offices) is needed and, if so, add it to both
  texts.
- **Terms: effective date.** The draft shows no effective or "last updated" date. Ask the lawyer
  whether one is needed and add it to both texts.
- **Terms: further lawyer questions.** Ask the lawyer about each and update both texts to match:
  - whether a limitation-of-liability clause is needed and what it may say;
  - whether to add acceptable-use rules, including automated access (scraping, bulk downloads);
  - the reuse terms for the site's own text and design (today only "belongs to the owner");
  - whether "by using the site, you accept these terms" binds visitors under Turkish consumer law
    (Law No. 6502), or needs different wording;
  - whether the permanent promise that rates are "always free" and "never behind a paid plan or an
    account" (FR-31) is worded safely.
- **Terms: Sources & Method link.** Once the Sources & Method page publishes, check that the Terms
  page's Data Sources section links to it (`/{lang}/sources/#data-sources`). The link and the Rate
  caption links turn on by themselves when the page resolves (tested in the fixture build).
- **Sources & Method: page intro.** Fact-check and language-review the agent-written intro in
  `src/content/pages/sources/{tr,en}.md`, and the `Sources.*`, `Footer.sources` and
  `Seo.sourcesDescription` labels in `src/i18n/{tr,en}.json` (not gated by review flags).
- **Sources & Method: Data Sources prose.** Fact-check and language-review
  `src/content/fixed/sources-data/{tr,en}.md` (TCMB EVDS primary; ECB backup only, no cross-check;
  TÜİK's site for release dates and links only, TÜİK data credited "TÜİK via TCMB EVDS"; TCMB
  daily XML file, kurlar pages and non-commercial API tiers never used). It is optional: until it is
  reviewed, the section shows only the source Cards.
- **Sources & Method: "How the numbers are calculated" prose.** Fact-check and language-review
  `src/content/fixed/sources-calculations/{tr,en}.md` (TR is an agent translation) against the code:
  `src/lib/analytics/{derive,change,freshness,largeMoves}.ts`, the ECB backup in `pipeline/run.ts` and
  `pipeline/README.md`, and `src/lib/currencies.ts` (peg values, `verifiedOn` and `ecbFallback`, shown
  in the peg and ECB-backup tables). Keep it free of digits: every number is a `{placeholder}` filled from the code
  constants (`src/lib/calculations-view.ts` lists them), and `{pegTable}`/`{ecbTable}` each stay a
  paragraph of their own. Check the Turkish sentences still read well with the filled values (e.g.
  "%95", "16:30"). Language-review the TR Large Move definition sentence specifically ("Bir
  paritenin … {largeMovePercentile} oranındaki bölümünden daha büyükse büyük hareket sayılır"): it must
  mean "larger than 95% of the pair's counted daily changes". It is optional: until it is reviewed, the section shows only its two tables.
- **Sources & Method: calculations labels.** Language-review the new `Sources.*` labels for the peg
  and ECB-backup tables in `src/i18n/tr.json` (`Sources.calculations`, `Sources.peg*`,
  `Sources.ecb*`; agent translations, not gated by review flags), in particular `Sources.pegValue`
  ("1 ABD doları karşılığı", the column of units per US dollar).
- **Sources & Method: editorial rules prose.** Fact-check and language-review
  `src/content/fixed/sources-editorial/{tr,en}.md` (TR is an agent translation) against what the code
  and the process do: the review gate (`factChecked`/`languageReviewed` per language file), the
  sources rules (`src/lib/content/editorial-lint.ts`, `checkSources` in `event-checks.ts`,
  `docs/editorial-checklist.md`), `causeUnclear` and the `{causeUnclear}` placeholder (the `Events.causeUnclear` label),
  and the seven-day routine (`docs/marker-routine.md`). Keep it free of digits: `{markerTargetDays}`
  comes from `MARKER_TARGET_DAYS` in `src/lib/data/constants.ts`, `{noExplanation}` from the
  `Chart.noExplanation` label and `{causeUnclear}` from `Events.causeUnclear` (`src/lib/editorial-view.ts`). Language-review the TR terms chosen for
  Fact-Checked ("Doğruluğu Kontrol Edilmiş") and Language-Reviewed ("Dili Gözden Geçirilmiş"), and
  "site sahibi" for the builder. Make glossary capitalisation consistent in TR across both texts (today
  olay işareti / büyük hareket / kur tarihi are lowercase while Veri Kaynağı / Doğruluğu Kontrol
  Edilmiş are capitalised). It is optional: until it is reviewed, the `#editorial-rules` section
  is absent.
- **Sources & Method: corrections prose.** Fact-check and language-review
  `src/content/fixed/sources-corrections/{tr,en}.md` (TR is an agent translation): report by e-mail to
  the footer address, checked against the official source, a corrected text keeps its address and says
  what changed and when, and its facts, sources and each language's wording are checked again; Rate data is fixed from the Data Source, never
  by hand (`pipeline/README.md`). Story 3.7 is done: the text names the "Report an error" link
  (`{reportError}`, filled from the `ReportError.label` label) near the bottom of Rate pages and Event
  Summaries, and says the e-mail it opens already holds the page address. Story 3.8 is done: the text
  says a dated note under the title says what changed ("Corrected on …: …" / "… tarihinde düzeltildi:
  …"), newest first. It is optional: until it is reviewed, the `#corrections` section is absent.
- **"Corrected on…" label.** Language-review `Correction.note` ("{date} tarihinde düzeltildi: {note}")
  in `src/i18n/tr.json` (agent translation, not gated by review flags). It is shown under the title of
  any corrected Event Summary (page, sheet and panel); see "Adding a correction" in
  `docs/editorial-checklist.md`.
- **"Report an error" labels.** Language-review `ReportError.label` ("Hata bildir"),
  `ReportError.subject` ("Hata bildirimi") and `ReportError.body` ("Sayfa: {url}") in
  `src/i18n/tr.json` (agent translations, not gated by review flags). The link sits at the bottom of
  Home, every Currency page and every Event Summary (and inside the Event sheet); its address is
  `contact.email` from `site.config.ts`, so that inbox must be monitored.
- **Sources & Method: editorial and corrections labels.** Language-review `Sources.editorialRules`
  ("Yayın ilkeleri") and `Sources.corrections` ("Düzeltmeler") in `src/i18n/tr.json` (agent
  translations, not gated by review flags).
- **Sources & Method: registry texts.** The TR `usedFor`, `attribution` and `license` texts in
  `src/lib/sources.ts` are agent translations: have a Turkish speaker review them (they are shown on
  the Cards with no review flag). Check the EN texts against the source terms too.
- **Sources & Method: re-read the source terms.** Re-read the EVDS terms of use PDF (`termsUrl`,
  docId=18, §3: use and publish with the source cited, no extra charge passed on to users) and the
  ECB statistics usage policy (free reuse, commercial or not, source quoted, data not modified), then
  update each `license` and `termsCheckedOn` in `src/lib/sources.ts`. Ask whether showing cross rates
  computed from ECB reference rates (e.g. GBP/TRY from EUR/GBP and EUR/TRY) counts as "modifying"
  the data under the ECB policy.
- **Processors still current.** Re-read the policies linked from `src/lib/processors.ts` and update
  each entry's facts and `sourceAccessed` if they changed.
- **Survey Marker: confirm the EVDS series (Story 5.7).** The USD/TRY Outlook's Survey Marker panel
  and its pipeline step ship off: `SURVEY_USD_TRY` in `pipeline/config.ts` has `code: null` and
  `verified: false`. With a live EVDS query, find the TCMB Survey of Market Participants series for
  the expected year-end USD/TRY, and confirm its code, its unit (TRY per 1 USD, no divisor) and its
  date fields (the item date is the survey date; the target is 31 Dec of that year). Also confirm:
  the target year of the series (the current year-end or the next one: `target: "year-end"` assumes
  the survey's own year); that the `dataUrl` query (`pipeline/evds.ts`, daily-style start and end
  dates) suits a series published at survey frequency, not daily (add a frequency parameter if
  needed); and the unit and any divisor, so stored values are not off by a factor (the fetcher
  stores the raw value as TRY per 1 USD); and whether the value is the **median or the mean** of the
  answers: `statistic` defaults to `"median"` (`SURVEY_USD_TRY_STATISTIC` in
  `src/lib/data/constants.ts`), and the panel's sentence names it, so set `"mean"` there if the series
  is the mean. Set `code`, then
  `verified: true`, record a real response in place of the synthetic `tests/fixtures/evds/TP_TEST_SURVEY.json`
  if useful, and run the pipeline once to write `data/series/survey-usd-try.json`. The fixture
  values in `tests/fixtures/site-data/series/survey-usd-try.json` are synthetic, not real TCMB
  figures: never copy them into `data/`.
- **Survey Marker: source terms.** Confirm the EVDS terms of use (docId=18) also cover publishing the
  Survey of Market Participants, and update the `TCMB_SURVEY` entry's `license` and `termsCheckedOn`
  in `src/lib/sources.ts` (today it reuses the EVDS values).
- **Survey Marker: TR texts.** Language-review the `TCMB_SURVEY` `usedFor`, `attribution` and
  `license` texts in `src/lib/sources.ts` and the `Outlook.survey*` labels in `src/i18n/tr.json`
  (agent drafts, not gated by review flags).
- **Learn charts: confirm the CPI and policy-rate EVDS series (Story 6.4).** The pipeline steps for
  `data/series/cpi-yoy.json` and `data/series/policy-rate.json` ship off: `CPI_YOY` and `POLICY_RATE`
  in `pipeline/config.ts` have `code: null` and `verified: false`. With a live EVDS query, find the
  TÜİK CPI series (annual % change, or the index plus the EVDS `formulas` value for annual % change:
  set `formula`) and the TCMB policy rate (one-week repo) series, and confirm for each: the code; the
  unit (stored as percent, e.g. 32.9 = 32.9%, no divisor); the frequency (`frequency`: CPI monthly,
  the policy rate as published or daily) and the EVDS `frequency` code (assumed monthly = 5,
  daily = 1); the earliest date EVDS has (`earliestDate`; nothing before 2005-01-01 is stored); the
  date fields (monthly dates arrive as `YYYY-M`? daily as `DD-MM-YYYY`?) and, with a formula, the
  name of the value field (assumed `{CODE}-{formula}`, `pipeline/fetch-series.ts`); whether EVDS needs an
  aggregation parameter (`aggregationTypes`): the config has no field for it, so that needs a small
  code change in `officialSeriesUrl` (`pipeline/fetch-series.ts`). Then set `verified: true`, record real responses in place of the
  synthetic `tests/fixtures/evds/TP_TEST_CPI.json` and `TP_TEST_POLICY.json` if useful, and run the
  pipeline once. The values in `tests/fixtures/site-data/series/cpi-yoy.json` and `policy-rate.json`
  (and the fake codes `TP.TEST.CPI`, `TP.TEST.POLICY`) are synthetic: never copy them into `data/`.
- **Learn charts: TÜİK attribution and licence.** Confirm the EVDS terms of use (docId=18) cover
  publishing TÜİK CPI delivered through EVDS, and whether TÜİK's own terms of use also apply (and
  what attribution they require); update the `TUIK_EVDS` entry's `attribution`, `license`, `termsUrl`
  and `termsCheckedOn` in `src/lib/sources.ts` (today it reuses the EVDS values).
- **Learn charts: TR texts.** Language-review the `TUIK_EVDS` `usedFor`, `attribution` and `license`
  texts and the new TR `usedFor` sentence of `TCMB_EVDS` (policy rate chart) in `src/lib/sources.ts`
  (agent drafts).
- **Learn: "Official vs street exchange rates" lawyer review (FR-23a, NFR-L7).** The Article in
  `src/content/learn/official-vs-street-rates/` has `requiresLegal: true`; no language of it
  publishes until `legalReviewed: true` is set in its `meta.yaml`, and the build fails if
  `requiresLegal` is removed. It is agent-written (flags `false`), gives no street or parallel figure
  for any currency, and declares no `streetPremiums`. Fact-check and language-review it first, then
  ask the lawyer, and record the date and reviewer in the PR description before setting
  `legalReviewed: true`:
  - whether explaining parallel ("street", "black-market") exchange markets on a site run from
    Türkiye raises any issue under Turkish currency rules (for example Law No. 1567 and Decree No. 32
    on the protection of the value of the Turkish currency) or the rules for exchange offices;
  - whether the closing advice ("the rate you get will be the one quoted by the bank or exchange
    office you use; you can compare that quote with the official rate") could be read as investment
    advice under capital-markets rules, or needs different wording;
  - whether naming the Syrian pound or the Iranian rial anywhere on the site (Phase-2 currencies;
    the site never shows their street figures, and a content lint fails the build if a sentence pairs
    either currency with a number and a street/parallel term) creates risk for the site or for
    readers: Syria's Decree 4/2020 on "false news" about the pound had no repeal found in research,
    and EU and Turkish sanctions rules were not checked;
  - whether the policy for any other currency (a street premium only with its date, a `news` source
    and a `checkedOn` date not older than that source) is acceptable at all, or whether Lira Lens
    should show no street premium for any currency (today's state);
  - whether the paraphrases of the IMF Working Paper 2021/025 and the World Bank blog and data
    story (with one verbatim quotation from the IMF paper, "a reasonable indication of the
    market-clearing rate at a given point in time") are fine to publish with the attribution given
    (each is cited and linked), and whether cited text that is a paraphrase should be marked as one;
  - whether the closing advice should say "licensed" or "authorised" bank or exchange office, and
    whether the Article should say anything about the lira itself (it does not today).
- [ ] **Arabic and Russian native spot-check (Story 7.12, Epic 7 close-out).** Not done at the end of
  Epic 7. Before `ar` or `ru` goes into `locales.enabled`, a native Arabic and a native Russian
  speaker each check a sample of the Claude-reviewed texts (interface strings, a trust page, Event
  Summaries, a Learn Article) and the result is written into the "native spot-check" column of
  `docs/language-review.md` Reviews. The open AR/RU follow-ups are listed in its "Epic 7 close-out
  (Story 7.12)" section.
