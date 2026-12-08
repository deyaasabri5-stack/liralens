# Go-live runbook (Story 8.11)

Every live step left in the build, in the order to do them, with the command or address and how to
check it worked. Record each result in [`checklist.md`](checklist.md); this file only tells you what
to do. Nothing here has been done yet: agents never sign up, push, deploy or run live queries.

How to use it:

- Work top to bottom. A step marked **(needs X)** must wait for step X.
- `npm run check:launch` prints what is still open, grouped by area. Run it after each phase.
- Phases C and D take the longest (EVDS data, fact-checks, the lawyer). Start them early.
- The daily data refresh must run for **5 working days** before go-live (step F6), so finish phase C
  at least a week before the planned launch date.
- Run every `npm` command in `lira-lens/` after `source ~/.nvm/nvm.sh && nvm use` (Node from
  `.nvmrc`). Once the data refresh runs on GitHub, the bot pushes to `main` every working day:
  `git pull` before you start work.
- Personal details (account holders, names, ages, e-mails, the lawyer) go in your private notes,
  never in the repository.

The background for each step is the matching `LIVE STEP` in
`_bmad-output/implementation-artifacts/deferred-work.md` (story number in brackets).

## The biggest blockers, first

1. **No real data yet.** There is no EVDS key, so there are no Rates, charts, Outlook files or
   verified series (phase C). Almost every page shows a "no data" state until then.
2. **Nothing is published.** All 27 Event Summaries, the Upcoming notes, About, Privacy, Terms,
   Sources & Method and the Learn Articles are agent drafts with review flags `false` (phase D).
   `check:launch` needs at least 20 published Events, including 2018, late 2021 and from June 2023.
3. **The lawyer.** Privacy, Terms, KVKK Art. 9 transfers and the SPK disclaimer wording need a
   lawyer's view ([`legal-signoff.md`](legal-signoff.md)).
4. **Accounts with age rules.** Umami Cloud requires 18+, so an adult (likely a parent or guardian)
   must hold that account (NFR-L2). Without it, analytics cannot go on and NFR-L2 stays blocked.
5. **Name and domain.** The trademark searches (NFR-L1) must be clear before you buy the domain.

## Phase A — Name and accounts

| Step | Do | Command or address | Check | Record |
| --- | --- | --- | --- | --- |
| A1 (8.1) | Trademark searches and re-checks | the addresses listed in `checklist.md` → NFR-L1 | every search "clear"; any conflict → stop, NFR-L1 `blocked`, rename decision | NFR-L1 |
| A2 (8.1) | Read each service's terms for a minimum age: TCMB EVDS, GitHub (13+), Cloudflare, Umami Cloud (18+), the domain registrar | the terms URLs in `checklist.md` → NFR-L2 | each account will be held by someone who meets its age rule | NFR-L2 (yes/no, date, terms URL only) |
| A3 (1.2) | Create the EVDS account and API key | `https://evds3.tcmb.gov.tr` → profile → API key | you can see the key | nothing (the key is a secret) |
| A4 | Create the GitHub account (if needed) | `https://github.com/signup` | you can log in | nothing |
| A5 | Create the Cloudflare account (free plan) | `https://dash.cloudflare.com/sign-up` | Workers & Pages opens | nothing |

## Phase B — GitHub repository and the first deploy (to `workers.dev`)

