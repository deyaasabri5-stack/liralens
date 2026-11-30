# Lira Lens

What the Turkish lira is worth, and why it moves. Every number names its source and date.

This repository is the public site code: a static [Astro](https://astro.build) build served by
Cloudflare Workers static assets. There is no server code, no database, no accounts and no cookies.

> Status: placeholder (Story 1.1). The site currently shows one sentence in Turkish and English.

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
| `npm run build`    | `astro check`, then a static build into `dist/`                     |
| `npm run test:e2e` | Playwright + axe (WCAG 2.1 A/AA) against the built `dist/`          |
| `npm run deploy`   | `wrangler deploy` (manual for now)                                  |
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

## Manual deploy

Automatic deploys arrive in a later story. Until then, deploy by hand:

```sh
npm run build
npx wrangler login     # opens a browser; once per machine
npm run deploy         # = wrangler deploy
```

Wrangler prints the URL, `https://lira-lens.<your-subdomain>.workers.dev`. Check it:

```sh
curl -s -o /dev/null -w "%{http_code}\n" https://lira-lens.<your-subdomain>.workers.dev/tr/   # 200
curl -s -o /dev/null -w "%{http_code}\n" https://lira-lens.<your-subdomain>.workers.dev/en/   # 200
curl -s -o /dev/null -w "%{http_code}\n" https://lira-lens.<your-subdomain>.workers.dev/nope  # 404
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
