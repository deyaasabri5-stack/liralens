# Language review log (Arabic and Russian)

This file records every Arabic (`ar`) and Russian (`ru`) text that has passed a language review.
`npm run lint` and `npm run build` read it (`scripts/check-translations.ts`, Story 7.8).

## The rule

- **Review flags are set only after a separate review pass.** `languageReviewed` (and
  `factChecked`, and a translation's own `legalReviewed`) become `true` on an `ar.md`/`ru.md` file
  only after a separate Claude Language-Review pass has compared it with its source language (the
  English or Turkish file it was translated from). That pass is a later step. It is never part of
  the build story that wrote the text.
- **Agent-written text is never marked reviewed inside a build story.** A build story ships its
  Arabic and Russian text with the flags `false`, and lists it under "Pending review" below.
- **A text that fails the review stays `false`.** The page then falls back to English (or Turkish)
  with the missing-translation notice (Story 7.4). Nobody ever reads an unreviewed translation.
- **Every review gets a row in the Reviews table**, in the same change that sets the flags. The
  build fails when a publishable `ar`/`ru` file in `src/content/` has no row with its item id,
  collection and language.
- **Every reviewed file records what it was reviewed against** (`reviewedAgainst`, below). When
  the English or Turkish source changes after the review, the build fails until the translation is
  reviewed again and the new hash is recorded.
- **Native spot-check.** The last column stays empty until a native Arabic or Russian speaker has
  checked a sample. Epic 8 carries its status onto the pre-launch checklist.

Collections, as written in the table: `events` (Event Summaries), `upcoming` (Upcoming notes),
`learn` (Learn Articles), `fixed` (fixed texts) and `pages` (trust pages). The item id is the
directory name, e.g. `2018-08-currency-crisis` or `disclaimer`.

## Recording the source hash

A reviewed `ar.md`/`ru.md` carries, in its frontmatter:

```yaml
reviewedAgainst:
  lang: en        # the source language the reviewer compared it with: en or tr
  sha256: "3f2a…" # the full 64-character hash of that source file, quoted (an all-digit or
                  # "1e5…"-like hash would otherwise be read as a number)
```

The hash is the SHA-256 hex of the source file's reader-facing text, joined with newlines: its
`title` (when it has one), its `description` (Learn) and each correction note
(`corrections[].note`) when present, then its Markdown body after the frontmatter. The text is
NFC-normalised, line endings are turned into LF and the whole is trimmed (`sourceHash` in
`src/lib/content/translation-checks.ts`). Compute it with:

```sh
node scripts/check-translations.ts --hash src/content/events/2018-08-currency-crisis/en.md
```

It prints the full hash (for `reviewedAgainst.sha256`) and its first 12 characters (for the
"source" column below, e.g. `en 3f2a9c0d41b7`). Review flags do not change the hash; an edit to the
title, description, a correction note or the body does.

The build checks each publishable translation's row: it needs a date, a reviewer and a source cell
equal to `{reviewedAgainst.lang} {first 12 of reviewedAgainst.sha256}`. So recording a new hash
needs a new logged review (a new row, or the row updated with the new date and source).

## Reviews

| item id | collection | language | date | reviewer | source (lang + sha256 first 12) | native spot-check |
|---|---|---|---|---|---|---|
| 2006-06-tcmb-rate-hike | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 16aedf0a9f1d | |
| 2006-06-tcmb-rate-hike | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 16aedf0a9f1d | |
| 2008-10-global-financial-crisis | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 48e0ec4230b6 | |
| 2008-10-global-financial-crisis | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 48e0ec4230b6 | |
| 2013-06-fed-taper-signal | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 4f988c561d34 | |
| 2013-06-fed-taper-signal | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 4f988c561d34 | |
| 2014-01-tcmb-emergency-hike | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 67a6acc6bb21 | |
| 2014-01-tcmb-emergency-hike | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 67a6acc6bb21 | |
| 2016-07-coup-attempt | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 0a5d35fb86cb | |
| 2016-07-coup-attempt | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 0a5d35fb86cb | |
| 2016-11-tcmb-rate-decision | events | ar | 2027-01-01 | Claude (separate AI review pass) | en dbfa4f94445b | |
| 2016-11-tcmb-rate-decision | events | ru | 2027-01-01 | Claude (separate AI review pass) | en dbfa4f94445b | |
| 2017-12-tuik-inflation | events | ar | 2027-01-01 | Claude (separate AI review pass) | en c62a41da4e1d | |
| 2017-12-tuik-inflation | events | ru | 2027-01-01 | Claude (separate AI review pass) | en c62a41da4e1d | |
| 2018-05-tcmb-emergency-hike | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 8d95285d2119 | |
| 2018-05-tcmb-emergency-hike | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 8d95285d2119 | |
| 2018-08-currency-crisis | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 7dd6f5c7873a | |
| 2018-08-currency-crisis | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 7dd6f5c7873a | |
| 2018-09-tcmb-rate-decision | events | ar | 2027-01-01 | Claude (separate AI review pass) | en df25d36ea02f | |
| 2018-09-tcmb-rate-decision | events | ru | 2027-01-01 | Claude (separate AI review pass) | en df25d36ea02f | |
| 2018-10-tuik-inflation | events | ar | 2027-01-01 | Claude (separate AI review pass) | en ba710f93416d | |
| 2018-10-tuik-inflation | events | ru | 2027-01-01 | Claude (separate AI review pass) | en ba710f93416d | |
| 2019-07-tcmb-rate-cut | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 81def24d59eb | |
| 2019-07-tcmb-rate-cut | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 81def24d59eb | |
| 2020-11-tcmb-rate-hike | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 88a046b7a34b | |
| 2020-11-tcmb-rate-hike | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 88a046b7a34b | |
| 2021-03-tcmb-governor-dismissed | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 9e205e87b2c1 | |
| 2021-03-tcmb-governor-dismissed | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 9e205e87b2c1 | |
| 2021-11-tcmb-rate-cut | events | ar | 2027-01-01 | Claude (separate AI review pass) | en e527de7cd9c5 | |
| 2021-11-tcmb-rate-cut | events | ru | 2027-01-01 | Claude (separate AI review pass) | en e527de7cd9c5 | |
| 2021-12-fx-protected-deposits | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 2a5b89297aa2 | |
| 2021-12-fx-protected-deposits | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 2a5b89297aa2 | |
| 2021-12-tuik-inflation | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 0b3bca4d37ac | |
| 2021-12-tuik-inflation | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 0b3bca4d37ac | |
| 2022-06-bddk-lira-loan-curbs | events | ar | 2027-01-01 | Claude (separate AI review pass) | en c38b455b75aa | |
| 2022-06-bddk-lira-loan-curbs | events | ru | 2027-01-01 | Claude (separate AI review pass) | en c38b455b75aa | |
| 2022-08-tcmb-rate-cut | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 33964db7a3fb | |
| 2022-08-tcmb-rate-cut | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 33964db7a3fb | |
| 2022-11-tuik-inflation | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 765d3ea27456 | |
| 2022-11-tuik-inflation | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 765d3ea27456 | |
| 2023-06-tcmb-rate-decision | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 71c5e1c8e50f | |
| 2023-06-tcmb-rate-decision | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 71c5e1c8e50f | |
| 2023-08-tcmb-rate-hike | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 802c2c33a69d | |
| 2023-08-tcmb-rate-hike | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 802c2c33a69d | |
| 2024-03-tcmb-rate-decision | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 2d7f00b8d225 | |
| 2024-03-tcmb-rate-decision | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 2d7f00b8d225 | |
| 2024-06-tuik-inflation | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 8cf1fbc01532 | |
| 2024-06-tuik-inflation | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 8cf1fbc01532 | |
| 2024-12-tcmb-rate-cut | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 18cd06bb01c1 | |
| 2024-12-tcmb-rate-cut | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 18cd06bb01c1 | |
| 2025-03-lira-selloff-detention | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 2d9004af3852 | |
| 2025-03-lira-selloff-detention | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 2d9004af3852 | |
| 2026-03-tcmb-rate-decision | events | ar | 2027-01-01 | Claude (separate AI review pass) | en 4bbfde667132 | |
| 2026-03-tcmb-rate-decision | events | ru | 2027-01-01 | Claude (separate AI review pass) | en 4bbfde667132 | |
| cpi-release-2026-12-03 | upcoming | ar | 2027-01-01 | Claude (separate AI review pass) | en 943f9b41df19 | |
| cpi-release-2026-12-03 | upcoming | ru | 2027-01-01 | Claude (separate AI review pass) | en 943f9b41df19 | |
| tcmb-decision-2026-12-10 | upcoming | ar | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2026-12-10 | upcoming | ru | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2027-01-21 | upcoming | ar | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2027-01-21 | upcoming | ru | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2027-03-18 | upcoming | ar | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2027-03-18 | upcoming | ru | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2027-04-22 | upcoming | ar | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2027-04-22 | upcoming | ru | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2027-06-10 | upcoming | ar | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| tcmb-decision-2027-06-10 | upcoming | ru | 2027-01-01 | Claude (separate AI review pass) | en 8a222b56aec0 | |
| how-tcmb-rates-affect-the-lira | learn | ar | 2027-01-01 | Claude (separate AI review pass) | en 3f567f8ad2f7 | |
| how-tcmb-rates-affect-the-lira | learn | ru | 2027-01-01 | Claude (separate AI review pass) | en 3f567f8ad2f7 | |
| lira-in-2018-and-2021 | learn | ar | 2027-01-01 | Claude (separate AI review pass) | en 824761cc12e5 | |
| lira-in-2018-and-2021 | learn | ru | 2027-01-01 | Claude (separate AI review pass) | en 824761cc12e5 | |
| what-is-inflation | learn | ar | 2027-01-01 | Claude (separate AI review pass) | en ac08e3d1d60d | |
| what-is-inflation | learn | ru | 2027-01-01 | Claude (separate AI review pass) | en ac08e3d1d60d | |
| what-moves-a-currency | learn | ar | 2027-01-01 | Claude (separate AI review pass) | en 48bb08e38bdc | |
| what-moves-a-currency | learn | ru | 2027-01-01 | Claude (separate AI review pass) | en 48bb08e38bdc | |
| why-cant-anyone-predict-the-dollar | learn | ar | 2027-01-01 | Claude (separate AI review pass) | en 4d31a6beff18 | |
| why-cant-anyone-predict-the-dollar | learn | ru | 2027-01-01 | Claude (separate AI review pass) | en 4d31a6beff18 | |
| derived-peg | fixed | ar | 2027-01-01 | Claude (separate AI review pass) | en 11bc23267b97 | |
| derived-peg | fixed | ru | 2027-01-01 | Claude (separate AI review pass) | en 11bc23267b97 | |
| derived-through-try | fixed | ar | 2027-01-01 | Claude (separate AI review pass) | en 195976e7a894 | |
| derived-through-try | fixed | ru | 2027-01-01 | Claude (separate AI review pass) | en 195976e7a894 | |
| sources-calculations | fixed | ar | 2027-01-01 | Claude (separate AI review pass) | en b90b37484aaa | |
| sources-calculations | fixed | ru | 2027-01-01 | Claude (separate AI review pass) | en b90b37484aaa | |
| sources-corrections | fixed | ar | 2027-01-01 | Claude (separate AI review pass) | en 5e67e1f5b239 | |
| sources-corrections | fixed | ru | 2027-01-01 | Claude (separate AI review pass) | en 5e67e1f5b239 | |
| sources-data | fixed | ar | 2027-01-01 | Claude (separate AI review pass) | en b992171de94f | |
| sources-data | fixed | ru | 2027-01-01 | Claude (separate AI review pass) | en b992171de94f | |
| sources-editorial | fixed | ar | 2027-01-01 | Claude (separate AI review pass) | en 284305d222bb | |
| sources-editorial | fixed | ru | 2027-01-01 | Claude (separate AI review pass) | en 284305d222bb | |
| translation-notice | fixed | ar | 2027-01-01 | Claude (separate AI review pass) | en e6a1eddd9269 | |
| translation-notice | fixed | ru | 2027-01-01 | Claude (separate AI review pass) | en e6a1eddd9269 | |
| sources | pages | ar | 2027-01-01 | Claude (separate AI review pass) | en 1a399cfd70ed | |
| sources | pages | ru | 2027-01-01 | Claude (separate AI review pass) | en 1a399cfd70ed | |

The reviews of 2027-01-01 were AI passes, separate from the drafting stories; no native speaker has checked
them yet. Reports: `_bmad-output/implementation-artifacts/factcheck/langreview-*.md`. `ar.json`, `ru.json`,
the currency names and the source labels were reviewed in the same passes.

## Pending review

Everything listed in the Reviews table above is done; the entries below are kept as drafting notes.
Still pending: the Outlook texts, `about`, and (also waiting for a lawyer) `disclaimer`, `privacy`,
`terms` and `official-vs-street-rates`.

Agent drafts. None of these has been reviewed; their review flags stay `false` until a separate
Claude Language-Review pass (and, where possible, a native-speaker check) moves them into the
Reviews table above.

- **Story 7.7 fixed texts and trust pages (30 files):** `src/content/fixed/{id}/ar.md` and
  `ru.md` for `derived-peg`, `derived-through-try`, `disclaimer`, `outlook-explanation`,
  `outlook-explanation-all-held`, `sources-calculations`, `sources-corrections`, `sources-data`,
  `sources-editorial`, `sources-outlook-backtest` and `sources-outlook-method`; and
  `src/content/pages/{id}/ar.md` and `ru.md` for `about`, `privacy`, `sources` and `terms`. The
  Disclaimer and the legal pages also wait for the legal confirmation of their wording (Epic 8).
- **Story 7.9 Arabic Event Summaries and Upcoming notes (33 files):** `src/content/events/{id}/ar.md`
  for all 27 Events (`2024-08-unexplained-lira-move` was deleted on 2026-12-08; the AR/RU drafts of its
  replacement `2022-06-bddk-lira-loan-curbs` were written after its TR/EN text was published) and `src/content/upcoming/{id}/ar.md` for all 6 Upcoming notes. Each starts with
  a header comment naming the en.md hash it was translated from; the TR/EN texts are themselves
  unreviewed drafts, so a review compares against the fact-checked version once it exists. No
  lint-list word had to be rephrased. For the reviewer: people's names in Arabic script (e.g. ناجي
  آغبال, حفيظة غاية أركان, محمد شيمشك, أكرم إمام أوغلو, مراد أويسال, مراد تشتين قايا, شهاب قاوجي أوغلو),
  outlet names kept in Latin script inside `<bdi>` (except Anadolu Agency, written «وكالة الأناضول»
  everywhere), «سعر الفائدة الرئيسي» for "policy rate" throughout, and present-tense headline titles such as
  «الليرة تضعف» (2025-03), which pass the lint but should read as headlines, not forecasts.
