# Launch checklist

The public launch happens only when every item here is done and no item is **blocked**. This file
is the launch hub: Epic 8 stories add their sections to it. The automated gate
(`npm run check:launch`) and the long list of human checks from earlier epics stay in
[`docs/pre-launch-checklist.md`](../pre-launch-checklist.md); they are linked, not copied.

## How to fill in an item

- Tick an item (`- [x]`) only after you have done it yourself. An agent never ticks one.
- Fill every blank field (`____`). Each item's **status** is one of: `done`, `blocked`, or
  `not applicable` with the reason.
- Write only yes/no answers, dates (`YYYY-MM-DD`), terms or evidence URLs and amounts. **Never** write
  a name, age, e-mail address, account ID or any other personal detail of an account holder. Keep
  those in your private notes, outside this repository.

## NFR-L1: the name is free

The preliminary screen of 2026-11-30 (`_bmad-output/planning-artifacts/research/name-check-lira-lens-2026-11-30.md`,
in the planning folder next to this repository) found no web, app or domain use, but did not query
any trademark database. Run each search below by hand.

**Blocked rule:** if any search finds a conflicting mark or product in these classes, set NFR-L1 to
`blocked`. Launch does not go ahead, and the rename is raised as a separate correct-course decision
(a rename touches the wordmark, the titles and the i18n files).

TÜRKPATENT (`https://www.turkpatent.gov.tr/arastirma-yap?form=trademark`), Nice classes 9, 35, 36, 41
and 42:

- [ ] **TÜRKPATENT, Marka Adı `LIRA LENS`.** Date: ____ · Result (clear / conflict, with the
  application number if a conflict): ____ · Status: ____
- [ ] **TÜRKPATENT, Marka Adı `LIRALENS`.** Date: ____ · Result: ____ · Status: ____
- [ ] **TÜRKPATENT, "içinde geçen" `LIRA`.** Date: ____ · Result: ____ · Status: ____
- [ ] **TÜRKPATENT, "içinde geçen" `LENS`.** Date: ____ · Result: ____ · Status: ____

Other trademark databases:

- [ ] **WIPO Global Brand Database** (`https://branddb.wipo.int/`), `LIRA LENS` and `LIRALENS`,
  fuzzy match, designation TR. Date: ____ · Result: ____ · Status: ____
- [ ] **EUIPO eSearch** (`https://euipo.europa.eu/eSearch/`), `LIRA LENS` and `LIRALENS`.
  Date: ____ · Result: ____ · Status: ____
- [ ] **USPTO** (`https://tmsearch.uspto.gov/`), `LIRA LENS` and `LIRALENS`. Date: ____ ·
  Result: ____ · Status: ____

Re-checks of the preliminary screen:

- [ ] **Domains.** Re-check the domains listed in the research note (section 2) at their registries.
  Date: ____ · Result (the chosen domain is still free: yes/no): ____ · Status: ____
- [ ] **App Store** (Turkish storefront), search `Lira Lens` and `LiraLens`. Date: ____ ·
  Result: ____ · Status: ____
- [ ] **Google Play** (Turkish storefront), search `Lira Lens` and `LiraLens`. Date: ____ ·
  Result: ____ · Status: ____

- [ ] **NFR-L1 overall.** Status (done / blocked): ____ · Date: ____

## NFR-L2: service-account age rules

For each service the site depends on, read its current terms for a minimum age. The account must be
held by someone who meets it.

**Blocked rule:** if a service requires 18+ and the account is not held by an adult (for example a
parent or guardian), set NFR-L2 to `blocked`.

**Flag:** Umami Cloud's terms are expected to require 18+, so its account will likely need a parent
or guardian as the holder (the same will apply to AdSense later). Who that is goes in your private
notes, never here.

- [ ] **TCMB EVDS.** Minimum age found: ____ · Terms URL: ____ · Date checked: ____ · Holder meets
  the age rule: yes / no · Status: ____
- [ ] **GitHub.** Minimum age found: ____ · Terms URL: ____ · Date checked: ____ · Holder meets the
  age rule: yes / no · Status: ____
- [ ] **Cloudflare.** Minimum age found: ____ · Terms URL: ____ · Date checked: ____ · Holder meets
  the age rule: yes / no · Status: ____
- [ ] **Umami Cloud.** Minimum age found: ____ · Terms URL: ____ · Date checked: ____ · Holder meets
  the age rule: yes / no · Status: ____
- [ ] **Domain registrar.** Minimum age found: ____ · Terms URL: ____ · Date checked: ____ · Holder
  meets the age rule: yes / no · Status: ____ (who holds and pays for the domain stays in your
  private notes)

