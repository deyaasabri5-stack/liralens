/**
 * The owner's contact details (Story 3.1, Law 5651 Art. 3): one `contact` object in site.config.ts,
 * read by About & İletişim (#contact), the footer and later Privacy and `reportErrorHref`.
 * `contactSchema` fails the build on an empty field or one containing the word "TODO" (any case,
 * whole word: "Todorović" is fine). Marked placeholders (`[PLACEHOLDER]` in any field, or an e-mail
 * on a reserved domain such as `.invalid` or example.com) pass the build with a warning
 * (scripts/check-dist.mjs) and fail the launch gate `npm run check:launch` (scripts/check-launch.ts).
 * Node-safe: imported by the plain-Node scripts, so every import names its file extension.
 */
import { z } from "astro/zod";
import { siteConfig } from "../../site.config.ts";

/** A required text field: not empty after trimming, and no "TODO" word left in it. */
const field = z
  .string()
  .refine((v) => v.trim() !== "", { message: "must not be empty" })
  .refine((v) => !/\bTODO\b/i.test(v), { message: 'must not contain "TODO"' });

/** A plain address shape check (one @, a dot in the domain, no spaces); not a deliverability test. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const contactSchema = z
  .object({
    name: field,
    residence: field,
    email: field.refine((v) => EMAIL.test(v.trim()), { message: "must be an e-mail address" }),
    phone: field,
    hosting: z.object({ name: field, address: field }).strict(),
  })
  .strict();

export type Contact = z.infer<typeof contactSchema>;

/** `raw` as a Contact; throws, naming every bad field (`contact.email: …`), when it is invalid. */
export function parseContact(raw: unknown): Contact {
  const result = contactSchema.safeParse(raw);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `contact.${i.path.map(String).join(".")}: ${i.message}`);
  throw new Error(`site.config.ts contact is invalid:\n  ${problems.join("\n  ")}`);
}

/** The validated contact details from site.config.ts (throws, failing the build, when invalid). */
export function siteContact(): Contact {
  return parseContact(siteConfig.contact);
}

const PLACEHOLDER = /\[placeholder\]/i;
/**
 * An e-mail domain reserved for documentation and tests (RFC 2606, RFC 6761): `.invalid`, `.test`,
 * `.example`, `.localhost` and example.com/net/org (and their subdomains), anchored to the end.
 */
const RESERVED_EMAIL_DOMAIN = /@(?:[^@\s]+\.)?(?:[^@\s.]+\.(?:invalid|test|example|localhost)|localhost|example\.(?:com|net|org))$/i;

/** The fields still holding a marked placeholder, as `contact.name`, `contact.hosting.address`, … */
export function contactPlaceholderFields(contact: Contact): string[] {
  const fields: [string, string][] = [
    ["contact.name", contact.name],
    ["contact.residence", contact.residence],
    ["contact.email", contact.email],
    ["contact.phone", contact.phone],
    ["contact.hosting.name", contact.hosting.name],
    ["contact.hosting.address", contact.hosting.address],
  ];
  return fields
    .filter(([key, value]) => PLACEHOLDER.test(value) || (key === "contact.email" && RESERVED_EMAIL_DOMAIN.test(value.trim())))
    .map(([key]) => key);
}

/** `mailto:{email}` for an e-mail link. */
export function mailtoHref(email: string): string {
  return `mailto:${email.trim()}`;
}