| Step | Do | Command or address | Check | Record |
| --- | --- | --- | --- | --- |
| B1 (1.18, 1.19) | Lint the workflows before the first push | `npx --yes actionlint@2.0.6 .github/workflows/*.yml` | no findings; if the schedule `timezone` key is rejected, switch to the UTC crons `7 13`, `7 14`, `37 15` noted in `data-refresh.yml` and drop `timezone` | nothing |
| B2 (1.18) | Create the **public** repo `lira-lens` (no README, no licence), add it as `origin`, push `main` | `git remote add origin https://github.com/<you>/lira-lens.git` then `git push -u origin main` | the push works; the Deploy run that starts will fail until B4 (expected) | nothing |
| B3 (1.18) | Cloudflare API token and account ID | dashboard → My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template, Account Resources = this account only; account ID from Workers & Pages overview or `npx wrangler whoami` | token copied once | nothing (secrets) |
| B4 (1.18) | Add the repository secrets | GitHub → Settings → Secrets and variables → Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (`EVDS_KEY` in C8) | both listed | nothing |
| B5 (1.18, 1.12) | Deploy | Actions → Deploy → Run workflow (empty `ref`) | run green; `curl -sI https://lira-lens.<account>.workers.dev/tr/` → `200`; `/nope` → `404`; `curl -sI …workers.dev/en/ \| grep -i x-robots-tag` → `noindex` | nothing yet (the domain checks come in E) |
| B6 (2.5, 2.16, 8.8) | Create the issue labels | `gh label create marker-owed`, `gh label create overdue`, `gh label create a11y` | `gh label list` shows them | nothing |
| B7 (1.18) | Test a PR preview | open a same-repo test PR | one bot comment with `https://pr-<n>-lira-lens.<account>.workers.dev`; it serves the PR; a second push edits the same comment; the preview sends `x-robots-tag: noindex` | nothing |
| B8 (1.18, 1.19) | Protect `main` | Settings → Rules → New ruleset for `main`: require a PR and the `ci` status check, block force pushes; add **GitHub Actions** to the bypass list (the data bot pushes to `main`). Settings → Actions → General: keep "Require approval for fork pull request workflows" | a direct push from your machine is refused | nothing |

## Phase C — Real data (EVDS)

| Step | Do | Command or address | Check | Record |
| --- | --- | --- | --- | --- |
| C1 (1.2) | Live EVDS probe | put `EVDS_KEY=…` in `lira-lens/.env` (gitignored), then `npm run probe:evds` | exit code 0; fill the Results table in `pipeline/README.md`; in `src/lib/currencies.ts` fix any code or unit and set `verified: true` per series; confirm `EVDS_BASE_URL` in `pipeline/config.ts`; note whether TCMB publishes a bulletin on half-day eves and fix `data/calendar/tcmb.json` (done 2026-12-08: no bulletin on eves, so they are listed; Rate Dates are bulletin dates, `pipeline/README.md` "How EVDS dates a Rate") | `pipeline/README.md` Results |
| C2 (1.5) | One live ECB call | the ECB data API query in `pipeline/README.md` (EXR D.TRY/USD/GBP.EUR.SP00.A) | the parser reads the real answer; replace the synthetic ECB fixtures with a short recorded one; `npm test` | nothing |
| C3 (1.4) | First backfill since 2005 | `npm run pipeline` | every pair starts on or after 2005-01-03; `data/latest.json` shows the latest TCMB bulletin date (after 16:00 Istanbul on a working day: today); any real move rejected by the 20% check is researched and added with sources to `pipeline/reviewed-moves.json` (e.g. KZT 2015-08-20, USD/TRY 2021-12-20/21, RUB 2022-03); replace the synthetic EVDS fixtures with short recorded answers (key removed); commit `data/` exactly as written | nothing |
| C4 (1.13, 1.14, 1.17, 2.1, 2.4, 2.12, 2.15) | Check the real build | `npm run build`, then `npm run preview` and open `/en/`, `/tr/`, `/en/currency/usd/`, `/en/currency/jod/` | the Rate header, Change badge, Converter (USD→TRY, a cross like EUR→USD, a peg like JOD) and History Chart (1M, 1Y, 5Y, All; "Data starts 2005") match EVDS for that Rate Date; budgets still pass in the build output; `node scripts/check-events.ts` and `npm run markers:check` pass (fix rejected Event rateDates, e.g. add the sourced `time` to `2021-12-fx-protected-deposits`); then delete or adapt the "real build (no rates yet)" block in `tests/e2e/converter.spec.ts` | nothing |
| C5 (5.7) | Survey series (NFR-L5) | live EVDS query for the TCMB Survey of Market Participants expected year-end USD/TRY (series list on `evds3.tcmb.gov.tr`) | confirm code, unit (TRY per 1 USD), dates, current or next year-end, **median or mean**; then set `code`, `verified: true` in `pipeline/config.ts` `SURVEY_USD_TRY` (and `SURVEY_USD_TRY_STATISTIC` if mean). If you cannot confirm it, leave it off: the panel stays hidden, which is allowed. Agent-done 2026-12-08: `TP.BEK.S05.B.M` (median, current year-end, monthly) is on and the panel names the survey month | `checklist.md` → NFR-L5 (code and date, or "panel hidden") |
| C6 (6.4) | CPI and policy-rate series | live EVDS query for TÜİK annual CPI change and the TCMB one-week repo rate | fill `CPI_YOY` / `POLICY_RATE` in `pipeline/config.ts` (code, unit, frequency, earliest date, formula if needed), `verified: true`, run `npm run pipeline`; `data/series/cpi-yoy.json` and `policy-rate.json` exist; if the policy rate is daily, re-check the Learn chart wording (deferred-work, Story 6.5) | nothing |
| C7 (5.3) | Outlook backtest on real data (NFR-L6) | the same pipeline run writes `data/derived/outlook-{usd,eur,gbp,basket}.json` | open the four files: hit rates per period (2018, 2021, post-2023) and horizon; each status is `pass`, `caution` or `held`; the settings approved on 2026-12-07 still look right; the run takes about 2 s per pair | `checklist.md` → NFR-L6 |
| C8 (1.19) | Switch on the daily refresh | add the `EVDS_KEY` repository secret; Actions → Data refresh → Run workflow | the run commits `data: rates refresh <date>` as github-actions[bot] (or reports no change), `deploy` runs with that SHA, `freshness` passes; then watch the first **scheduled** run (16:07 Istanbul on a weekday) to confirm the time zone, that `data/latest.json` then shows **that day's** date (the bulletin TCMB announced at 15:30; EVDS posted it at about 16:00 on 2026-12-08, so a 16:07 run that still shows the previous day is caught by the 17:07 retry), and that a failed run sends the e-mail | nothing |
| C9 (1.2, NFR-C6) | Re-verify the pegs | the central bank pages of Jordan (JOD), Bahrain (BHD) and Oman (OMR) | each value in `src/lib/currencies.ts` matches; set each `verifiedOn` to the check date (OMR is `null` today); a changed value goes through a PR | `checklist.md` → Sources and research freshness |

