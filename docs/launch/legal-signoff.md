# Legal and trust text sign-off (Story 8.10)

This file turns every open legal and trust question into one ordered list. For each item it says
what you decide yourself, what to ask the lawyer (avukat) word for word, and where the answer goes
in the repository. The results are recorded in [`checklist.md`](checklist.md) under NFR-L3, NFR-L4
and NFR-L8.

Nothing here is legal advice. The background research is
`_bmad-output/planning-artifacts/research/legal-trust-pages-2026-11-30.md` (in the planning folder
next to this repository; cited below as "the research", with its row numbers such as 2.4). It was
compiled on 2026-11-30 and was never checked by a lawyer.

Sources gathered here, so you do not need to open them one by one:

- [`docs/pre-launch-checklist.md`](../pre-launch-checklist.md) → Human checks (lawyer and Privacy
  items, Terms questions, the ECB question, the street-rate Article questions);
- `_bmad-output/implementation-artifacts/overnight-log.md` → "Needs the user's attention" (Stories
  1.11, 3.1, 3.2, 3.3, 3.4, 6.8, 8.2, 8.3);
- `_bmad-output/implementation-artifacts/deferred-work.md` (the Story 1.11 SPK items, the 7.4
  translation-notice review, the 7.7 AR/RU legal flags, the 7.11 street-rate AR/RU review, the 8.2
  Privacy facts);
- the research digest above (its "Practical checklist for the site" and "Open items").

## Rules while you work through this

1. **Agents never change legal text or set a review flag.** Every text change below is yours (or
   the lawyer's wording), made in a normal commit or PR.
2. **The AD-6 gate.** A text publishes only when its language file has `factChecked: true` and
   `languageReviewed: true`, and, for Privacy, Terms and the street-rate Article, `legalReviewed:
   true` in its `meta.yaml` (and in each AR/RU file of its own). Set a flag only after the check it
   names has really happened.
3. **After you edit a body,** run `npm test`. Some texts have a reviewed copy under
   `tests/fixtures/site-pages/` or `tests/fixtures/site-fixed/` that a unit test compares with the
   real file (`tests/unit/translations-ar-ru.test.ts`, `tests/unit/fixed-content.test.ts`,
   `tests/unit/privacy-events.test.ts`, `tests/unit/terms-render.test.ts`); the failing test names
   the copy to update. Privacy copies write `(fixture)` where the real file has `[PLACEHOLDER]`.
4. **Private notes stay private.** The lawyer's name, the advice letter, the account holders and
   anybody's personal details go in your private notes, outside this repository. The checklist gets
   only `done` / `blocked` / `not applicable`, a date and, where public, a source.
5. **The gate.** `npm run check:launch` lists what is still open (placeholders, unpublished trust
   pages, `legalReviewed` still false, unticked checklist items).

## Order of work

| Step | What | Who | Needs first |
| --- | --- | --- | --- |
| 1 | Decide and fill in the İletişim details (§1) | you | nothing |
| 2 | Create the Umami account, read Cloudflare's retention, fill the Privacy facts (§2) | you (adult holder for Umami) | NFR-L2 Umami holder |
| 3 | Check the SPK disclaimer word for word against the official text (§5) | you | nothing |
| 4 | Fact-check and language-review Privacy, Terms, About (§2, §4) | you | steps 1–2 |
| 5 | Send the lawyer packet (§0) with questions L-1 to L-24 | you | steps 1–4 |
| 6 | Put each answer where §1–§8 say, then set `legalReviewed` | you | the answers |
| 7 | Send the test e-mail (§1, NFR-L3) | you | step 1 |
| 8 | Link the NFR-L8 evidence (§9) and fill the checklist | you | steps 1–7 |

## §0 The lawyer packet

Send the lawyer these files (as text or PDF), with the questions in §1 to §8 copied as they are:

- the İletişim details as you plan to publish them (from `site.config.ts` `contact`, once filled);
- Privacy: `src/content/pages/privacy/tr.md` and `en.md` (after you have replaced the
  `[PLACEHOLDER]` facts) and the Privacy labels `Privacy.*` and `Footer.privacy` in
  `src/i18n/tr.json` and `en.json`;
- Terms: `src/content/pages/terms/tr.md` and `en.md`, and the `Terms.*`, `Footer.terms` labels;
- the Disclaimer: `src/content/fixed/disclaimer/tr.md` and `en.md`;
- the not-an-official-translation line: `src/content/fixed/translation-notice/{tr,en}.md`;
- the street-rate Article: `src/content/learn/official-vs-street-rates/tr.md` and `en.md`;
- only if Arabic or Russian will be enabled at launch: the `ar.md` / `ru.md` files of Privacy, Terms,
  the Disclaimer and the street-rate Article (§6).

A short description of the site for the cover note: a free, informational Turkish-lira exchange-rate
site run by one person resident in Türkiye; hosted on Cloudflare; cookieless visitor counts by Umami
Cloud; no accounts, forms or cookies; `localStorage` keeps only the chosen language, the last
currency pair and whether a language suggestion was closed; ads and donations built but switched off.

## §1 İletişim (Law 5651) — NFR-L3

**Where it shows:** About & İletişim (`/{lang}/about/#contact`), linked from every page footer,
including Home. The values come only from `site.config.ts` → `contact` (validated by
`src/lib/contact.ts`). Today they are `[PLACEHOLDER]` values and `iletisim@placeholder.invalid`, and
`npm run check:launch` fails on each.

**You decide first (no lawyer needed to start):**

- the full name (ad soyad) to publish;
- the residence detail: the research (1.4) reads Regulation Art. 5(1)(b) as "yerleşim yeri"; the
  drafts assume the city level (for example "Ankara, Türkiye");
- a monitored contact e-mail that is not your personal address (official notices can be served by
  e-mail, research 1.6);
- a phone number.

Fill them into `site.config.ts` `contact.name`, `contact.residence`, `contact.email`,
`contact.phone`. Then run `npm run lint`, `npm run build` and `npm run check:launch`: the four
contact lines disappear.

**Ask the lawyer:**

- **L-1.** "My site is free and carries no ads at launch. Does Law 5651 Art. 3 and the 2007
  Regulation Art. 5 require me, as an individual content provider, to publish my identity details
  from launch, or only once the site becomes 'ticari veya ekonomik amaçlı' (for example when ads go
  on)? I plan to publish them from launch anyway." (research 1.4, 1.5)
- **L-2.** "Is a city-level residence (for example 'Ankara, Türkiye') enough for 'yerleşim yeri',
  or must it be a full address?"
- **L-3.** "Are name, residence, e-mail and phone, under an 'İletişim' heading reachable from the
  homepage footer, plus the hosting provider's identity, complete? Is anything else required (for
  example a KEP address)?"
