# Launch checklist

The public launch happens only when every item here is done and no item is **blocked**. This file
is the launch hub: Epic 8 stories add their sections to it. The automated gate
(`npm run check:launch`) and the long list of human checks from earlier epics stay in
[`docs/pre-launch-checklist.md`](../pre-launch-checklist.md); they are linked, not copied.

## How to fill in an item

- Tick an item (`- [x]`) only after you have done it yourself. An agent never ticks one.
- A `not applicable` item is ticked too, once its reason is written.
- `npm run check:launch` lists every unticked item outside the Monetization gate section, and every
  item whose status is `blocked`. Items tagged *(at or after go-live)* can only be done on or after
  the go-live deploy, so it does not count them: do them on go-live day ([`go-live.md`](go-live.md)
  phase H).
- Supporting docs: [`go-live.md`](go-live.md) (every live step in order, Story 8.11),
  [`a11y-audit.md`](a11y-audit.md) (the manual accessibility audit, Story 8.8) and
  [`legal-signoff.md`](legal-signoff.md) (the lawyer questions and where each answer goes,
  Story 8.10).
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
  `npm run build`. Outside the docs, only `site.config.ts`, `src/lib/headers.ts` (which generates
  the built `_headers` file) and `wrangler.jsonc` may name the domain; the lint fails if another file does. Canonicals, hreflang, og:url, the
  sitemap and `robots.txt` follow. Date: ____ · Status: ____
- [ ] **Check the deployed addresses.** *(at or after go-live)* After the deploy with the real `siteUrl`:
  `curl -s https://<domain>/robots.txt` shows `Sitemap: https://<domain>/sitemap-index.xml`, and a
  page such as `https://<domain>/en/` has its canonical, hreflang and og:url links on
  `https://<domain>`. Date: ____ · Status: ____

## Non-production hosts are not indexed

Method chosen: **X-Robots-Tag via the `_headers` file** (generated at build time from
`src/lib/headers.ts` since Story 8.4; it used to be the hand-written `public/_headers`). The rule `https://:a.:b.workers.dev/*` sends
`X-Robots-Tag: noindex` on the production `workers.dev` address and on every `pr-<n>` preview.
`workers_dev` and `preview_urls` stay on in `wrangler.jsonc`, so same-repo PR previews still deploy.

- [ ] **Verify live, after the domain is set up:** *(at or after go-live)*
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
the generated `_headers` CSP (`src/lib/headers.ts`) allows `https://cloud.umami.is` in `script-src`
and `connect-src` only. It ships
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
- [ ] **The collect host matches the CSP.** *(at or after go-live)* After the deploy, open a page on the production domain with
  the browser's developer tools: the beacon loads from `https://cloud.umami.is/script.js` and its event
  requests go to the same origin, with no CSP error in the console. If Umami Cloud posts to another
  host, add that origin to `site.config.ts` and to the `connect-src` built by `src/lib/headers.ts` (and update
  `tests/unit/headers.test.ts`) in a separate change. Collect host seen: ____ · Date: ____ · Status: ____
- [ ] **`language_switch` survives the navigation.** *(at or after go-live)* On the production domain, switch the language and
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
the teasers, a Learn Article after its body). Story 8.4 added the consent gate: with ads on, an ad
script loads only after the visitor accepts in the consent banner, and only into those slots
(`src/lib/consent/gate.ts`); the generated `_headers` CSP adds the ad and consent origins only then.
`site.config.ts` keeps `consentTool: { adapter: "none" }` (fails closed: no banner, no ad) and an
empty `adNetwork` until the sub-items below are done.
With donations on, the footer shows a "Donate" link (new tab) right after About. The tests turn both on
only in the e2e fixture build, with a fake `https://donate.example` address.

**Gate:** `scripts/check-monetization.ts` (in `npm run lint` and `npm run build`) fails while `ads` or
`donations` is `true` and the item below is not ticked, and fails while `donations` is `true` with an
empty or non-`https:` `donationUrl`. Since Story 8.4 it also fails while `ads` is `true` and
`consentTool.adapter` is `"none"` or `"fake"`, or `adNetwork.scriptUrl` is not an `https:` address
whose origin is listed in `adNetwork.origins`. Tick it only after every sub-item is done.

**Blocked rule:** if any sub-item cannot be done (for example no adult can hold the AdSense account),
monetization stays off. That does not block the launch: the site launches with both flags off.