## Phase D — Content, language review and the lawyer (in parallel with C)

| Step | Do | Where | Check | Record |
| --- | --- | --- | --- | --- |
| D1 | Fact-check and language-review the Event Summaries; publish at least 20, with one in 2018, one between Sep 2021 and Mar 2022 and one from Jun 2023 | `src/content/events/*/` (notes per Event in `overnight-log.md` "Needs the user's attention", research notes in `_bmad-output/implementation-artifacts/story-2-1{2,3,4,5}-event-research-notes/`) | `check:launch` no longer lists Event coverage; `docs/editorial-checklist.md` "Unexplained on purpose" filled; one `causeUnclear` Event chosen after `markers:check` | `checklist.md` → Content audit (count) |
| D2 | Review the Upcoming notes for every future calendar date, and add new calendar dates as TCMB and TÜİK publish them (TÜİK 2027, TCMB second half of 2027) | `src/content/upcoming/*/`, `data/calendar/events.json` | `check:launch` lists no upcoming note | nothing |
| D3 | Review the trust pages and fixed texts: About, Sources & Method (and its sections), Outlook explanation, Learn Articles | `docs/pre-launch-checklist.md` → Human checks, and `overnight-log.md` | each publishes in TR and EN | nothing |
| D4 | Review the agent-written Turkish UI labels | the label lists per story in `overnight-log.md` "Needs the user's attention" | read in context on the preview | nothing |
| D5 | Legal sign-off | [`legal-signoff.md`](legal-signoff.md) §0–§9 (İletişim, Privacy facts and wording, KVKK Art. 9, Terms, SPK disclaimer, AR/RU, street-rate Article, ECB/EVDS terms) | `check:launch` lists no contact placeholder, no `[PLACEHOLDER]`, no `legalReviewed` problem; the test e-mail was received and answered | `checklist.md` → NFR-L3, NFR-L4, NFR-L7, NFR-L8 |
| D6 | Arabic and Russian (optional at launch) | see "Turning on Arabic or Russian" below | — | `checklist.md` (or "not applicable until enabled") |

