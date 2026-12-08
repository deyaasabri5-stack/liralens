import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TRACK_EVENTS } from "../../src/lib/track";

// Story 8.2: drift test. The Privacy page (TR and EN, the real drafts and the fixture copies) must
// describe exactly the events src/lib/track.ts can send: four, one phrase per event, in the same
// order as TRACK_EVENTS. Adding or removing an event without updating the privacy text fails here.

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

/** Per language: the bullet that lists the events, and one phrase per TRACK_EVENTS entry. */
const LANGS = {
  tr: {
    bullet: /^- dört olay: (.+)\.$/m,
    phrases: ["bir grafiğin görüntülenmesi", "bir olay özetinin açılması", "Görünüm sayfasının görüntülenmesi", "dilin değiştirilmesi"],
  },
  en: {
    bullet: /^- four events: (.+)\.$/m,
    phrases: ["viewing a chart", "opening an Event Summary", "viewing the Outlook", "switching the language"],
  },
} as const;

/** "a, b, c and d" / "a, b, c ve d" → the four items. */
const items = (list: string) => list.split(/, | and | ve /).map((s) => s.trim());

describe("Privacy text names exactly the four analytics events", () => {
  it("track.ts has exactly four events", () => {
    expect(TRACK_EVENTS.length).toBe(4);
  });

  for (const dir of ["src/content/pages/privacy", "tests/fixtures/site-pages/privacy"]) {
    for (const [lang, { bullet, phrases }] of Object.entries(LANGS)) {
      it(`${dir}/${lang}.md lists ${TRACK_EVENTS.length} events, one per TRACK_EVENTS entry`, () => {
        const text = read(`${dir}/${lang}.md`);
        const match = bullet.exec(text);
        expect(match, "the events bullet").not.toBeNull();
        const listed = items(match![1]!);
        expect(listed).toHaveLength(TRACK_EVENTS.length);
        expect(listed).toEqual(phrases);
        // Only one events bullet: no second list naming more events.
        expect(text.match(new RegExp(bullet.source, "gm"))).toHaveLength(1);
      });
    }
  }
});