- **L-4.** "Is 'Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA' the right legal
  entity and address to show as the hosting provider (yer sağlayıcı)?" (`contact.hosting` in
  `site.config.ts`; the address came from no cited official source.)

**Where the answers go:** `site.config.ts` `contact` (values and `hosting`); the About text
`src/content/pages/about/{tr,en}.md` if its wording must change (it also says the developer lives in
Türkiye, "Türkiye'de yaşayan": confirm or remove). Record in `checklist.md` → NFR-L3.

**Test e-mail (NFR-L3):** from another account, send a test e-mail to the published address, check
it arrives, and answer it. Record only the date.

## §2 Privacy notice (KVKK Art. 10, GDPR) — NFR-L3

**Files:** `src/content/pages/privacy/tr.md` and `en.md` (agent drafts, all flags false,
`meta.yaml` `requiresLegal: true`, `legalReviewed: false`). Until all are set, there is no Privacy
page and no footer Privacy link. The build fails if Privacy publishes in any language without a
native Turkish text, or with a `[PLACEHOLDER]` left.

**Fill these facts yourself first** (each file has them; the AR/RU drafts have the same five):

| # | Line (en.md / tr.md) | Fact to fill | Where you find it |
| --- | --- | --- | --- |
| P-1 | 28 / 28 | Umami Cloud's full list of recorded fields | Umami's docs or privacy policy, once the account exists |
| P-2 | 44 / 44 | the Umami Cloud region used (EU or US; prefer EU) | the Umami website settings (checklist → NFR-L8 analytics, "EU region") |
| P-3 | 44 / 44 | the KVKK Art. 9 basis for the transfer | the lawyer's answer to L-5 to L-7 |
| P-4 | 50 / 50 | how long Cloudflare keeps this site's request logs | Cloudflare's privacy policy and docs (the policy effective 2025-11-04 gives no end-user figure); ask Cloudflare support if needed |
| P-5 | 51 / 51 | the Umami Cloud plan and its retention (Hobby 6 months, Pro 2 years per the FAQ read 2026-12-01) | the Umami account |

