import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { addStyles } from "./add-styles";

// Story 3.8 (FR-40, FR-11): dated "Corrected on…" notes directly under the Event Summary title, newest
// first, on the standalone Event page and in the Event sheet (phone) and side panel (wide screen).
// Runs against the fixture build: tests/fixtures/site-events/events/2023-06-fixture-rate-decision has
// two corrections (2026-10-12, 2026-11-20; the build clock LL_BUILD_NOW is 2026-11-30).

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

const NORMAL = "2023-06-fixture-rate-decision";
const UNCLEAR = "2024-08-fixture-unclear-move";

const CASES = [
  {
    lang: "en",
    title: "Fixture: the central bank raises its policy rate",
    notes: [
      "Corrected on 20 Nov 2026: A source link pointed to the wrong page; it is fixed.",
      "Corrected on 12 Oct 2026: The decision date was wrong; it now reads 22 June.",
    ],
  },
  {
    lang: "tr",
    title: "Test verisi: Merkez bankası politika faizini artırdı",
    notes: [
      "20 Kasım 2026 tarihinde düzeltildi: Bir kaynak bağlantısı yanlış sayfaya gidiyordu; düzeltildi.",
      "12 Ekim 2026 tarihinde düzeltildi: Karar tarihi yanlıştı; artık 22 Haziran yazıyor.",
    ],
  },
] as const;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/** The notes inside `scope`: directly after the Event title, exact text, newest first, secondary colour. */
async function expectNotes(scope: Locator, c: (typeof CASES)[number]) {
  const list = scope.locator("[data-correction-notes]");
  await expect(list).toHaveCount(1);
  await expect(list).toHaveAttribute("lang", c.lang);
  await expect(list.locator("li")).toHaveText([...c.notes]);
  expect(await list.evaluate((el) => el.previousElementSibling?.classList.contains("event-summary__title"))).toBe(true);
  expect(await list.evaluate((el) => el.closest("[data-event-summary]") !== null)).toBe(true);
  // Secondary text colour, the same token as the Event date above the title (never a warning colour).
  const [noteColor, dateColor] = await list.evaluate((el) => [
    getComputedStyle(el).color,
    getComputedStyle(el.closest("[data-event-summary]")!.querySelector(".event-summary__date")!).color,
  ]);
  expect(noteColor).toBe(dateColor);
}

const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('"Corrected on…" notes (fixture build)', () => {
  for (const c of CASES) {
    test(`/${c.lang}/events/${NORMAL}/: both notes under the title, newest first, axe light and dark`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/events/${NORMAL}/`));
      await expectNotes(page.locator("main"), c);
      await expectNoAxeViolations(page);
      await page.emulateMedia({ colorScheme: "dark" });
      await expectNotes(page.locator("main"), c);
      await expectNoAxeViolations(page);
    });

    test(`/${c.lang}/currency/usd/?event=: the Event sheet (phone) shows the notes`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 740 });
      await page.goto(fx(`/${c.lang}/currency/usd/?event=${NORMAL}`));
      const dialog = page.getByRole("dialog", { name: c.title });
      await expect(dialog).toBeVisible();
      await expectNotes(dialog, c);
      await expectNoAxeViolations(page);
    });

    test(`/${c.lang}/events/${UNCLEAR}/: an Event without corrections has no note element`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/events/${UNCLEAR}/`));
      await expect(page.locator("[data-event-summary]")).toHaveCount(1);
      await expect(page.locator("[data-correction-notes]")).toHaveCount(0);
    });
  }

  test("side panel (wide screen): the panel shows the notes", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(fx(`/en/currency/usd/?event=${NORMAL}`));
    await expectNotes(page.locator("[data-event-sheet]"), CASES[0]);
    await expectNoAxeViolations(page);
  });

  test("side panel (wide screen), TR: the panel shows the notes", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(fx(`/tr/currency/usd/?event=${NORMAL}`));
    await expectNotes(page.locator("[data-event-sheet]"), CASES[1]);
  });

  test("320px and 200% text: the notes wrap, no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(fx(`/tr/events/${NORMAL}/`));
    await expectNotes(page.locator("main"), CASES[1]);
    expect(await noSidewaysScroll(page)).toBe(true);
    await addStyles(page, "html { font-size: 200% !important; } :root { --type-caption-size: 24px !important; }");
    const list = page.locator("[data-correction-notes]");
    expect(await list.evaluate((el) => getComputedStyle(el).fontSize)).toBe("24px");
    expect(await noSidewaysScroll(page)).toBe(true);
    const box = (await list.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  });
});
