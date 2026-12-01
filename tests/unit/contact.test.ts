import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";
import { contactPlaceholderFields, contactSchema, mailtoHref, parseContact, siteContact } from "../../src/lib/contact";

// Story 3.1: the contact details in site.config.ts (Law 5651 Art. 3).

const REAL = {
  name: "Ad Soyad",
  residence: "Ankara, Türkiye",
  email: "iletisim@lira-lens.com.tr",
  phone: "+90 312 000 00 00",
  hosting: { name: "Cloudflare, Inc.", address: "101 Townsend St, San Francisco, CA 94107, USA" },
};

describe("contactSchema / parseContact()", () => {
  it("accepts complete details", () => {
    expect(parseContact(REAL)).toEqual(REAL);
  });

  it("fails on an empty or blank field, naming it", () => {
    expect(() => parseContact({ ...REAL, phone: "" })).toThrow(/contact\.phone: must not be empty/);
    expect(() => parseContact({ ...REAL, hosting: { ...REAL.hosting, address: "   " } })).toThrow(
      /contact\.hosting\.address: must not be empty/,
    );
  });

  it('fails on "TODO" in any case, naming the field', () => {
    expect(() => parseContact({ ...REAL, name: "TODO" })).toThrow(/contact\.name: must not contain "TODO"/);
    expect(() => parseContact({ ...REAL, residence: "todo: city" })).toThrow(/contact\.residence/);
    expect(() => parseContact({ ...REAL, hosting: { ...REAL.hosting, name: "ToDo" } })).toThrow(/contact\.hosting\.name/);
    expect(() => parseContact({ ...REAL, phone: "+90 TODO." })).toThrow(/contact\.phone/);
  });

  it('accepts real values that only contain the letters "todo" inside a word', () => {
    const todorovic = { ...REAL, name: "Ana Todorović", residence: "Todoroğlu Sk., İzmir" };
    expect(parseContact(todorovic)).toEqual(todorovic);
  });

  it("fails on a missing field, an unknown key or a malformed e-mail", () => {
    const { phone: _phone, ...noPhone } = REAL;
    expect(contactSchema.safeParse(noPhone).success).toBe(false);
    expect(contactSchema.safeParse({ ...REAL, fax: "x" }).success).toBe(false);
    expect(() => parseContact({ ...REAL, email: "not an address" })).toThrow(/contact\.email: must be an e-mail address/);
  });
});

describe("contactPlaceholderFields()", () => {
  it("lists [PLACEHOLDER] values in any field", () => {
    expect(contactPlaceholderFields(REAL)).toEqual([]);
    expect(
      contactPlaceholderFields({ ...REAL, name: "[PLACEHOLDER] Name", phone: "[placeholder]", hosting: { ...REAL.hosting, address: "[PLACEHOLDER]" } }),
    ).toEqual(["contact.name", "contact.phone", "contact.hosting.address"]);
  });

  it("flags an e-mail on a reserved domain (.invalid, .test, .example, .localhost, example.com/net/org)", () => {
    for (const email of [
      "a@placeholder.invalid",
      "a@site.test",
      "a@x.example",
      "a@box.localhost",
      "a@example.com",
      "a@mail.example.net",
      "a@EXAMPLE.ORG",
    ]) {
      expect(contactPlaceholderFields({ ...REAL, email }), email).toEqual(["contact.email"]);
    }
  });

  it("does not flag real domains that merely contain those words, nor other fields", () => {
    for (const email of ["a@invalid.com.tr", "a@test.org", "a@myexample.com", "a@example.com.tr", "a@examples.org"]) {
      expect(contactPlaceholderFields({ ...REAL, email }), email).toEqual([]);
    }
    expect(contactPlaceholderFields({ ...REAL, residence: "Lab.invalid street" })).toEqual([]);
  });
});

describe("the site.config.ts contact", () => {
  it("is valid (the build would fail otherwise) and parses to the configured values", () => {
    const contact = siteContact();
    expect(contact).toEqual(siteConfig.contact);
    // Placeholders (D1) are allowed until launch; whatever is flagged must be a configured field.
    for (const field of contactPlaceholderFields(contact)) expect(field).toMatch(/^contact\./);
  });

  it("builds a mailto: link", () => {
    expect(mailtoHref(" a@b.example ")).toBe("mailto:a@b.example");
  });
});