- **Story 7.10 Russian Event Summaries and Upcoming notes (33 files):** `src/content/events/{id}/ru.md`
  for all 27 Events (see the Arabic entry above) and `src/content/upcoming/{id}/ru.md` for all 6 Upcoming notes (the 5 TCMB
  notes have identical en.md files, so their ru.md files are identical too; nothing checks that they
  stay identical). Each starts with a header comment
  naming the en.md hash it was translated from; the TR/EN texts are themselves unreviewed drafts, so
  a review compares against the fact-checked version once it exists. No lint-list word had to be
  rephrased; the drafts avoid «прогноз», «ожидается/ожидают» and «вероятно» altogether ("forecast"
  is «медианная оценка», «оценки» or «ждали»; "Reuters poll" is «опрос Reuters») and one
  draft avoids «опустилась» (close to the listed «опустится») with «достигла … минимума»; other
  forms of the verb («опустился», «опускалась») remain in 2014-01, 2016-11, 2017-12 and 2018-05 and
  pass the lint, but the reviewer should check them. Glossary
  used throughout, for the reviewer to check:
  - policy rate «ключевая ставка», glossed on first use in each file (e.g. «основная процентная
    ставка, которую устанавливает центральный банк»; where en.md names it, «ставка аукционов
    недельного репо»);
  - TCMB «Центральный банк Турецкой Республики (TCMB)» on first use, then «TCMB» or «центральный
    банк» (in 2018-10, 2021-12 and 2022-11, where en.md never names TCMB, the drafts say only
    «центральный банк»; 2025-03 spells the full name out where en.md says "the central bank's
    Monetary Policy Committee");
  - TÜİK «Турецкий статистический институт (TÜİK)»; Monetary Policy Committee «Комитет по
    денежно-кредитной политике»; lira «лира» («турецкая лира» only where en.md says "Turkish
    lira"); US Federal Reserve «Федеральная резервная система США (ФРС)»;
  - overnight borrowing / lending rate «ставка по однодневным депозитам / кредитам»; late
    liquidity window «окно поздней ликвидности»; marginal funding rate «ставка маржинального
    фондирования»; interim meeting «внеплановое заседание»; extraordinary meeting «внеочередное
    заседание»; easing cycle «цикл смягчения»; tightening «ужесточение политики»; median forecast
    «медианная оценка»; record / all-time low «рекордный / исторический минимум»;
  - link text: «пресс-релиз TCMB», «опрос Reuters», «Reuters через Euronews / Cyprus Mail»; outlet
    and source names (Reuters, Daily Sabah, Anadolu Agency, Bloomberg, Hürriyet Daily News, AP, Resmî
    Gazete) stay in Latin script;
  - people's names in Cyrillic (e.g. Наджи Агбал, Хафизе Гайе Эркан, Мехмет Шимшек, Экрем Имамоглу,
    Мурат Уйсал, Мурат Четинкая, Шахап Кавджиоглу, Бен Бернанке);
  - numbers: decimal comma, a no-break space before `%`, dates as «25 июня 2006 года», times in
    24-hour form. Event titles are past-tense headlines («TCMB повысил…») or noun phrases, and Upcoming titles are noun phrases
    («Решение TCMB по процентной ставке»), so none reads as a forecast. In 2006-06 "one of its policy
    rates" is «одна из ставок, которыми центральный банк проводит денежно-кредитную политику», so
    that «ключевая ставка» keeps meaning the single policy rate.
- **Story 7.11 Arabic and Russian Learn Articles (12 files):** `src/content/learn/{id}/ar.md` and
  `ru.md` for all 6 Learn Articles (`what-moves-a-currency`, `why-cant-anyone-predict-the-dollar`,
  `what-is-inflation`, `how-tcmb-rates-affect-the-lira`, `lira-in-2018-and-2021`,
  `official-vs-street-rates`). Each starts with a header comment naming the en.md hash it was
  translated from (the Learn hash includes the description); the TR/EN texts are themselves
  unreviewed drafts, so a review compares against the fact-checked version once it exists. The
  Learn sources in each `meta.yaml` now carry `lang` (`en`; `tr` for the two Resmî Gazete titles).
  - **Separate legal review:** `official-vs-street-rates/ar.md` and `ru.md` declare their own
    `requiresLegal: true` and `legalReviewed: false`. A lawyer must review each translation itself;
    the meta.yaml `legalReviewed` (a lawyer's review of TR/EN) does not publish them. They give no
    street or parallel rate figure for any currency.
  - **Lint-tripped word:** in `lira-in-2018-and-2021/ar.md`, «حلقة» ("episode"; «حلقتين»,
    «الحلقتان») matches the Arabic hype stem «حلقت» ("soared") at a word start, a false hit on an
    ordinary word. The draft says «موجة» ("wave"; «موجتين», «الموجتان») instead, which is equally
    faithful. The reviewer should check whether the `HYPE_WORDS.ar` entry «حلقت» needs narrowing.
    No Russian word had to be rephrased; the drafts use present or past tense for direction words
    («куда движется курс») and infinitives after «может».
  - **New Learn glossary terms (one per concept across all 12 files), for the reviewer to check:**
    - inflation: AR «التضخم», RU «инфляция»; CPI: AR «مؤشر أسعار المستهلك», RU «индекс
      потребительских цен (ИПЦ)»; exchange rate: AR «سعر الصرف», RU «валютный курс»; official
      rate: AR «سعر الصرف الرسمي», RU «официальный курс»;
    - street rate: AR «سعر الشارع», RU «уличный курс»; parallel rate: AR «سعر الصرف الموازي», RU
      «параллельный курс»; parallel market: AR «السوق الموازية», RU «параллельный рынок»;
      black-market rate: AR «سعر السوق السوداء», RU «курс чёрного рынка»; parallel market premium:
      AR «علاوة السوق الموازية», RU «премия параллельного рынка»; indicative rate: AR «سعر الصرف
      الاسترشادي», RU «индикативный курс»;
    - real interest rate: AR «سعر الفائدة الحقيقي», RU «реальная процентная ставка»; nominal rate:
      AR «سعر الفائدة الاسمي», RU «номинальная ставка»; random walk: AR «المسار العشوائي», RU
      «случайное блуждание» (without drift: «من دون انجراف» / «без дрейфа»); the "no-change" guess:
      AR «تخمين عدم التغيّر», RU «допущение «без изменений»»;
    - one-week repo (auction) rate: AR «سعر (مزاد) إعادة الشراء (الريبو) لأجل أسبوع واحد», RU «ставка
      недельного (аукциона) репо»; Late Liquidity Window: AR «نافذة السيولة المتأخرة», RU «окно
      поздней ликвидности»; purchasing power parity: AR «تعادل القوة الشرائية (<bdi>PPP</bdi>)», RU
      «паритет покупательной способности (ППС)»; floating rate: AR «سعر صرف معوَّم», RU «плавающий
      валютный курс»; market-clearing rate: AR «سعر توازن السوق», RU «курс, уравновешивающий рынок»;
    - inflation inertia: AR «جمود التضخم», RU «инерция инфляции»; fiscal consolidation: AR «ضبط
      مالي», RU «бюджетная консолидация»; money supply: AR «عرض النقود», RU «денежная масса»;
      Official Gazette: AR «الجريدة الرسمية», RU «Официальная газета (Resmî Gazete)»; Event
      Summary: AR «ملخص الحدث», RU «обзор события»; percentage point: AR «نقطة مئوية», RU
      «процентный пункт»; exchange office: AR «مكتب الصرافة», RU «обменный пункт»;
    - IMF: AR «صندوق النقد الدولي», RU «Международный валютный фонд (МВФ)»; World Bank: AR «البنك
      الدولي», RU «Всемирный банк»; BIS: AR «بنك التسويات الدولية», RU «Банк международных расчётов
      (БМР)»;
    - page link texts as the interface strings: Sources & Method AR «المصادر والمنهجية», RU
      «Источники и методика»; USD/TRY Outlook AR «نظرة <bdi>USD/TRY</bdi>», RU «Обзор USD/TRY».
    - Lira Lens: masculine verb agreement in Arabic («يعرض <bdi>Lira Lens</bdi>», «لا يقدّم»), in all
      six files.
    The policy rate, TCMB and TÜİK follow the Story 7.9/7.10 glossaries («سعر الفائدة الرئيسي»,
    «ключевая ставка»; TCMB and TÜİK spelled out on first use). Arabic headings that hold a year or a
    Latin name wrap it in `<bdi>`.
- **Story 7.4 translation notice:** `src/content/fixed/translation-notice/ar.md` and `ru.md`.
- **Story 7.8 word lists (agent draft, Story 7.8, for Claude Language-Review pass and native-speaker
  check):** the `ar` and `ru` entries of `EDITORIAL_WORDS` (hype, prediction and expectation
  lists; moved from `editorial-lint.ts` in Story 8.9, which also added agent-draft AR/RU "good news",
  "bad news" and "expected to reach" entries) in `src/lib/content/word-lists.ts`; the Story 8.9 RU
  rewording in `src/content/fixed/sources-calculations/ru.md` (draft; it avoids the RU prediction
  entry «достигнет», which also matches a factual "until it reaches N": a false-positive candidate
  for the review to weigh); the `ar`, `ru` and `fa` entries of
  `STREET_TERMS` in `src/lib/content/street-rate-lint.ts`; and the RU and AR `streetAliases` of SYP
  and IRR in `src/lib/currencies.ts`. They are active in the lints already, because linting with a
  draft list is stricter than linting with none. The review checks that they catch the usual ways
  of saying "will rise", "expected to", "crash" or "black market" and do not flag neutral wording.
  The Persian (`fa`) street terms are reviewed in the same Claude pass (and, ideally, by a Persian
  reader) and logged with language `fa`.
- **Interface strings:** `src/i18n/ar.json` and `src/i18n/ru.json` (`src/i18n/ui-review.json` still
  records them as unreviewed; a locale is enabled only after a reviewer commit
  "Language-Reviewed: ar.json" / "Language-Reviewed: ru.json").
- **Currency names:** the `ar` and `ru` names in `src/i18n/currency-names.json`
  (`src/i18n/currency-names-review.json` records none as reviewed yet).

## Epic 7 close-out (Story 7.12)

Status on 2026-12-08, at the end of Epic 7. Nothing Arabic or Russian is published: the real build
keeps `locales.enabled` at `["tr", "en"]`, and every AR/RU file below is an agent draft with
`factChecked: false` and `languageReviewed: false`.

Publication report (`node scripts/check-translations.ts` on the real content):

| language | Event Summaries | Upcoming notes | Learn Articles |
|---|---|---|---|
| tr | 0 native, 0 fallback, 27 not built | 0 native, 0 fallback, 6 not built | 0 native, 0 fallback, 6 not built |
| en | 0 native, 0 fallback, 27 not built | 0 native, 0 fallback, 6 not built | 0 native, 0 fallback, 6 not built |
| ar (disabled) | 0 native, 0 fallback, 27 not built | 0 native, 0 fallback, 6 not built | 0 native, 0 fallback, 6 not built |
| ru (disabled) | 0 native, 0 fallback, 27 not built | 0 native, 0 fallback, 6 not built | 0 native, 0 fallback, 6 not built |

"Not built" because the TR/EN source texts were then unreviewed drafts. Since 2026-12-08 the TR and
EN Event Summaries and Upcoming notes are published (`docs/editorial-checklist.md`, "Publication
record"); every AR/RU file is still an unreviewed draft, and a review now compares it with the
published TR/EN text (which changed in the fact-check, so each draft must be re-checked).

Open follow-ups, per language (untranslated = no `{lang}.md`; unreviewed = a draft whose review
flags are still `false`):

| collection | ar untranslated | ar unreviewed | ru untranslated | ru unreviewed |
|---|---|---|---|---|
| Event Summaries (27) | 0 | 27 | 0 | 27 |
| Upcoming notes (6) | 0 | 6 | 0 | 6 |
| Learn Articles (6) | 0 | 6 | 0 | 6 |
| Fixed texts (12, incl. the translation notice) | 0 | 12 | 0 | 12 |
| Trust pages (4) | 0 | 4 | 0 | 4 |
| Interface strings (`ar.json`, `ru.json`) | 0 | 1 file | 0 | 1 file |
| Currency names (`currency-names.json`) | 0 | all | 0 | all |

Each follow-up is one entry of "Pending review" above: a separate Claude Language-Review pass (and
the fact-check of the TR/EN source first) moves it into "Reviews". The Disclaimer, the legal trust
pages and `official-vs-street-rates` also wait for the lawyer (Epic 8).

**Native spot-check status:** not done — carried to the Epic 8 pre-launch checklist
(`docs/pre-launch-checklist.md`, "Arabic and Russian native spot-check"). The "native spot-check"
column of the Reviews table stays empty until a native speaker checks a sample.

Accessibility and reflow (Story 7.12) were checked on the fixture build only
(`tests/e2e/a11y-ar-ru.spec.ts`, `tests/e2e/reflow-ar-ru.spec.ts`). What only a real screen reader
can confirm (voice switching on `lang` parts in live regions, bidi isolates read in order, sheet
announcements) is a manual step for Story 8.8.