If the region is not "United States or European Union", also update the label
`Privacy.umamiCountries` in `src/i18n/{tr,en}.json`.

**Line-by-line check against the research (practical checklist items 2 and 3).** Before the
lawyer, tick each against both texts in your notes:

- the controller's identity and the contact e-mail (shown from `site.config.ts`);
- the data processed: request data (IP address, user agent, request logs) via Cloudflare;
  cookieless counts via Umami (the four events `chart_view`, `event_open`, `outlook_view`,
  `language_switch`, with only `pair` and `lang`; `tests/unit/privacy-events.test.ts` keeps this
  wording tied to `src/lib/track.ts`);
- purposes (delivery, security, statistics) and legal basis (KVKK 5(2)(f), GDPR 6(1)(f));
- recipients and countries, including the transfers abroad (see §3);
- retention (P-4, P-5);
- KVKK Art. 11 rights and how to use them (by e-mail to the contact address), and the complaint
  route to the Kurul;
- what `localStorage` keeps (`ll.lang`, `ll.lastPair`, `ll.langNoticeDismissed`), that it is set
  only on the visitor's choice, never sent, and how to clear it; and that no cookies are set.

**Ask the lawyer:**

- **L-8.** "Please review this KVKK Art. 10 aydınlatma metni and its English version (also meant as
  the GDPR notice for EU visitors): purposes, legal basis 5(2)(f) / 6(1)(f), recipients, transfers,
  retention, Art. 11 rights and complaint routes. What must change?"
- **L-9.** "The notice calls the visitor statistics 'anonymous'. Umami records no cookies and no IP
  address, but does record browser, OS, device type, screen size and country. Is 'anonymous' an
  accurate word under KVKK and GDPR, and does the legitimate-interest basis fit?"
- **L-10.** "The Privacy labels say device storage 'needs no consent' because it is set only on the
  visitor's choice (by analogy with the KVKK cookie guide's Kriter B, which says nothing about
  localStorage). Is that statement safe?" (research 3.1, 3.2; label `Privacy.deviceStorageIntro`)
- **L-11.** "Must the English notice be published natively at launch for EU visitors (GDPR Art. 12),
  or may English visitors see the Turkish text? Is an EU representative (GDPR Art. 27) needed, or
  does the Art. 27(2)(a) exemption apply?" (research 4.1, 4.2)
- **L-12.** "Should the notice show an effective or 'last updated' date?"

**Where the answers go:** the two Markdown files (and their AR/RU drafts, §6), the `Privacy.*` and
`Footer.privacy` labels in `src/i18n/{tr,en}.json` (these carry legal claims and are not behind a
review flag). After the lawyer agrees: set `factChecked` and `languageReviewed` in each language
file, and `legalReviewed: true` in `src/content/pages/privacy/meta.yaml`. Record in `checklist.md`
→ NFR-L3.

## §3 KVKK Art. 9 transfers abroad (Cloudflare, Umami) — NFR-L8

Research 2.4 and 2.5: since 1 June 2024, a transfer abroad needs an adequacy decision, or an
appropriate safeguard such as the Board's standard contract, which must be notified to the Kurum
within 5 business days of signing; otherwise only the incidental ("arızi") cases of Art. 9(6) apply.
Visitor IP addresses reach Cloudflare (US, EEA) and, for analytics, Umami Cloud (EU or US). The
research found no adequacy decision and did not check whether either provider offers the KVKK
standard contract.

**Ask the lawyer:**

- **L-5.** "For a one-person informational site, what is the right Art. 9 basis for the transfer of
  visitor request data (IP address, user agent) to Cloudflare, Inc. (US and EEA)?"
- **L-6.** "And for Umami Cloud (EU region if available, otherwise US)?"
- **L-7.** "If a standard contract is needed: who signs it (Cloudflare and Umami act as processors),
  how do I notify the Kurum within 5 business days, and what must the Privacy notice say? If neither
  provider will sign one, what are my options (for example another analytics set-up, or explicit
  consent)?"

