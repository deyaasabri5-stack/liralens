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
  `siteUrl`, analytics still off or a placeholder Umami website id, placeholder contact details and
  unpublished trust pages. Details:
  [`docs/pre-launch-checklist.md` → Automated gate](../pre-launch-checklist.md#automated-gate).
  Date: ____ · Status: ____
- [ ] **Every human check in [`docs/pre-launch-checklist.md` → Human checks](../pre-launch-checklist.md#human-checks)
  is done.** Date: ____ · Status: ____

## NFR-L8 — Analytics (Umami) and Cloudflare settings

Story 8.2 built cookieless analytics: the Umami Cloud beacon loads only through
`src/components/ThirdPartyScripts.astro`, `src/lib/track.ts` sends exactly four anonymous events
(`chart_view`, `event_open`, `outlook_view`, `language_switch`, props only `pair` and `lang`), and
`public/_headers` allows `https://cloud.umami.is` in `script-src` and `connect-src` only. It ships
**off**: `site.config.ts` has `analytics: "none"` and an all-zero placeholder `umami.websiteId`, and
`npm run check:launch` fails until both are set. Tests use a stubbed beacon; nothing has been sent to
Umami yet.

The Umami items already in [`docs/pre-launch-checklist.md` → Human checks](../pre-launch-checklist.md#human-checks)
(the Umami Cloud region and plan, KVKK Art. 9 transfers abroad, Cloudflare log retention) are linked,
not copied: do them there.

**Blocked rule:** if the Umami account cannot be held by an adult (NFR-L2), or the collect host does
not match the CSP after the fix below, set NFR-L8 analytics to `blocked`.

- [ ] **Create the Umami Cloud website.** Only after the NFR-L2 Umami Cloud row is done (an 18+ holder,
  likely a parent or guardian; who it is stays in your private notes). Add a website for the production
  domain. Date: ____ · Status: ____
- [ ] **EU region.** Choose the EU data region if the plan offers it. Region chosen (EU / US): ____ ·
  Date: ____ · Status: ____
- [ ] **Data-minimising options.** Turn on every option that keeps less data (no IP storage, the
  shortest retention the plan allows, no extra tracking features), per item 5 of the practical checklist
  in `_bmad-output/planning-artifacts/research/legal-trust-pages-2026-11-30.md`. Options set (yes/no):
  ____ · Date: ____ · Status: ____
- [ ] **Cloudflare: no extra logging or analytics.** In the Cloudflare dashboard, check that no Web
  Analytics beacon, Logpush or other log export, and no extra request logging is turned on for the site
  (same research item 5). Checked (yes/no): ____ · Date: ____ · Status: ____
- [ ] **Set the website id and switch analytics on.** In `site.config.ts`, set `umami.websiteId` to the
  id Umami shows for the website and `analytics: "umami"`, then run `npm run lint`, `npm run build`,
  `npm test && npm run test:e2e` and `npm run check:launch` (the analytics problem must be gone).
  These tests assert the off state and must be updated in the same change:
  `tests/unit/site-config.test.ts` (analytics `"none"`, the all-zero id), the real-config tests in
  `tests/unit/check-launch.test.ts` (they expect the analytics problems), and
  `tests/e2e/analytics.spec.ts` "the real build (analytics off) has no Umami script". The id is not a
  secret, but it is an account identifier: it lives in `site.config.ts` only, never in this
  checklist. Date: ____ · Status: ____
- [ ] **The collect host matches the CSP.** After the deploy, open a page on the production domain with
  the browser's developer tools: the beacon loads from `https://cloud.umami.is/script.js` and its event
  requests go to the same origin, with no CSP error in the console. If Umami Cloud posts to another
  host, add that origin to `site.config.ts` and to `public/_headers` `connect-src` (and update
  `tests/unit/headers.test.ts`) in a separate change. Collect host seen: ____ · Date: ____ · Status: ____
- [ ] **`language_switch` survives the navigation.** On the production domain, switch the language and
  check that the `language_switch` event (with the chosen language) appears in the Umami dashboard.
  Date: ____ · Status: ____
- [ ] **Fill in the Privacy facts.** Replace the Umami `[PLACEHOLDER]` texts in
  `src/content/pages/privacy/{tr,en}.md` (recorded fields, region, plan and retention) with the
  confirmed facts; the wording about the four events stays (`tests/unit/privacy-events.test.ts`).
  Date: ____ · Status: ____

Note (accepted): opening an Event Summary in the sheet or side panel changes the address with
`pushState` (to the Event page's address), and Umami's automatic tracking counts that as a pageview of
the Event page, on top of the `event_open` event. Keep this in mind when reading pageviews.

How to read the success metrics in the Umami dashboard:

- **SM-1, monthly visitors** (target 10k within 12 months): the website's **Visitors** total with the
  date range set to one calendar month.
- **SM-3, Event Summaries per chart view** (target at least 30%): in **Events**, for the same date
  range, the `event_open` count divided by the `chart_view` count.
- **SM-4, Arabic and Russian share** (target at least 20%): **Pageviews** filtered by URL path starting
  with `/ar/`, plus those starting with `/ru/`, divided by all pageviews in the same range. (Each event
  also carries `lang`, but pageviews are the measure.)

- [ ] **NFR-L8 analytics and Cloudflare overall.** Status (done / blocked): ____ · Date: ____

## Monetization gate (PRD §7.2): stays off at launch

Story 8.3 built the switches, but both stay **off**: `site.config.ts` has `ads: false`,
`donations: false` and an empty `donationUrl`. With ads on, `<AdSlot>`
(`src/components/AdSlot.astro`) shows only at the named positions in `src/lib/ad-slots.ts` (Home after
the teasers, a Learn Article after its body); no ad script loads yet (the consent gate is Story 8.4).
With donations on, the footer shows a "Donate" link (new tab) right after About. The tests turn both on
only in the e2e fixture build, with a fake `https://donate.example` address.

**Gate:** `scripts/check-monetization.ts` (in `npm run lint` and `npm run build`) fails while `ads` or
`donations` is `true` and the item below is not ticked, and fails while `donations` is `true` with an
empty or non-`https:` `donationUrl`. Tick it only after every sub-item is done.

**Blocked rule:** if any sub-item cannot be done (for example no adult can hold the AdSense account),
monetization stays off. That does not block the launch: the site launches with both flags off.

- [ ] **Monetization gate passed (PRD §7.2).** Status: ____ · Date: ____
  - [ ] **AdSense account holder is 18+.** Google's terms require an adult holder, so a parent or
    guardian may need to hold it. Never record who it is here. Terms URL: ____ · Date checked: ____ ·
    Holder meets the age rule: yes / no · Status: ____
  - [ ] **Certified consent tool.** A Google-certified IAB TCF consent tool that also covers KVKK
    (explicit consent), plugged in through Story 8.4's consent gate. Tool and certification URL: ____ ·
    Date: ____ · Status: ____
  - [ ] **20/B tax certificate.** The income-tax exemption certificate for social-media and web
    content earnings (Gelir Vergisi Kanunu 20/B), held by the account holder. Obtained: yes / no ·
    Date: ____ · Status: ____
  - [ ] **Tested payout.** One payout from the ad network or donation provider reached the holder's
    account. Date: ____ · Status: ____
  - [ ] **SPK status confirmed.** Confirm that earning ad or donation income does not change the
    site's status under capital markets rules (it gives no investment advice). Source or adviser view
    (no names): ____ · Date: ____ · Status: ____
  - [ ] **Research refresh.** Re-run the monetization research (ad networks, consent rules, tax) and
    note any change since the original research. Date: ____ · Status: ____
  - [ ] **`ads.txt` at the site root.** Before ads go on, publish `public/ads.txt` with the ad
    network's line for the publisher id (served at `https://<domain>/ads.txt`). Date: ____ ·
    Status: ____
  - [ ] **No animated or autoplay ad formats.** Ads render inside the network's iframes, which the
    site's CSS (`animation: none` on the Ad slot) cannot reach. Turn off animated, video and autoplay
    formats in the ad network's settings. Date: ____ · Status: ____
  - [ ] **Donation provider account and the real `donationUrl`.** Open the donation provider account
    (age rules as above), then set `donationUrl` in `site.config.ts` to its `https:` address. Never
    record the holder here. Terms URL: ____ · Date: ____ · Status: ____
  - [ ] **Trust texts updated through the AD-6 gate.** Turning monetization on changes what the
    Privacy, Terms and About pages say, and they must be updated and reviewed (AD-6) **before** either
    flag goes on. Wording affected today:
    - Privacy (`src/content/pages/privacy/{tr,en}.md`): it says the site sets **no cookies** and
      contacts no third party except Umami. Ads would add the ad network and the consent tool, and
      likely cookies or similar storage after consent.
    - Terms (`src/content/pages/terms/{tr,en}.md`): nothing about ads, sponsored content or donations.
    - About (`src/content/pages/about/{tr,en}.md`): how the site is funded, if it says so.
    - The AR and RU versions of each, and the AR/RU "Reklam" and donation strings (native or legal
      review).

    Date: ____ · Status: ____
  - When the gate is passed: set `ads` and/or `donations` to `true` in `site.config.ts`. The tests
    that assert the off state must change in the same commit: `tests/unit/site-config.test.ts`
    ("keeps ads and donations off") and the real-build test in `tests/e2e/monetization.spec.ts`.

## NFR-L8 — the "Reklam" ad label

- [ ] **Every Ad slot is labelled as an ad.** The slot is an `<aside>` named "Reklam" (TR),
  "Advertisement" (EN), "إعلان" (AR), "Реклама" (RU), with a visible caption "Reklam" / "Ad" /
  "إعلان" / "Реклама". Evidence: [`src/components/AdSlot.astro`](../../src/components/AdSlot.astro)
  and `tests/e2e/monetization.spec.ts`. Confirm the label wording meets the advertising-label rule in
  the legal research (and a native or legal check of the AR/RU words). Date: ____ · Status: ____

## Later sections

Stories 8.4 to 8.11 add their own sections here: NFR-L3 to NFR-L7; the rest of NFR-L8 (the KVKK
Art. 9 lawyer view, the AR/RU not-an-official-translation line and the terms of use); the consent
gate; the SEO, performance, accessibility and content audits; and the go-live review.