- [ ] **Monetization gate passed (PRD §7.2).** Status: ____ · Date: ____
  - [ ] **AdSense account holder is 18+.** Google's terms require an adult holder, so a parent or
    guardian may need to hold it. Never record who it is here. Terms URL: ____ · Date checked: ____ ·
    Holder meets the age rule: yes / no · Status: ____
  - [ ] **Certified consent tool.** A Google-certified IAB TCF consent tool that also covers KVKK
    (explicit consent), plugged in through Story 8.4's consent gate. Its account holder must meet the
    tool's age rule (18+ is common, so a parent or guardian may need to hold it; never record who).
    To fill in when it is chosen (a code change, reviewed like any other):
    - a registry adapter for it in `src/lib/consent/registry.ts` implementing
      `src/lib/consent/adapter.ts` (`load`, `ask`, `state`, `onChange`), with its name added to
      `CONSENT_ADAPTER_NAMES` in `site.config.ts`;
    - `site.config.ts` `consentTool.adapter` (that name) and `consentTool.origins` (every origin its
      scripts, frames and requests use: they go into the generated CSP);
    - its banner must keep Accept and Reject equally prominent, never take focus, and sit above the
      phone Navigation bar (as the built-in banner does);
    - the visitor must be able to withdraw or change consent as easily as giving it (for example a
      footer "privacy choices" link that reopens the tool). Today `runConsentGate`
      (`src/lib/consent/gate.ts`) ignores a later "denied" once the ad script is injected, so a change
      to "denied" must stop ads: a page reload is the expected handling (the adapter or the gate
      reloads after a withdrawal), checked in a test;
    - once Privacy covers ads, the banner must link to the Privacy page and name the ad partners (or
      link to the tool's partner list);
    - the ads-on CSP (`src/lib/headers.ts`) may need widening for the chosen vendor (for example
      `style-src` for injected styles, `img-src data:`). That is a code change in
      `src/lib/headers.ts` with its test (`tests/unit/headers.test.ts`), never a hand edit;
    - decide what an Ad slot shows when ads are on but consent is denied or not yet given: today it
      stays an empty labelled box with its reserved height (`--size-ad-slot`, 250px). Choose between
      collapsing it and serving non-personalised ads when the vendor is chosen.

    Tool and certification URL: ____ · Terms URL: ____ · Holder meets the age rule: yes / no ·
    Date: ____ · Status: ____
  - [ ] **Ad network script and origins.** Set `site.config.ts` `adNetwork.scriptUrl` (an `https:`
    address; the gate injects it only after "granted") and `adNetwork.origins` (every origin its
    scripts, images, frames and requests use, including the script's own). The network's page code must
    fill the slot bodies through `window.llAdNetwork.fill(body, name)` or an adapter shim in
    `src/lib/consent/`. Check on a preview that the CSP shows no violation. Date: ____ · Status: ____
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
      likely cookies or similar storage after consent. Privacy must then name the consent tool, how
      and where the consent choice is stored, the ad cookies, and the ad network (Story 8.4).
    - Terms (`src/content/pages/terms/{tr,en}.md`): nothing about ads, sponsored content or donations.
    - About (`src/content/pages/about/{tr,en}.md`): how the site is funded, if it says so.
    - The AR and RU versions of each, the AR/RU "Reklam" and donation strings, and the AR/RU consent
      banner strings (`Consent.*` in `src/i18n/ar.json` and `ru.json`, agent-written in Story 8.4)
      (native or legal review).

    Date: ____ · Status: ____
  - When the gate is passed: set `ads` and/or `donations` to `true` in `site.config.ts`. The tests
    that assert the off state must change in the same commit: `tests/unit/site-config.test.ts`
    ("keeps ads and donations off", and the consent defaults), the `_headers` tests in
    `tests/unit/headers.test.ts`, and the real-build tests in `tests/e2e/monetization.spec.ts` and
    `tests/e2e/consent.spec.ts`.

## NFR-L8 — the "Reklam" ad label

- [ ] **Every Ad slot is labelled as an ad.** The slot is an `<aside>` named "Reklam" (TR),
  "Advertisement" (EN), "إعلان" (AR), "Реклама" (RU), with a visible caption "Reklam" / "Ad" /
  "إعلان" / "Реклама". Evidence: [`src/components/AdSlot.astro`](../../src/components/AdSlot.astro)
  and `tests/e2e/monetization.spec.ts`. Confirm the label wording meets the advertising-label rule in
  the legal research (and a native or legal check of the AR/RU words). Date: ____ · Status: ____

## SEO and address audit (Story 8.5)

The domain, `siteUrl`, `www` → apex and the deployed canonical/robots checks are in
[Production domain](#production-domain); the workers.dev noindex rule is in
[Non-production hosts are not indexed](#non-production-hosts-are-not-indexed). They are not repeated
here.

- [ ] **Automated audit passes.** `npm run build` (and the e2e fixture build, with AR and RU on) run
  `scripts/check-dist.mjs`, which fails the build naming the page for:
  - a missing or empty meta description, og:title or og:description; og:title that differs from
    `<title>`; two of any meta description, og:title, og:description, og:url or canonical link;
  - a canonical not on `siteUrl`, or og:url that differs from it;
  - a fallback page with hreflang, or whose canonical is not a built, indexable, self-canonical page;
  - an hreflang to a locale that is not enabled, a duplicate code, a code whose target is not under
    `/{code}/`, a missing own-locale or `x-default` entry, or a target that is missing, noindex,
    not its own canonical, or does not list the page back under the page's own locale; an
    `x-default` that is not `{siteUrl}/`, or a `/` that is not a built, indexable, self-canonical page;
  - a canonical, hreflang or og:url on a noindex page; an `<html lang>` that differs from the address;
  - a `robots.txt` without `User-agent: *`, `Allow: /` and the sitemap line, or with `Disallow: /`
    or `Disallow: /*`.

  Run: `npm run build`, or `node scripts/check-dist.mjs` on an existing real build. Evidence:
  `tests/unit/seo-build.test.ts` (the same checks on the built `dist/` and `dist-fixtures/`; CI runs
  it with `LL_REQUIRE_BUILDS=1` in the "SEO build check on the built sites" step after
  `npm run test:e2e` in `ci.yml` and `deploy.yml`) and `tests/e2e/addresses.spec.ts`.
  Date: ____ · Status: ____
- [ ] **Verify the domain in the search consoles by DNS TXT.** Google Search Console (Domain
  property) and Bing Webmaster Tools: add each TXT record in Cloudflare DNS. No verification meta
  tag, file or script goes into the site. Submit `https://<domain>/sitemap-index.xml` in both at
  go-live (Story 8.11), not before. Google date: ____ · Bing date: ____ · Status: ____
- [ ] **Coverage report is clean after the first crawl.** *(at or after go-live)* Search Console → Pages: no errors for the
  main templates (Home, Currencies list, Currency page, Event Summary page, Learn Article, Sources &
  Method). Pages left out as "Alternate page with proper canonical tag" (fallback pages) or
  "Excluded by noindex tag" (empty indexes, Currency pages without data, not-found pages) are
  expected. Date: ____ · Status: ____
- [ ] **Live address checks.** *(at or after go-live)*
  - An unknown address in each enabled locale and a bare one return 404 with the localized
    not-found page: `curl -sI https://<domain>/tr/nope/`, `https://<domain>/en/nope/` (and each other
    enabled locale) and `https://<domain>/nope` each show `404`.
  - `curl -sI https://pr-<n>-lira-lens.<account>.workers.dev/en/` (an open PR's preview) and
    `curl -sI https://lira-lens.<account>.workers.dev/en/` show `x-robots-tag: noindex`;
    `curl -sI https://<domain>/en/` does not. (Local `wrangler dev` already applies this host rule:
    `tests/e2e/addresses.spec.ts`.)

  Date: ____ · Status: ____

## Performance budget audit (Story 8.6)

Budgets (NFR-1, NFR-2, AD-9, AD-17), all gzip: initial JS ≤ 50 KB, inline data ≤ 20 KB, total
initial transfer ≤ 300 KB per page.

- [ ] **Automated budget evidence passes.** `npm run build` (and the e2e fixture build, with AR and RU
  on) run `scripts/check-budgets.ts` on every built HTML page. It fails the build naming the page and
  the rule for: a budget exceeded; Observable Plot in a page's initial (static) JS; the Arabic font
  stylesheet on a page that is not `lang="ar"`, or missing on an Arabic page; a `fonts/*.woff2` over
  80 KB. It prints one line per page and the largest value per template. Evidence:
  `tests/unit/check-budgets.test.ts` (the same checks on the built `dist/` and `dist-fixtures/`),
  `tests/e2e/performance.spec.ts` (fixture build, 360×800 with touch, 4G at 9/1.5 Mbps and 60 ms,
  4× CPU: ready ≤ 3 s on Home, Currency, Outlook, What's Ahead and Learn in TR, EN, AR and RU; no
  Plot before the page is ready; charts keep their plot height; layout shift < 0.1; offline, a copy
  served from the browser cache (replayed) still shows the Rate Date and the Stale banner, as HTML
  revalidates on every load and offline is best-effort (AD-17); no service worker; no polling) and
  `tests/e2e/cache.spec.ts`.
  Local measured summary (lab numbers on this machine, fixture data, not production): see the
  Implementation Notes of `spec-8-6-performance-budget-audit.md`. Largest values: real build Home
  28.2 KB JS / 0.3 KB data / 41.2 KB total; fixture build Home 42.9 KB JS / 0.9 KB data / 155.8 KB
  total (AR Home, with both Arabic font weights); every fixture route ready in under 0.75 s.
  Date: ____ · Status: ____
- [ ] **Lighthouse (mobile) on the production site.** *(at or after go-live)* Run
  `npx --yes lighthouse https://<domain>/tr/ --form-factor=mobile --only-categories=performance`
  and the same for `/en/currency/usd/` (and `/ar/` once Arabic is live). Record the performance
  score, LCP, CLS and TBT. Expected: LCP ≤ 3 s, CLS < 0.1.
  Home score: ____ · Currency score: ____ · Date: ____ · Status: ____
- [ ] **Field data once traffic exists.** *(at or after go-live)* CrUX (PageSpeed Insights, "Discover what your real users
  are experiencing") or Cloudflare Web Analytics Core Web Vitals: LCP, INP and CLS at the 75th
  percentile, mobile. Expected: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS < 0.1.
  Date: ____ · Status: ____
- [ ] **Live cache headers.** *(at or after go-live)* `curl -sI` each and check `cache-control`:
  - `https://<domain>/_astro/<any file>`: `public, max-age=31536000, immutable`;
  - `https://<domain>/data/<any file>`: `public, max-age=300, must-revalidate`;
  - `https://<domain>/fonts/noto-sans-arabic.css` (once Arabic is live): `public, max-age=604800`;
  - `https://<domain>/en/` (HTML): no `immutable` and no long max-age (Cloudflare's default
    revalidation), and only one Cache-Control value (no joined values).

  (Local `wrangler dev` already applies these rules: `tests/e2e/cache.spec.ts`.)
  Date: ____ · Status: ____

## Automated accessibility sweep (Story 8.7)

- [ ] **TR/EN accessibility and reflow sweep passes in CI.** Evidence: `tests/e2e/a11y-sweep.spec.ts`,
  `tests/e2e/a11y-states.spec.ts` and `tests/e2e/reflow-tr-en.spec.ts` (helpers in
  `tests/e2e/a11y-helpers.ts`). "Real" is the real build (:4322, TR/EN, flags off: Home, Currencies,
  USD, Basket, AED, empty Events, empty Learn, 404); "fixture" is the fixture build (:4323, the 18
  `A11Y_TEMPLATES` pages). What runs, in TR and EN:
  - Templates: every real and fixture template, light and dark: zero axe WCAG 2.0/2.1 A/AA violations,
    landmarks, lang/dir, skip link first, heading order, Disclaimer present with its Turkish block
    `lang="tr"`. Root `/` (its redirect script stubbed) and `/404.html` of both builds: axe and targets, light, 320px and
    1280px.
  - Touch targets: every real and fixture template, light, 320px and 1280px, every control at least
    44×44 (only the listed exemptions: the unfocused skip link, `display: inline` links in running
    text); plus, on the fixture build, picker open, language menu open, "View as table", Event sheet and
    panel, Share and the consent banner.
  - Focus ring (≥2px, ≥3:1, every Tab stop until focus wraps): every real and fixture template in light
    at 1280×800; dark on fixture Home, USD, Outlook USD, a Learn Article and Events.
  - Signs: fixture Home, Currencies and six Currency pages (▲ with +, ▼ with −, at least one ▼); EUR
    5Y table Event rows. Light only.
  - Boundaries (unfilled controls and Outlook band edges ≥3:1): fixture Home with the picker open,
    Currencies, USD, a Learn Article, Events, Outlook USD and GBP; light and dark.
  - States (axe and shell, fixture, light and dark): Stale (built and client-side), Converter error,
    picker Phase-2 search, Event sheet and panel, cause-unclear Event page and sheet,
    missing-translation notices (EN Event, TR Article only), held-back Outlook horizons, Outlook without
    a survey panel, empty What's Ahead, Ad slots and donation link, consent banner.
  - Reflow (light): every real and fixture template at 320px, 400% zoom, 200% text and text spacing;
    on fixture USD, the short screen (320×256: header not sticky, Event sheet full screen); landscape
    800×360 on fixture USD, Outlook USD and a Learn Article; reduced motion on fixture USD (fades only,
    ≤150ms).

  `deploy.yml` runs `npm run test:e2e`, so a failure blocks the deploy and names the build, page,
  language, scheme and state. Screen-reader checks are not automated here: they are Story 8.8's
  manual pass.
  Date: ____ · Status: ____

## Content and source integrity audit (Story 8.9)

- [ ] **`check-content` passes on the launch build.** Automated: `node scripts/check-content.ts` runs
  in `npm run lint` and `npm run build`, so the deploy fails on any problem. It checks that every
  published language file of every Event, Upcoming note, Learn Article, fixed text and trust page has
  `factChecked`, `languageReviewed` and, where required, `legalReviewed` set to true; that every
  published Event Summary has an official source first and a news source, and news sources carry only
  a title and outlet; and the editorial lint (no hype words, predictions, `!`, images or long quotes)
  over every text and every UI string in TR, EN, AR and RU (exemptions: `LINT_EXEMPTIONS` in
  `src/lib/content/content-audit.ts`). Record the summary it prints for the launch build.
  Date: ____ · Status: ____

- [ ] **Published Event Marker count: `____`** (27 Event Summaries drafted today, 0 published).
  `npm run check:launch` fails until at least 20 are published, with at least one in 2018, one
  between September 2021 and March 2022 and one from June 2023 on; it prints the actual count.
  Date: ____ · Status: ____

- [ ] **External links checked: `npm run links:check`** (by hand; never in CI or the build). Run it
  before launch, then monthly. It checks every source URL, every link in Event, Upcoming, Learn,
  fixed-text and trust-page bodies and UI strings, and every data-source and calendar URL, and lists
  each broken one with where it is used. Fix or replace every broken link (a replaced source URL is a
  content change: re-check the fact and the `accessed` date). Links answering 401, 403 or 429 (often
  a bot wall) are listed apart as "blocked": open each in a browser and record any that is really gone.
  Date: ____ · Status: ____

- [ ] **UX-DR56 key strings compared for meaning across the enabled languages** (manual). The
  automated test (`tests/unit/key-strings.test.ts`) only proves each key string exists, is non-empty
  and has the English placeholders in TR, EN, AR and RU; it does not check meaning. Compare each one
  with English in every enabled language and list the fixes made: `____`
  Date: ____ · Status: ____

- [ ] **Every fact corrected during the audit has its dated "Corrected on…" note** (FR-40): the
  correction is in the item's meta.yaml `corrections` (id and date) and each published language file
  has its note (the existing corrections mechanism, checked by check-events and check-learn).
  Corrections made: `____`
  Date: ____ · Status: ____

## NFR-4 — Manual keyboard and screen-reader audit (Story 8.8)

The script to follow is [`a11y-audit.md`](a11y-audit.md): the five journeys (UJ-1 to UJ-5) by
keyboard and with VoiceOver (macOS and iOS) and TalkBack, the touch-gesture checks, the Arabic
mirroring checklist (only if Arabic is enabled) and every screen-reader item deferred from earlier
stories (its section 8). File each problem as a GitHub issue with the "Accessibility problem"
template (`.github/ISSUE_TEMPLATE/a11y.md`, label `a11y`). No part of this audit has been done yet.

**Blocked rule:** an open `a11y` issue marked "Blocker: yes" sets NFR-4 to `blocked` until it is
fixed and re-tested with the same assistive technology.

- [ ] **Keyboard-only walk, UJ-1 to UJ-5, TR and EN** (desktop; [`a11y-audit.md`](a11y-audit.md)
  sections 4 and 5). Date: ____ · Result (pass / fail): ____ · Issues: ____ · Status: ____
- [ ] **VoiceOver on macOS Safari, UJ-1 to UJ-5, TR and EN.** Date: ____ · Result: ____ ·
  Issues: ____ · Status: ____
- [ ] **VoiceOver on iOS Safari, UJ-1 to UJ-5, TR and EN.** Date: ____ · Result: ____ ·
  Issues: ____ · Status: ____
- [ ] **TalkBack on Android Chrome** (or `not applicable: no Android device`, with the date you
  looked for one). Date: ____ · Result: ____ · Issues: ____ · Status: ____
- [ ] **Touch-gesture checks on a phone** ([`a11y-audit.md`](a11y-audit.md) section 6: tap places the
  crosshair, horizontal drag only after the gesture locks, vertical scroll still works, the sheet
  closes with X, Esc and swipe down, nothing swipe-only or hover-only, Share uses the phone's share
  sheet; on desktop "Link copied" or a selectable field). Date: ____ · Result: ____ · Status: ____
- [ ] **Arabic mirroring checklist** ([`a11y-audit.md`](a11y-audit.md) section 7), or
  `not applicable until Arabic is enabled`. Date: ____ · Result: ____ · Status: ____
- [ ] **Arabic and Russian journeys** (UJ-3 in Arabic, UJ-4 in Russian) and the AR/RU deferred items
  D-4 to D-6 and D-8, or `not applicable until enabled`. Date: ____ · Result: ____ · Status: ____
- [ ] **Deferred screen-reader items D-1 to D-15** ([`a11y-audit.md`](a11y-audit.md) section 8).
  Date: ____ · Result: ____ · Status: ____
- [ ] **Every `a11y` issue marked "Blocker: yes" is fixed and re-tested.** Blockers filed: ____ ·
  open: ____ · Non-blocking issues left for later: ____ · Date: ____ · Status: ____
- [ ] **NFR-4 manual audit overall.** Audit date: ____ · Result (pass / fail): ____ ·
  Status (done / blocked): ____

## NFR-L3 — Privacy page and İletişim details (Story 8.10)

The questions, the facts to fill and where each answer goes are in
[`legal-signoff.md`](legal-signoff.md) §1 and §2. The automated part is `npm run check:launch`
(contact placeholders, `[PLACEHOLDER]` facts, unpublished pages, `legalReviewed`).

**Blocked rule:** NFR-L3 is `blocked` while any item below is open, the contact e-mail is not
monitored, or the lawyer asks for a change that is not yet made.

- [ ] **İletişim details filled in** (`site.config.ts` `contact`: full name, residence detail, a
  monitored e-mail, a phone number) and **the hosting provider** (`contact.hosting`) confirmed as the
  right legal entity and address. Shown on About & İletişim, linked from the Home page footer.
  Date: ____ · Status: ____
- [ ] **Lawyer confirmed the İletişim details** ([`legal-signoff.md`](legal-signoff.md) L-1 to L-4).
  Date of advice: ____ · Changes made: ____ · Status: ____
- [ ] **Test e-mail received and answered** (sent from another account to the published address).
  Date: ____ · Status: ____
- [ ] **Privacy facts filled in** (P-1 to P-5 in [`legal-signoff.md`](legal-signoff.md) §2: Umami
  recorded fields, region, plan and retention; Cloudflare log retention; the Art. 9 basis) in TR and
  EN (and AR/RU if enabled). Date: ____ · Status: ____
- [ ] **Privacy compared line by line with the research checklist** (controller and contact e-mail;
  request data via Cloudflare and cookieless counts via Umami; purposes; legal basis; recipients and
  countries including transfers abroad; retention; KVKK Art. 11 rights and how to use them; the
  `localStorage` keys `ll.lang`, `ll.lastPair`, `ll.langNoticeDismissed`) in TR, EN and every enabled
  locale. Date: ____ · Status: ____
- [ ] **Lawyer reviewed the Privacy notice** (L-8 to L-12), then `legalReviewed: true` in
  `src/content/pages/privacy/meta.yaml` and the language flags set. Date of advice: ____ ·
  Status: ____
- [ ] **NFR-L3 overall.** Status (done / blocked): ____ · Date: ____

## NFR-L4 — SPK disclaimer wording (Story 8.10)

Steps in [`legal-signoff.md`](legal-signoff.md) §5. The Turkish text in
`src/content/fixed/disclaimer/tr.md` was written from memory in Story 1.11 and has not yet been
compared with the official text.

**Blocked rule:** NFR-L4 is `blocked` until the Turkish text matches the official EK/3 wording and
the lawyer has answered L-20 and L-21.

- [ ] **Turkish text checked word for word against Tebliğ III-37.1, EK/3.** Official source (Resmî
  Gazete date and number): ____ · Differences found and fixed (yes / no): ____ · Date: ____ ·
  Status: ____
- [ ] **Lawyer confirmed the wording and the Art. 79(1) "same font and size" question** (L-20, L-21).
  Answer on font size: ____ · Date of advice: ____ · Status: ____
- [ ] **English translation has the same meaning** (`src/content/fixed/disclaimer/en.md`).
  Date: ____ · Status: ____
- [ ] **Arabic and Russian translations confirmed by the lawyer** (their own `legalReviewed`), or
  `not applicable until enabled`. Date: ____ · Status: ____
- [ ] **"Disclaimer on every page" still passes** after any change: `npm run build`
  (`disclaimerErrors` in `scripts/check-dist.mjs`) and `tests/e2e/disclaimer.spec.ts`; the Turkish
  block is `lang="tr"` and the last element of every page. Date: ____ · Status: ____
- [ ] **NFR-L4 overall.** Status (done / blocked): ____ · Date: ____

## NFR-L8 — the rest of the legal research (Story 8.10)

The analytics and Cloudflare settings and the "Reklam" label have their own NFR-L8 sections above;
this section covers the rest and links all the evidence ([`legal-signoff.md`](legal-signoff.md) §9).

**Blocked rule:** NFR-L8 is `blocked` while the KVKK Art. 9 advice is missing or any action it
requires is not complete.

- [ ] **KVKK Art. 9 lawyer view on transfers to Cloudflare and Umami** (L-5 to L-7). The advice and
  its details are in your private notes. Required actions (for example a standard contract and its
  notification within 5 business days, a text change): ____ · All completed (yes / no): ____ ·
  Date of advice: ____ · Status: ____
- [ ] **Terms of use reviewed by the lawyer** (L-13 to L-19): general information only, no warranty,
  data credited to its Data Sources, Turkish governing law (FR-41); then `legalReviewed: true` in
  `src/content/pages/terms/meta.yaml`. Date of advice: ____ · Status: ____
- [ ] **AR/RU "not an official translation" line.** If Arabic or Russian is enabled: the
  `translation-notice` texts reviewed (L-22) and the build test passes (`unofficialLineErrors` in
  `scripts/check-dist.mjs`: every `/ar/` and `/ru/` page has exactly one line, before the
  Disclaimer). Otherwise: `not applicable until enabled`. Date: ____ · Status: ____
- [ ] **Data Source terms questions answered** (L-24 on ECB cross rates; the EVDS terms also cover
  the survey and TÜİK data; `license` and `termsCheckedOn` updated in `src/lib/sources.ts`).
  Date: ____ · Status: ____
- [ ] **Evidence linked:** Umami and Cloudflare data-minimising settings →
  [NFR-L8 — Analytics (Umami) and Cloudflare settings](#nfr-l8--analytics-umami-and-cloudflare-settings);
  the "Reklam" label → [NFR-L8 — the "Reklam" ad label](#nfr-l8--the-reklam-ad-label); Umami (and,
  later, AdSense) holder age rules → [NFR-L2](#nfr-l2-service-account-age-rules) and the Monetization
  gate. Each of those is done. Date: ____ · Status: ____
- [ ] **NFR-L8 overall** (this section and both NFR-L8 sections above). Status (done / blocked): ____ ·
  Date: ____

## NFR-L5 — TCMB survey series (Story 8.11)

- [ ] **The TCMB Survey of Market Participants series is confirmed by a live EVDS query**
  ([`go-live.md`](go-live.md) C5), with `code` and `verified: true` set in `pipeline/config.ts`
  `SURVEY_USD_TRY`; **or** it is not confirmed and the Survey Marker panel stays hidden
  (`verified: false`; `npm run check:launch` prints this as a note). Series code: ____ · Query date:
  ____ · Median or mean: ____ · or "panel hidden": ____ · Status: ____
  *Agent-observed 2026-12-08 (not a sign-off):* `TP.BEK.S05.B.M` confirmed by the agent's live query
  of 2026-12-08 (median, end of current year, TRY per USD, monthly 2013-01 to 2026-11, latest 51.59);
  now on (`verified: true`), shown by survey month ("November 2026 survey") as the user decided on
  2026-12-08. The builder still fills and ticks this item.

## NFR-L6 — Outlook backtest (Story 8.11)

- [ ] **The band backtest has run on real data** for the 2018, 2021 and post-2023 periods
  (`data/derived/outlook-{usd,eur,gbp,basket}.json`, written by the pipeline after the backfill,
  [`go-live.md`](go-live.md) C7); Sources & Method shows each hit rate; every horizon is `pass`,
  `caution` (with the failed periods disclosed) or `held` (not shown), and no Outlook page shows a held
  horizon's band (evidence: `tests/e2e/outlook.spec.ts` held-back states; check the real pages too).
  Statuses (5 / 20 / 60 trading days) USD: ____ · EUR: ____ · GBP: ____ · Basket: ____ ·
  Date: ____ · Status: ____
  *Agent-observed 2026-12-08 after the switch to TCMB bulletin dates (not a sign-off):* USD held /
  held / held · EUR caution / held / held · GBP held / held / held · Basket held / held / held. No
  horizon passes; hit rates per period are in the overnight log (Phase C follow-up). The Outlook
  stays held for launch (user decision 2026-12-08); tuning it is post-launch work.

## NFR-L7 — "Official vs street exchange rates" (Story 8.11)

- [ ] **The Article has `legalReviewed: true` after a legal check** ([`legal-signoff.md`](legal-signoff.md)
  §7), **or** it stays unpublished: then write `not applicable: Article not published at launch`
  (`npm run check:launch` prints a note while it is unpublished). Date: ____ · Status: ____

## Sources and research freshness (NFR-C1, NFR-C5, NFR-C6)

Re-read each by its due date ([`go-live.md`](go-live.md) F4, F5, C9). Fix any change that affects
attribution, permitted use or storage before launch.

- [ ] **Research report 2, the third-party rate aggregator note** (source [6] of
  `_bmad-output/planning-artifacts/research/technical-foreign-community-currencies-for-try-sit-2026-11-30/research.md`),
  **due 2026-12-30.** Changes found: ____ · Date: ____ · Status: ____
- [ ] **EVDS terms of use** (docId=18), **due 2027-01-09**; `termsCheckedOn` updated in
  `src/lib/sources.ts`. Changes found: ____ · Date: ____ · Status: ____
- [ ] **KVKK cookie guide** (already stale; re-read before launch). Changes found: ____ · Date: ____ ·
  Status: ____
- [ ] **JOD, BHD and OMR pegs re-verified** against their central banks, `verifiedOn` updated in
  `src/lib/currencies.ts` (a changed value goes through a PR). `npm run check:launch` lists a peg with
  no `verifiedOn`. Dates: JOD ____ · BHD ____ · OMR ____ · Status: ____
- [ ] **No unlicensed rate source in `pipeline/`** (NFR-C1): `npm run lint` passes (rule 4 in
  `scripts/lint.mjs`) and `pipeline/config.ts` names only the EVDS and ECB addresses. Date: ____ ·
  Status: ____

## Pipeline and rollback (NFR-2, AD-12, NFR-5)

- [ ] **The last 5 working days refreshed and deployed on time.** `git pull`, then
  `npm run check:pipeline-week` exits 0 (each TCMB publishing day has a TCMB EVDS Rate committed by
  the bot by 17:30 Istanbul), and each day's Data refresh `deploy` job finished by 17:30
  ([`go-live.md`](go-live.md) F6). Days covered: ____ to ____ · Date: ____ · Status: ____
- [ ] **Rollback rehearsal.** Deploy dispatched with the previous good SHA, the old version confirmed
  live, then `main` deployed again ([`go-live.md`](go-live.md) F7). Rolled back to (short SHA): ____ ·
  Date: ____ · Status: ____
- [ ] **Every service is still on a free plan** (GitHub, Cloudflare, Umami Cloud, EVDS); the domain
  fee is the only running cost. Date: ____ · Status: ____

## Go-live review (Story 8.11)

Before the deploy ([`go-live.md`](go-live.md) phase G):

- [ ] **`MARKER_ALERTS_FROM` set to the launch date** in `pipeline/config.ts`. Date set: ____ ·
  Status: ____
- [ ] **Final flags.** `site.config.ts` shows `ads: false`, `donations: false`, and
  `locales.enabled`: ____ (each language with its UI file and content Language-Reviewed). Date: ____ ·
  Status: ____
- [ ] **NFR-L1 to NFR-L8 each `done` or `not applicable` with a reason, with a date and evidence, and
  no item `blocked`;** the SEO (8.5), performance (8.6), automated accessibility (8.7), manual
  accessibility (8.8) and content (8.9) audits are marked passed. Date: ____ · Status: ____

On go-live day ([`go-live.md`](go-live.md) phase H):

- [ ] **Deploy `main` to production.** *(at or after go-live)* Deploy run green. SHA: ____ ·
  Date: ____ · Status: ____
- [ ] **Production smoke run passes.** *(at or after go-live)*
  `SMOKE_BASE_URL=https://<domain> npm run smoke:prod` (`tests/smoke/production.spec.ts`): every
  template in every enabled locale; the Converter converts USD/TRY with Rate Date and Data Source;
  a History Chart draws; an Event Summary opens; the Disclaimer is last on every page; zero cookies;
  the Umami pageview is accepted. If it fails: roll back by the rehearsed path and postpone.
  Date: ____ · Status: ____
- [ ] **Sitemap submitted** to Google Search Console and Bing Webmaster Tools. *(at or after go-live)*
  Date: ____ · Status: ____
- [ ] **Public launch date.** *(at or after go-live)* Date: ____