**Where the answers go:** the advice letter and its date → your private notes. The required action
(contract signed and notified, a text change, a settings change) → done before launch. The Privacy
wording → P-3 in `src/content/pages/privacy/{tr,en}.md` (§2). Record in `checklist.md` → NFR-L8 —
the rest of the legal research ("KVKK Art. 9 lawyer view"): `done` with the date only when every
required action is complete; otherwise NFR-L8 stays `blocked`.

## §4 Terms of use (FR-41) — NFR-L8

**Files:** `src/content/pages/terms/tr.md` and `en.md` (agent drafts, flags false, `meta.yaml`
`legalReviewed: false`), and the `Terms.*`, `Footer.terms` and `Seo.termsDescription` labels in
`src/i18n/{tr,en}.json` (not behind a review flag; the TR SEO description "veriler kaynağıyla
belirtilir" reads awkwardly). The drafts say: general information only, no warranty, no buy or sell
signals, Rate data always free and never behind a paid plan or account, content and Data Source
terms, links, changes, and the law of the Republic of Türkiye.

**Ask the lawyer:**

- **L-13.** "Please review these Terms. Do they need a jurisdiction clause (which courts and
  enforcement offices), and if so, what wording?"
- **L-14.** "Do they need an effective date or 'last updated' date?"
- **L-15.** "Is a limitation-of-liability clause needed, and what may it say for a free
  informational site?"
- **L-16.** "Should there be acceptable-use rules, including automated access (scraping, bulk
  downloads)?"
- **L-17.** "The site's own texts and design 'belong to the owner'. What reuse terms should we
  state?"
- **L-18.** "Does 'by using the site, you accept these terms' bind visitors under Law No. 6502 on
  consumer protection, or is different wording needed?"
- **L-19.** "The Terms promise that rate data is 'always free' and 'never behind a paid plan or an
  account' (a product rule, FR-31). Is that permanent promise worded safely, and does it limit ads or
  donations later?" (overnight-log, Stories 3.3 and 8.3)

**Where the answers go:** both Terms files and the labels above. Then set the language flags and
`legalReviewed: true` in `src/content/pages/terms/meta.yaml`. Check that the Terms page's Data
Sources section links to `/{lang}/sources/#data-sources` once Sources & Method publishes. Record in
`checklist.md` → NFR-L8 — the rest of the legal research ("Terms of use").

## §5 SPK disclaimer, word for word (Tebliğ III-37.1, EK/3) — NFR-L4

**Files:** `src/content/fixed/disclaimer/tr.md` (shown on every page as the last element, inside
`lang="tr"`, by `src/components/Disclaimer.astro`) and `en.md` (its English translation, shown below
it on non-Turkish pages). Both have `factChecked: true` and `languageReviewed: true` only so that the
build could publish: **the Turkish text was written from memory in Story 1.11, not copied from the
Resmî Gazete.** It is the most important check in this file.

**What you do yourself:**

1. Find the official text of SPK Tebliğ III-37.1 (Yatırım Hizmetleri ve Faaliyetleri ile Yan
   Hizmetlere İlişkin Esaslar Tebliği), Annex 3 (EK/3), in the Resmî Gazete or on
   `mevzuat.gov.tr` / `spk.gov.tr`. Note the Resmî Gazete date and number.
2. Compare it with `src/content/fixed/disclaimer/tr.md` **word for word**, including punctuation.
   The current text starts "Burada yer alan bilgiler genel niteliktedir." and ends "… beklentilerinize
   uygun sonuçlar doğurmayabilir."
3. If anything differs, copy the official wording into `tr.md` (body only), then update
   `tests/fixtures/site-fixed/disclaimer/tr.md` to the same body (a unit test compares them).
4. Check that `en.md` says the same thing in English (meaning, not word for word).
5. Run `npm run build`: the build check "Disclaimer on every page" (`disclaimerErrors` in
   `scripts/check-dist.mjs`) and `tests/e2e/disclaimer.spec.ts` must still pass (Turkish block in
   `lang="tr"`, last in the footer, once per page).

**Ask the lawyer:**

- **L-20.** "Is this the exact EK/3 warning text, and is a site that gives no investment advice
  required, or merely well advised, to show it?"
