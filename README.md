# Lira Lens

What the Turkish lira is worth, and why it moves. Every number names its source and date.

This repository is the public site code: a static [Astro](https://astro.build) build served by
Cloudflare Workers static assets. There is no server code, no database, no accounts and no cookies.

> Every merge to `main` deploys automatically; see [Deploy and operations](#deploy-and-operations).

## Setup

Requirements: Node **26.13.1** (pinned in `.nvmrc` and `engines`) and npm.

```sh
nvm install   # reads .nvmrc
nvm use
npm ci
npx playwright install chromium   # once, for the e2e tests
```

## Commands

| Command            | What it does                                                        |
| ------------------ | ------------------------------------------------------------------- |
| `npm run dev`      | Local dev server at `http://localhost:4321`                         |
| `npm run lint`     | `scripts/lint.mjs`: exact versions, `.nvmrc` = engines, no `zod`, licensed sources only, analytics import boundary |
| `npm run check`    | `astro check` (strict TypeScript and Astro diagnostics)             |
| `npm test`         | Vitest unit tests (`tests/unit`, `src/**/*.test.ts`)                |
| `npm run build`    | `astro check`, static build into `dist/`, then `check-dist` and `check-budgets` |
| `npm run test:e2e` | Playwright + axe (WCAG 2.1 A/AA) against the built `dist/`          |
| `npm run deploy`   | `wrangler deploy`: emergency manual path only; deploys normally run in GitHub Actions |
| `npm run probe:evds` | One-off live EVDS3 probe; see `pipeline/README.md`                |
| `npm run pipeline` | Fetches EVDS (and the ECB backup) and writes `data/`; needs `EVDS_KEY`. Runs daily in GitHub Actions |
| `npm run check:freshness` | Reads `data/` only: exit 1 when any direct EVDS pair has missed 2+ EVDS publishing days |

The full local gate, the same order CI runs:

```sh
npm run lint && npm run check && npm test && npm run build && npm run test:e2e
```

## Project layout

```
pipeline/            data pipeline (later stories); the only code that writes data/
data/                committed rate data (later stories)
site.config.ts       site switches: ads, donations, analytics, enabled locales
src/pages/           index (language picker), [lang]/index, 404
src/lib/             shared logic (later stories)
src/i18n/            UI labels and formatters (later stories)
src/content/         fixed texts (later stories)
src/components/      Astro components (later stories)
src/styles/tokens.css  the only source of visual values (Story 1.8)
src/lib/consent/     consent adapter interface, registry, test-only fake adapter and the consent gate
                     (the only code that may load an ad or consent-tool script; Story 8.4)
src/components/ConsentGate.astro, ConsentBanner.astro
                     the gate's script and its hidden banner, rendered only with ads on
src/lib/headers.ts   generates the built _headers: security headers and the CSP ('self' + Umami;
                     ad and consent origins only with ads on)
wrangler.jsonc       Cloudflare static assets config (no Worker script)
```

Rules worth knowing before contributing:

- Dependencies are pinned to exact versions; `npm run lint` fails on `^` or `~`.
- Zod is imported only from `astro/zod`, never from `zod`.
- No UI framework and no third-party requests. The CSP allows `'self'` only (plus Umami, and the
  ad and consent origins only with ads on).
- Ad and consent scripts load only through `src/lib/consent/`: `npm run lint` fails on
  `llAdNetwork` or `scriptUrl` anywhere else in `src/` or `scripts/` (rule 11 in `scripts/lint.mjs`).

## Deploy and operations

### Automatic deploy on merge

`.github/workflows/deploy.yml` is the only deploy path. Every push to `main` (a merged PR) runs the
same gate as CI (`npm ci`, `lint`, `check`, `test`, `build` with `check-dist` and `check-budgets`,
then the Playwright e2e tests) and, only if every step passes, publishes the same `dist/` to GitHub
Pages and, until the move is confirmed, to the old Cloudflare address (`wrangler deploy`).
If any step fails, nothing is deployed and the live site keeps its last good version.

Production: GitHub Pages at `siteUrl` (`site.config.ts`), published by the `pages` job with GitHub's
official actions. Settings → Pages: Source = **GitHub Actions**, custom domain = the `siteUrl` host,
Enforce HTTPS on. No `CNAME` file is needed. Cloudflare only holds the DNS records ("DNS only").

Old address, still updated during the move: `https://lira-lens.<subdomain>.workers.dev`.

What GitHub Pages cannot do, compared with Cloudflare:

- It sends no custom headers. The CSP and the referrer policy are `<meta>` tags on every page
  (`src/lib/headers.ts`, checked by `check-dist`). Lost: `frame-ancestors` (another site can show ours
  in a frame), `X-Content-Type-Options: nosniff`, and our cache rules (Pages caches files for about
  10 minutes).
- It serves only the root `404.html` (in every enabled language), not `/{lang}/404.html`.
- It has no PR previews.

Deploys run one at a time (concurrency group `deploy`) and a running deploy is never cancelled.
Pushes to `main`, rollback dispatches and calls from other workflows all share **one** pending slot:
while a deploy runs, a newer pending run replaces an older pending one. So a merge during a rollback
can replace the rollback (or the other way round). After a rollback, or a merge while a rollback is
running, open Actions → **Deploy** and check which run deployed last.

Before deploying, the workflow checks that the commit is on `main`
("only reviewed commits on main can be deployed"). This guard prevents mistakes, not a malicious
collaborator: a dispatch from another branch runs that branch's copy of `deploy.yml`, and workflows
on same-repo PRs can read the repo secrets. Anyone with write access can use the Cloudflare secrets,
so keep write access to the builder only, and protect `main` with a **repository ruleset**
(Settings → Rules → Rulesets → New branch ruleset, target `main`): require a pull request and the `ci`
check, and add **GitHub Actions** to the bypass list. The bypass is required: the daily data refresh
pushes its `data/` commits straight to `main` as `github-actions[bot]`, and a rule without it rejects
that push (the refresh run then fails). Do not use a PAT or deploy key instead. Note that the
bypass applies to **every** workflow whose `GITHUB_TOKEN` has `contents: write`, not only the
refresh: keep `contents: write` limited to the data refresh's `refresh` job (all other workflows and
jobs read contents only).

### Secrets

Set in GitHub → the repo → Settings → Secrets and variables → Actions → New repository secret:

| Secret                  | Value |
| ----------------------- | ----- |
| `CLOUDFLARE_API_TOKEN`  | Cloudflare dashboard → My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template. Permission **Workers Scripts: Edit**; under Account Resources choose **this account only**; no zone access is needed. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard → Workers & Pages → the Account ID in the right sidebar, or `npx wrangler whoami`. |
| `EVDS_KEY`              | Your TCMB EVDS API key (from your EVDS account profile). Used only by the `npm run pipeline` step of the daily data refresh. |

These are the only secrets, and none reaches fork PRs. The Cloudflare secrets are passed only to
the wrangler steps, `EVDS_KEY` only to the pipeline step. A workflow that calls Deploy
(`workflow_call`) must pass both Cloudflare secrets; the data refresh passes exactly those two
(not `secrets: inherit`), so `EVDS_KEY` never reaches the deploy run.

### Daily data refresh

`.github/workflows/data-refresh.yml` brings new TCMB rates to the site without anyone running the
pipeline by hand. It runs Monday to Friday at **16:07, 17:07 and 18:37 Istanbul time** (the last
one is a late retry; Türkiye is UTC+3 all year). Runs never overlap and a running one is never
cancelled. Each run has three jobs:

1. **refresh**: checks out `main` (always `main`, even when started from another branch), runs
   `npm run pipeline` with `EVDS_KEY`, and commits `data/` only if it changed, as
   `github-actions[bot]` with the message `data: rates refresh <date>`. It then pulls `main` with
   rebase and pushes; a rejected push is rebased and retried once. No change means no commit and no
   deploy. If the pipeline fails (a validation error, an unverified series, a missing key), nothing
   is committed or deployed and the log shows the `PAIR DATE: reason` lines.
2. **deploy**: only when data was pushed, calls `deploy.yml` with the pushed SHA (full gate, then
   `wrangler deploy`). This call is needed: a push made with the built-in `GITHUB_TOKEN` does not
   trigger `deploy.yml`'s own push event.
3. **freshness**: `npm run check:freshness` on `main`. It runs even when nothing changed or the
   refresh failed (only a cancelled run skips it) and fails when any Launch Currency with its own
   EVDS series has missed **2 or more EVDS publishing days** (weekends and Turkish holidays do not
   count; today counts only after 16:30). ECB backup rates do not count as fresh here, so you learn
   TCMB is late even while the site shows ECB rates.

**Failure emails.** For scheduled runs, GitHub emails the user who last changed the cron schedule in
`data-refresh.yml` or who last re-enabled the workflow. Make sure that is you: make (or merge) the
last change to the schedule yourself, and re-enable the workflow yourself if it was ever disabled. Open Actions → **Data refresh** → the run and look at which job failed:

- `refresh` failed: the pipeline refused or rejected data (read its `PAIR DATE: reason` lines), or
  the push to `main` was refused twice (check the ruleset bypass above), or the rebase hit a
  conflict because a `data/` change was merged to `main` meanwhile (just re-run the workflow). The
  site keeps its last good data.
- `deploy` failed: the data commit is on `main` but not live; see the Deploy run, fix, and re-run.
- `freshness` failed: the log names each stale pair, its latest EVDS date and the missed-day count.
  Usually EVDS has not published yet or is down; one late day never fails, two do. If it keeps
  failing for days, check EVDS and the `EVDS_KEY` secret. The same stale state fails each of the
  three daily runs, so expect up to 3 emails a day until EVDS catches up.
- **The live site is behind.** With the repository variable `LIVE_CHECK` set to `on` (Settings →
  Secrets and variables → Actions → Variables), the run also fails when the live site does not serve the
  committed rates (`npm run check:live`), e.g. because the deploy failed.
- **The schedule itself stopped.** Visitors see the "rates are old" banner, which their browser works out.

Until the live EVDS probe marks every series verified, the pipeline refuses to run, so every
scheduled run fails at `refresh` (and `freshness`, since `data/meta.json` does not exist yet).

**Run it by hand:** Actions → **Data refresh** → **Run workflow** (any branch; it always refreshes
`main`). GitHub disables scheduled workflows in a public repository after 60 days without repository
activity. If that happened (a banner on the workflow page says so), re-enable it from the same page:
click **Enable workflow** if shown, then run it once with **Run workflow** (`workflow_dispatch`);
the schedule then runs again from the next working day.

Locally, `npm run pipeline` (with `EVDS_KEY` in `.env`) and `npm run check:freshness` do the same
work; commit `data/` through a PR as usual.

### PR previews

Every pull request from a branch of this repo gets a preview after its checks pass:
`https://pr-<n>-lira-lens.<subdomain>.workers.dev` (for PR #12, `pr-12-lira-lens…`). The preview
job uploads the already-tested `dist/` with `wrangler versions upload --preview-alias pr-<n>` (it
does not touch production) and posts the address as one PR comment, updated on later pushes.

The preview is built from the PR merged with `main` (the commit GitHub tests), and the comment names
both the PR head SHA and that merge SHA.

- Previews fail until production has been deployed once (the `lira-lens` Worker must exist).
- PRs from forks and Dependabot PRs run the checks only: no preview, no secrets.
- `pr-<n>` aliases are not removed when the PR closes; they stay reachable. Delete old ones from
  the Cloudflare dashboard (Workers & Pages → lira-lens) if needed.

### Rollback

1. GitHub → Actions → **Deploy** → **Run workflow**, set `ref` to the last good commit on `main`
   as a **full 40-character SHA** (`git log --format=%H`), or a branch or tag name, and run it.
   That commit is rebuilt, goes through the full gate and is deployed. This can take up to the
   job's 30-minute timeout.
2. Then fix `main`: `git revert <bad-sha>` and merge it. The next push to `main` deploys `main`
   again, so without the revert the bad version comes back on the next merge.
3. Check Actions → **Deploy** to confirm which run deployed last (see the queueing note above).

**Emergency only: fast rollback that bypasses the gate.** If the site is broken and the gate itself
cannot pass (or 30 minutes is too long), switch back to an earlier uploaded version directly:

```sh
npx wrangler deployments list   # find the last good version
npx wrangler rollback           # or: npx wrangler rollback <version-id>
```

or Cloudflare dashboard → Workers & Pages → lira-lens → Deployments → roll back. This skips every
check; follow it with the gated rollback and the revert above so `main` and production match.

### Local development and data

`npm run dev` and `npm run build` read the committed `data/` directory; they never call EVDS or ECB
and need no secrets.

### Backups

GitHub holds the history, but keep an off-machine copy too. Every so often (and before risky repo
operations):

```sh
git bundle create lira-lens-YYYY-MM-DD.bundle --all
```

Store the file off this machine (another disk or cloud drive). Restore with
`git clone lira-lens-YYYY-MM-DD.bundle lira-lens`.

### Emergency manual deploy

Only if GitHub Actions is unavailable:

```sh
npm run lint && npm run check && npm test && npm run build && npm run test:e2e
npx wrangler login     # opens a browser; once per machine
npm run deploy         # = wrangler deploy
```

Check the result:

```sh
curl -s -o /dev/null -w "%{http_code}\n" https://lira-lens.<subdomain>.workers.dev/tr/   # 200
curl -s -o /dev/null -w "%{http_code}\n" https://lira-lens.<subdomain>.workers.dev/en/   # 200
curl -s -o /dev/null -w "%{http_code}\n" https://lira-lens.<subdomain>.workers.dev/nope  # 404
```

`siteUrl` in `site.config.ts` is the one public origin (canonicals, hreflang, sitemap, robots.txt).
Do not point it at the `workers.dev` address: those
hosts send `X-Robots-Tag: noindex` (the `_headers` file generated by `src/lib/headers.ts`). The domain steps are in
`docs/launch/checklist.md`.

## Size baseline

Budget per page (AD-17): initial JS ≤ 50 KB gzip, total transfer ≤ 300 KB gzip.

| Page   | HTML raw | HTML gzip | JS  | CSS | Total transfer (deployed)    |
| ------ | -------- | --------- | --- | --- | ---------------------------- |
| `/tr/` | 306 B    | 251 B     | 0 B | 0 B | _record after first deploy_  |
| `/en/` | 303 B    | 234 B     | 0 B | 0 B | —                            |

Measured locally on 2026-11-30 with `gzip -9` on `dist/`. To record the deployed number, open
`/tr/` with DevTools → Network (cache disabled) and copy the "transferred" total.
