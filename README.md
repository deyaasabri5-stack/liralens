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
public/_headers      security headers, including the CSP ('self' only)
wrangler.jsonc       Cloudflare static assets config (no Worker script)
```

Rules worth knowing before contributing:

- Dependencies are pinned to exact versions; `npm run lint` fails on `^` or `~`.
- Zod is imported only from `astro/zod`, never from `zod`.
- No UI framework and no third-party requests. The CSP allows `'self'` only.

## Deploy and operations

### Automatic deploy on merge

`.github/workflows/deploy.yml` is the only deploy path. Every push to `main` (a merged PR) runs the
same gate as CI (`npm ci`, `lint`, `check`, `test`, `build` with `check-dist` and `check-budgets`,
then the Playwright e2e tests) and, only if every step passes, `wrangler deploy --message <sha>`.
If any step fails, nothing is deployed and the live site keeps its last good version.

Production: `https://lira-lens.<subdomain>.workers.dev` (your Cloudflare `workers.dev` subdomain).

Deploys run one at a time (concurrency group `deploy`) and a running deploy is never cancelled.
Pushes to `main`, rollback dispatches and calls from other workflows all share **one** pending slot:
while a deploy runs, a newer pending run replaces an older pending one. So a merge during a rollback
can replace the rollback (or the other way round). After a rollback, or a merge while a rollback is
running, open Actions → **Deploy** and check which run deployed last.

Before deploying, the workflow checks that the commit is on `main`
("only reviewed commits on main can be deployed"). This guard prevents mistakes, not a malicious
collaborator: a dispatch from another branch runs that branch's copy of `deploy.yml`, and workflows
on same-repo PRs can read the repo secrets. Anyone with write access can use the Cloudflare secrets,
so keep write access to the builder only, and enable branch protection on `main` (require the `ci`
check, no direct pushes).

### Secrets

Set in GitHub → the repo → Settings → Secrets and variables → Actions → New repository secret:

| Secret                  | Value |
| ----------------------- | ----- |
| `CLOUDFLARE_API_TOKEN`  | Cloudflare dashboard → My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template. Permission **Workers Scripts: Edit**; under Account Resources choose **this account only**; no zone access is needed. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard → Workers & Pages → the Account ID in the right sidebar, or `npx wrangler whoami`. |
| `EVDS_KEY`              | Reserved for the daily data refresh (Story 1.19); unused for now. |

These are the only secrets. They are passed only to the wrangler steps and never to fork PRs.
A workflow that calls Deploy (`workflow_call`) must pass both Cloudflare secrets
(`secrets: inherit` does).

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

After the first deploy, set `url` in `site.config.ts` to the real `workers.dev` origin so the
sitemap uses it.

## Size baseline

Budget per page (AD-17): initial JS ≤ 50 KB gzip, total transfer ≤ 300 KB gzip.

| Page   | HTML raw | HTML gzip | JS  | CSS | Total transfer (deployed)    |
| ------ | -------- | --------- | --- | --- | ---------------------------- |
| `/tr/` | 306 B    | 251 B     | 0 B | 0 B | _record after first deploy_  |
| `/en/` | 303 B    | 234 B     | 0 B | 0 B | —                            |

Measured locally on 2026-11-30 with `gzip -9` on `dist/`. To record the deployed number, open
`/tr/` with DevTools → Network (cache disabled) and copy the "transferred" total.