- **L-21.** "Research note [24] says Art. 79(1) wants the EK/3 warning 'in the same font and size'
  as the text it accompanies. The site shows it in a smaller caption style at the end of every page.
  Does Art. 79(1) apply here, and if so, must it be the body text size?" (deferred-work, Story 1.11)

**Where the answers go:** `src/content/fixed/disclaimer/tr.md` and `en.md` (and their fixture
copies). If L-21 says body size, that is a design change to `src/components/Disclaimer.astro` (and
DESIGN.md's Disclaimer component): open it as a separate change. Record the official source (Resmî
Gazete date and number), the check date and the lawyer's confirmation date in `checklist.md` →
NFR-L4.

## §6 Arabic and Russian legal texts — NFR-L4, NFR-L8 (only if AR or RU is enabled at launch)

If neither Arabic nor Russian is in `site.config.ts` `locales.enabled` at launch, record each item
below as "not applicable until enabled" in the checklist and stop here.

Each AR/RU file of a legal text carries its **own** gate: `requiresLegal: true` and
`legalReviewed: false` in the file itself. A lawyer's review of TR/EN does **not** publish them.
Until an AR/RU file publishes, those pages show Turkish then English, with the
missing-translation notice.

| File | Lawyer point |
| --- | --- |
| `src/content/fixed/disclaimer/ar.md` | Is «الاستشارات الاستثمارية» the right term for "yatırım danışmanlığı", and is the sentence on banks that do not accept deposits correct? |
| `src/content/fixed/disclaimer/ru.md` | «не входят в рамки инвестиционного консультирования» and «банки, не принимающие вклады»: right terms? |
| `src/content/pages/privacy/{ar,ru}.md` | the KVKK Board and Kurum names in Arabic and Russian; the same five `[PLACEHOLDER]` facts as §2 |
| `src/content/pages/terms/{ar,ru}.md` | same meaning as TR/EN; the About page is named in plain text («من نحن», «О проекте») |
| `src/content/learn/official-vs-street-rates/{ar,ru}.md` | its own legal review (§7); they give no street figure |
| `src/content/fixed/translation-notice/{tr,en,ar,ru}.md` | see L-22 |

- **L-22.** "TCMB's EVDS terms §3 say translations into languages other than Turkish and English
  must state they are not official TCMB translations (research 5.5). Our line says: 'Translations of
  TCMB data and texts on this site are not official translations. The Turkish text is
  authoritative.' Must it name TCMB or EVDS exactly? Is 'The Turkish text is authoritative' right,
  given most site text is our own and TCMB also publishes in English? Should it link the official
  source?" (deferred-work, Story 7.4)

**The build test (already in place, confirmed for this story):** every page under `/ar/` and `/ru/`
must carry exactly one not-an-official-translation line, as the footer element just before the
Disclaimer, and no other page may have one. `src/components/UnofficialTranslationLine.astro` stops
the build when no publishable `translation-notice` text resolves for the language, and
`unofficialLineErrors` in `scripts/check-dist.mjs` (run by `npm run build` on every built page,
including the AR/RU fixture build) fails the build if an AR/RU page lacks it, has two, or has it in
the wrong place. Tests: `tests/unit/check-dist.test.ts` ("unofficialLineErrors() (Story 7.4)"),
`tests/e2e/translation-fallback.spec.ts` and `tests/e2e/trust-pages-ar-ru.spec.ts`. Its TR/EN/AR/RU
texts are drafts with all flags false, so enabling AR or RU fails the build until they are reviewed.

**Where the answers go:** each file above; set its own `legalReviewed` (and language flags) only
after the lawyer and the language review. Record in `checklist.md` → NFR-L4 (AR/RU Disclaimer) and
NFR-L8 — the rest of the legal research (AR/RU line).

## §7 The "Official vs street exchange rates" Article — NFR-L7

**Files:** `src/content/learn/official-vs-street-rates/` (`meta.yaml` `requiresLegal: true`, no
`legalReviewed`; all language flags false). It shows no street or parallel figure for any currency
and declares no `streetPremiums`. It does not have to launch: if it stays unpublished, the checklist
says so and NFR-L7 is "not applicable: Article not published".

Fact-check and language-review it first (the facts to check are in overnight-log, Story 6.8). Then:

- **L-23.** The six questions already written in
  [`docs/pre-launch-checklist.md` → "Learn: 'Official vs street exchange rates' lawyer review"](../pre-launch-checklist.md#human-checks),
  copied as they are: Turkish currency rules (Law No. 1567, Decree No. 32) and exchange-office rules;
  whether the closing advice reads as investment advice; naming the Syrian pound or Iranian rial
  (Syria's Decree 4/2020, sanctions not checked); whether any street premium may ever be shown; the
  IMF and World Bank paraphrases and the one verbatim quotation; "licensed" or "authorised" bank or
  exchange office.

**Where the answers go:** the Article's `tr.md` / `en.md` (and fixture copy
`tests/fixtures/site-learn/learn/official-vs-street-rates/`), then `legalReviewed: true` in its
`meta.yaml` (record the date in the PR description, never the reviewer's name in the repo). Record in
`checklist.md` → NFR-L7.

## §8 Data Source terms: ECB "must not be modified", EVDS, survey, TÜİK — NFR-L8, NFR-C5

The ECB statistics usage policy allows free reuse with the source quoted, as long as the data is
**not modified**. On ECB backup days the site shows cross rates computed from ECB reference rates
(for example GBP/TRY from EUR/GBP and EUR/TRY), and labels them as calculated.

- **L-24.** "Does showing a cross rate computed from ECB reference rates, clearly labelled as
  calculated and credited to the ECB, count as 'modifying' the data under the ECB policy? If so, what
  should we do (for example show only the direct EUR/TRY rate on backup days)?"

Also re-read yourself (the dates are in `go-live.md`, research freshness):

- the EVDS terms of use PDF (`termsUrl`, docId=18): §3 use and publish with the source cited, no
  extra charge to users, the translation statement; and whether they also cover the TCMB Survey of
  Market Participants and TÜİK CPI delivered through EVDS, and whether TÜİK's own terms apply;
- the ECB policy above.

**Where the answers go:** `src/lib/sources.ts`: each source's `license`, `attribution` and
`termsCheckedOn` (TCMB EVDS, ECB, `TCMB_SURVEY`, `TUIK_EVDS`). If L-24 says no cross rates, that is a
code change to the ECB backup (`pipeline/run.ts`, `src/lib/analytics/derive.ts`): open it as a
separate change. Record in `checklist.md` → NFR-L8 — the rest of the legal research.

## §9 NFR-L8 evidence links

NFR-L8 is done only when each row below is done and linked in the checklist.

| NFR-L8 item | Evidence | Checklist section |
| --- | --- | --- |
| KVKK Art. 9 lawyer view and required actions | §3 above; the advice in private notes | NFR-L8 — the rest of the legal research |
| Umami data-minimising settings (EU region, no IP storage, shortest retention) | Story 8.2; Umami website settings | [NFR-L8 — Analytics (Umami) and Cloudflare settings](checklist.md#nfr-l8--analytics-umami-and-cloudflare-settings) |
| Cloudflare: no extra logging, Logpush or Web Analytics | Story 8.2; Cloudflare dashboard | same section |
| "Reklam" label on Ad slots | Story 8.3: `src/components/AdSlot.astro`, `tests/e2e/monetization.spec.ts` | [NFR-L8 — the "Reklam" ad label](checklist.md#nfr-l8--the-reklam-ad-label) |
| Umami and AdSense holder age rules | Story 8.1 | [NFR-L2](checklist.md#nfr-l2-service-account-age-rules) and Monetization gate (AdSense only if ads go on) |
| AR/RU not-an-official-translation line | §6 build test; or "not applicable until enabled" | NFR-L8 — the rest of the legal research |
| Terms of use (general information only, no warranty, data credited to its Data Sources, Turkish law) | §4 | NFR-L8 — the rest of the legal research |
| ECB and EVDS terms questions | §8 | NFR-L8 — the rest of the legal research |

## Not at launch: monetization

Ads and donations stay off at launch. Before either goes on, Privacy, Terms and About must change
(cookies, the consent tool, the ad network, funding) and the lawyer's L-19 answer applies. Those
steps are in [`checklist.md` → Monetization gate](checklist.md#monetization-gate-prd-72-stays-off-at-launch);
they are not part of this sign-off.