## Phase E — Domain, search consoles and analytics

| Step | Do | Command or address | Check | Record |
| --- | --- | --- | --- | --- |
| E1 (8.1) **(needs A1)** | Register the domain; add it to Cloudflare DNS | the registrar; Cloudflare → Add a site → set the two nameservers | zone status **Active** | `checklist.md` → Production domain, NFR-5 (yearly fee) |
| E2 (8.1) | Attach the apex as a Worker custom domain | Workers & Pages → `lira-lens` → Settings → Domains & Routes → Add → Custom domain | `curl -sI https://<domain>/tr/` → `200`. **Note:** from now on every deploy of `main` is live on the domain (indexable, though no sitemap is submitted). Attach it close to go-live if you do not want early visitors | Production domain |
| E3 (8.1) | `www` → apex 301 | proxied `www` DNS record + Redirect Rule (steps in `checklist.md` → Production domain) | `curl -sI https://www.<domain>/en/?x=1` → `301`, `location: https://<domain>/en/?x=1` | Production domain |
| E4 (8.1) | Set `siteUrl` | `site.config.ts` `siteUrl: "https://<domain>"`; `npm run lint && npm run build` | `check:launch` no longer lists `siteUrl`; after the deploy, `curl -s https://<domain>/robots.txt` shows the sitemap line | Production domain |
| E5 (8.5) | Verify the domain in the search consoles by DNS TXT only | Google Search Console (Domain property) `https://search.google.com/search-console`; Bing Webmaster Tools `https://www.bing.com/webmasters` | both verified; no meta tag or file added to the site; **do not submit the sitemap yet** | SEO audit (verification dates) |
| E6 (8.2) **(needs A2 adult holder)** | Create the Umami Cloud website for the domain | `https://cloud.umami.is` → Websites → Add | EU region if offered; every data-minimising option on (no IP storage, shortest retention, no extra tracking) | NFR-L8 — Analytics |
| E7 (8.2) | Cloudflare: no extra logging | Cloudflare dashboard → Analytics & Logs, Logpush, Web Analytics | nothing extra is on | NFR-L8 — Analytics |
| E8 (8.2) | Switch analytics on | `site.config.ts`: `umami.websiteId` = the real id, `analytics: "umami"`; update the three tests listed in `checklist.md` → NFR-L8 — Analytics | `npm run lint && npm run build && npm test && npm run test:e2e`; `check:launch` no longer lists analytics | NFR-L8 — Analytics |
| E9 (8.2, 3.2) | Fill the Privacy facts | `src/content/pages/privacy/{tr,en}.md` P-1 to P-5 ([`legal-signoff.md`](legal-signoff.md) §2) | `check:launch` lists no `[PLACEHOLDER]` for TR/EN | NFR-L3 |

## Phase F — Audits, freshness and the pipeline week

