# Pre-launch checklist

The site may build and deploy to a preview while these items are open, but it must not launch until
each one is done. Epic 8 completes this list; each story that adds a launch blocker adds it here.

## Automated gate

Run `npm run check:launch` (scripts/check-launch.ts). It must exit 0. It exits 1, listing each
problem, when:

- **Contact details are placeholders.** A `contact` field in `site.config.ts` still holds a value
  marked `[PLACEHOLDER]`, or the e-mail is on a reserved domain (`.invalid`, `.test`, `.example`,
  `.localhost`, example.com/net/org). Law 5651 Art. 3 asks a content
  provider to publish its full name, place of residence, e-mail and phone, and the hosting provider,
  under an "İletişim" heading reachable from the homepage. Fill in the real details. The e-mail
  address must be one the owner reads, since official notices can be served by e-mail.
- **A trust page is not published.** A trust page (About & İletişim; later Privacy, Terms, Sources &
  Method) has no published text, native or through the translation fallback, for an enabled
  language. A language file publishes only once a human has set `factChecked: true` and
  `languageReviewed: true` in `src/content/pages/{id}/{lang}.md`. Agent-written drafts ship with both
  flags `false`.

`npm run build` prints the same problems as warnings (it does not fail on them).

`check:launch` is not yet run automatically: `npm run deploy` does not call it. Run it by hand before
the launch deploy; wiring it into the deploy step is an Epic 8 live-launch task.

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