- [ ] **NFR-L2 overall.** Status (done / blocked): ____ · Date: ____

## Production domain

Do these only once NFR-L1 is not blocked.

- [ ] **Register the domain.** Chosen domain: ____ · Date: ____ · Status: ____
- [ ] **Add it to Cloudflare DNS.** Add the site in Cloudflare, set the registrar's nameservers to
  the two Cloudflare nameservers it shows, and wait until the zone's status is **Active**.
  Date active: ____ · Status: ____
- [ ] **Serve the apex over HTTPS.** Cloudflare dashboard → Workers & Pages → `lira-lens` →
  Settings → Domains & Routes → Add → Custom domain → the apex. Do not add routes to
  `wrangler.jsonc` for this. After the next `wrangler deploy` (deploy.yml), check the custom domain
  is still attached; if a deploy removes it, add it to `wrangler.jsonc` as a custom-domain route in a
  separate change (the lint allows the domain there).
  Check: `curl -sI https://<domain>/tr/` returns 200. Date: ____ · Status: ____
- [ ] **`www` answers with a 301 to the apex.** Workers static assets cannot do a host redirect
  (`_redirects` matches paths only), so use a Cloudflare Redirect Rule:
  - DNS: a proxied (orange cloud) record for `www`, for example `AAAA www 100::`, so requests reach
    Cloudflare.
  - Rules → Redirect Rules → Create rule (or the "Redirect from WWW to root" template):
    - When incoming requests match: custom filter, `Hostname` equals `www.<domain>`.
    - Then: URL redirect, type Dynamic, expression `concat("https://<domain>", http.request.uri.path)`,
      status code **301**, preserve query string: on.
  - Check: `curl -sI https://www.<domain>/en/?x=1` returns `301` with
    `location: https://<domain>/en/?x=1`. Date: ____ · Status: ____
- [ ] **Set `siteUrl`.** In `site.config.ts`, replace the `.example` placeholder with
  `https://<domain>` (https, lowercase, no trailing slash), then run `npm run lint` and
  `npm run build`. Outside the docs, only `site.config.ts`, `public/_headers` and `wrangler.jsonc`
  may name the domain; the lint fails if another file does. Canonicals, hreflang, og:url, the
  sitemap and `robots.txt` follow. Date: ____ · Status: ____
- [ ] **Check the deployed addresses.** After the deploy with the real `siteUrl`:
  `curl -s https://<domain>/robots.txt` shows `Sitemap: https://<domain>/sitemap-index.xml`, and a
  page such as `https://<domain>/en/` has its canonical, hreflang and og:url links on
  `https://<domain>`. Date: ____ · Status: ____

## Non-production hosts are not indexed

Method chosen: **X-Robots-Tag via `public/_headers`.** The rule `https://:a.:b.workers.dev/*` sends
`X-Robots-Tag: noindex` on the production `workers.dev` address and on every `pr-<n>` preview.
`workers_dev` and `preview_urls` stay on in `wrangler.jsonc`, so same-repo PR previews still deploy.

- [ ] **Verify live, after the domain is set up:**
  - `curl -sI https://lira-lens.<account>.workers.dev/en/ | grep -i x-robots-tag` shows `noindex`.
  - `curl -sI https://pr-<n>-lira-lens.<account>.workers.dev/en/ | grep -i x-robots-tag` (an open
    PR's preview) shows `noindex`.
  - `curl -sI https://<domain>/en/ | grep -i x-robots-tag` shows nothing.

  Date: ____ · Status: ____

## NFR-5: running cost

Every service stays on a free plan. The only new running cost is the yearly domain fee.

- [ ] **Yearly domain fee.** Amount and currency: ____ · Date recorded: ____ · Renewal date: ____ ·
  Status: ____

## Automated gate and earlier human checks

- [ ] **`npm run check:launch` exits 0.** It lists every open problem, including a placeholder
  `siteUrl`, placeholder contact details and unpublished trust pages. Details:
  [`docs/pre-launch-checklist.md` → Automated gate](../pre-launch-checklist.md#automated-gate).
  Date: ____ · Status: ____
- [ ] **Every human check in [`docs/pre-launch-checklist.md` → Human checks](../pre-launch-checklist.md#human-checks)
  is done.** Date: ____ · Status: ____

## Later sections

Stories 8.2 to 8.11 add their own sections here: NFR-L3 to NFR-L8, the analytics settings, the
monetization gate, the SEO, performance, accessibility and content audits, and the go-live review.