| Step | Do | Command or address | Check | Record |
| --- | --- | --- | --- | --- |
| F1 (8.9) | External links | `npm run links:check` (reaches the real internet; never in CI) | fix or replace every broken link (re-check the fact and the `accessed` date); open each "blocked" (401/403/429) link in a browser | Content audit |
| F2 (8.9) | UX-DR56 key strings, compared for meaning | map in `tests/unit/key-strings.test.ts` | each enabled language means the same as English (a native speaker for AR/RU) | Content audit |
| F3 (8.8) | Manual keyboard and screen-reader audit | [`a11y-audit.md`](a11y-audit.md); file problems with the `a11y` issue template | every `blocker` issue fixed and re-tested | NFR-4 — Manual audit |
| F4 (NFR-C5) | Research freshness re-checks, **by their due dates** | (1) **by 2026-12-30:** the note on the third-party rate aggregator in research report 2 (`_bmad-output/planning-artifacts/research/technical-foreign-community-currencies-for-try-sit-2026-11-30/research.md`, source [6]); (2) **by 2027-01-09:** the EVDS terms of use PDF (`termsUrl` of TCMB EVDS in `src/lib/sources.ts`, docId=18); (3) **now, already stale:** the KVKK cookie guide `https://www.kvkk.gov.tr/Icerik/7353/Cerez-Uygulamalari-Hakkinda-Rehber` | any change that affects attribution, permitted use or storage is fixed before launch; update `termsCheckedOn` in `src/lib/sources.ts` | Sources and research freshness |
| F5 (NFR-C1) | No unlicensed rate source anywhere | `npm run lint` (rule 4 in `scripts/lint.mjs` fails on any reference to the unlicensed sources listed in NFR-C1) | lint passes; also read `pipeline/config.ts`: only the EVDS and ECB base URLs | Sources and research freshness |
| F6 (NFR-2, AD-12) **(needs C8 + 5 working days)** | The 5-working-day pipeline check | `git pull`, then `npm run check:pipeline-week` (add `--days 10` for more) | exit 0: each of the last 5 TCMB publishing days has a TCMB EVDS Rate and a bot commit by 17:30 Istanbul; then for each day open Actions → Data refresh and check its `deploy` job finished by 17:30, and that `https://<domain>/data/latest.json` (or the workers.dev address before E2) shows that day | Pipeline and rollback |
| F7 (AD-12) | Rollback rehearsal | Actions → Deploy → Run workflow → `ref` = the previous good SHA on `main` (full 40 characters, `git log --format=%H`) | the old version is live (for example its `data/latest.json` Rate Date, or `npx wrangler deployments list` shows it); then run Deploy again with an empty `ref` so `main` is live again | Pipeline and rollback |
| F8 (NFR-5) | Free plans | GitHub, Cloudflare (Workers Free), Umami Cloud (Hobby), EVDS | every service on its free plan; the only cost is the domain fee | NFR-5 |
| F9 (8.6) | Live performance and caching | `npx --yes lighthouse https://<domain>/tr/ --form-factor=mobile --only-categories=performance` and `/en/currency/usd/`; `curl -sI` a `/_astro/` file, a `/data/` file and `/en/` | LCP ≤ 3 s, CLS < 0.1; cache headers as listed in `checklist.md` → Performance audit | Performance audit |

## Phase G — Final review (the day before)

1. **Marker alerts on.** Set `MARKER_ALERTS_FROM` in `pipeline/config.ts` to the planned launch date
   (`YYYY-MM-DD`). Large Moves after it open `marker-owed` issues (label from B6).
2. **Flags.** `site.config.ts` shows `ads: false`, `donations: false` and the final
   `locales.enabled`; every language in it has its UI file Language-Reviewed (the build fails
   otherwise) and its content reviewed.
3. **The NFR-L items.** In `checklist.md`, NFR-L1 to NFR-L8 are each `done` (or `not applicable`
   with a reason), with a date and evidence; no item says `blocked`. The SEO, performance,
   automated accessibility, manual accessibility and content audits are marked passed.
4. **The gate.** `npm run lint && npm run check && npm test && npm run build && npm run test:e2e`
   pass locally, and `npm run check:launch` exits 0. Items tagged "(at or after go-live)" and the
   check:launch item itself do not count against it; everything else must be ticked.
5. **Rehearse the smoke run locally** (optional, a few minutes): build the fixture site and run the
   smoke suite against it with `wrangler dev` (as Story 8.11 did):

   ```sh
   npm run build && npm run test:e2e   # the e2e run builds the fixture site into dist-fixtures/
   sed "s#\"./dist\"#\"$PWD/dist-fixtures\"#; s#node_modules/wrangler#$PWD/node_modules/wrangler#" wrangler.jsonc > /tmp/wrangler-fixture.jsonc
   npx wrangler dev -c /tmp/wrangler-fixture.jsonc --port 4411 --ip 127.0.0.1 &
   SMOKE_BASE_URL=http://127.0.0.1:4411 SMOKE_EXPECT_UMAMI=0 npm run smoke:prod
   ```

   `SMOKE_EXPECT_UMAMI=0` skips the pageview check and blocks the Umami host, so a rehearsal never
   counts a visit.

## Phase H — Go-live day

1. **Deploy.** Merge the final PR to `main` (or Actions → Deploy → Run workflow on `main`). Wait for
   the Deploy run to be green and note the SHA.
2. **Smoke run.** `SMOKE_BASE_URL=https://<domain> npm run smoke:prod`. It checks, for every
   enabled locale: one page of every indexed template (from the live sitemap), the root and a
   not-found address (status, `lang`, Disclaimer last, zero cookies); the Converter shows USD/TRY
   with its Rate Date and Data Source; the USD History Chart draws; an Event Summary opens; and the
   Umami pageview request is accepted.
3. **Live checks** (each in `checklist.md`, tagged "(at or after go-live)"):
   - `curl -sI https://<domain>/tr/nope/`, `/en/nope/`, `/nope` → `404`;
   - `curl -sI https://<domain>/en/ | grep -i x-robots-tag` → nothing;
     `https://lira-lens.<account>.workers.dev/en/` and a `pr-<n>` preview → `noindex`;
   - `https://<domain>/en/` has its canonical, hreflang and og:url on `https://<domain>`;
   - in the browser's developer tools: the Umami beacon loads from `https://cloud.umami.is/script.js`,
     its event requests go to the origin the CSP allows (no CSP error); switch the language and
     check `language_switch` arrives in the Umami dashboard.
4. **If anything fails, roll back** by the rehearsed path (F7: Deploy with the previous good SHA,
   then `git revert` the bad commit on `main`). Postpone the launch until the smoke run passes.
   Emergency only: `npx wrangler rollback` (bypasses the gate; README → Rollback).
5. **Submit the sitemap** `https://<domain>/sitemap-index.xml` in Google Search Console and Bing
   Webmaster Tools.
6. **Record the public launch date** in `checklist.md` → Go-live review.
7. **Next working day:** after 17:30 Istanbul, check the Home Rate header, the Converter caption and
   `https://<domain>/data/latest.json` show the new Rate Date with "TCMB EVDS".

## Phase I — After launch

- **First crawl:** Search Console → Pages shows no errors for the main templates (SEO audit).
- **Field data** once traffic exists: CrUX or Cloudflare Web Analytics, LCP/INP/CLS at p75.
- **Monthly:** `npm run links:check`.
- **Marker routine:** each `marker-owed` issue gets its Event within 7 days (`docs/marker-routine.md`).
- **Every December:** add next year's holidays to `data/calendar/tcmb.json` and `target.json`
  (the freshness check fails from 1 January without them), and next year's TCMB and TÜİK dates to
  `data/calendar/events.json`.
- **Before monetization or by 2027-05-30:** refresh research report 1 (NFR-C5); monetization has
  its own gate in `checklist.md`.

## Turning on Arabic or Russian

Only after the TR/EN launch items are done. For each language (`ar`, `ru`):

1. **Language-Review pass** of `src/i18n/{ar,ru}.json` (and the AR/RU `label` entries in
   `src/lib/sources.ts`): write the file's SHA-256 (LF line endings) into `src/i18n/ui-review.json`
   and commit it as "Language-Reviewed: ar.json" / "Language-Reviewed: ru.json".
2. Copy each approved currency name into `src/i18n/currency-names-review.json`.
3. Review the agent-drafted AR/RU word lists and street terms, fixed texts, trust pages, Events,
   Upcoming notes and Learn Articles (`docs/language-review.md`), setting flags only after review.
4. A native Arabic and a native Russian speaker spot-check a sample; record it in the "native
   spot-check" column of `docs/language-review.md`.
5. Legal: the AR/RU Disclaimer, Privacy, Terms and street-rate Article each need their own lawyer
   confirmation ([`legal-signoff.md`](legal-signoff.md) §6), and the not-an-official-translation line
   (`src/content/fixed/translation-notice/`) must be reviewed in TR, EN and that language, or every
   page of that language fails the build.
6. Arabic only: generate and review the Linux baselines for `tests/e2e/bidi-screenshots.spec.ts`
   (Playwright Docker image matching CI), and look at the 8 darwin baselines.
7. Add the code to `site.config.ts` `locales.enabled`, then run the full gate. The build fails until
   steps 1, 2 and 5 are done.
8. Walk the AR/RU parts of [`a11y-audit.md`](a11y-audit.md) (section 7 and the deferred items).
