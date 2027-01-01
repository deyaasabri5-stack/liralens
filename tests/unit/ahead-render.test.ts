import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CALENDARS } from "../../src/lib/calendars";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

// Story 4.3: src/pages/[lang]/ahead.astro rendered with astro:content mocked and a temporary calendar
// (LL_DATA_DIR): the D1 gate (no page and no nav tab while every future note is a draft) and the
// empty state (no future entry: the sentence and both official calendars). The rows themselves are
// checked on the fixture build (tests/e2e/ahead.spec.ts). Story 4.4: the rows branch also carries the
// empty state, hidden, for the client filter to reveal.

type Flags = { factChecked: boolean; languageReviewed: boolean };
const OK: Flags = { factChecked: true, languageReviewed: true };
const DRAFT: Flags = { factChecked: false, languageReviewed: false };

const store = vi.hoisted(() => ({ noteFlags: { factChecked: false, languageReviewed: false } }));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") return [{ id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } }];
    if (name === "fixedMeta") return [{ id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } }];
    if (name === "upcoming") {
      return [{ id: "tcmb-decision-2026-12-10/en", data: { title: "Note", ...store.noteFlags }, body: "x", rendered: { html: "<p>Note body.</p>" } }];
    }
    if (name === "upcomingMeta") {
      return [
        {
          id: "tcmb-decision-2026-12-10",
          data: { sources: [{ id: "official", kind: "official", title: "Official", url: "https://www.tcmb.gov.tr/x", accessed: "2026-11-01" }] },
        },
      ];
    }
    return [];
  },
}));

const { default: Ahead, getStaticPaths } = await import("../../src/pages/[lang]/ahead.astro");
const { default: NavBar } = await import("../../src/components/NavBar.astro");
const { resetUpcomingCache } = await import("../../src/lib/content/upcoming-load");

const ENTRY = { id: "tcmb-decision-2026-12-10", type: "tcmb-decision", date: "2026-12-10", officialUrl: CALENDARS["tcmb-decision"].calendarUrl };

let container: AstroContainer;
let dir: string;
const writeCalendar = (entries: unknown[]) => {
  mkdirSync(join(dir, "calendar"), { recursive: true });
  writeFileSync(join(dir, "calendar", "events.json"), JSON.stringify(entries));
};

beforeAll(async () => {
  container = await AstroContainer.create();
});

beforeEach(() => {
  resetUpcomingCache();
  dir = mkdtempSync(join(tmpdir(), "ll-ahead-"));
  vi.stubEnv("LL_DATA_DIR", dir);
  vi.stubEnv("LL_BUILD_NOW", "2026-11-30T09:00:00+03:00");
  store.noteFlags = DRAFT;
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const navHtml = (lang: "tr" | "en") => container.renderToString(NavBar, { props: { lang } });

describe("What's Ahead page gate (D1)", () => {
  it("builds no page and shows no Ahead tab while every future note is a draft", async () => {
    writeCalendar([ENTRY]);
    expect(await getStaticPaths()).toEqual([]);
    expect(await navHtml("en")).not.toContain("/en/ahead/");
  });

  it("builds TR and EN and shows the tab once one note is published", async () => {
    writeCalendar([ENTRY]);
    store.noteFlags = OK;
    const paths = await getStaticPaths();
    expect(paths.map((p) => p.params.lang)).toEqual(["tr", "en"]);
    expect(paths.find((p) => p.params.lang === "tr")!.props.page.rows[0]).toMatchObject({ shownLang: "en", fallback: true });
    expect(await navHtml("tr")).toContain('href="/tr/ahead/"');
    expect(await navHtml("en")).toContain(">Ahead<");
  });
});

describe("What's Ahead empty state", () => {
  it("with no future entry: the page, the sentence and both official calendars (new tab)", async () => {
    writeCalendar([{ ...ENTRY, id: "tcmb-decision-2026-11-19", date: "2026-11-19" }]);
    const paths = await getStaticPaths();
    expect(paths.map((p) => p.params.lang)).toEqual(["tr", "en"]);
    const en = paths.find((p) => p.params.lang === "en")!;
    expect(en.props.page).toEqual({ rows: [], noFutureEntries: true });
    const html = await container.renderToString(Ahead, { props: en.props, params: { lang: "en" }, request: new Request("http://localhost/en/ahead/") });
    expect(html).toContain("<h1>What&#39;s Ahead</h1>");
    expect(html).toContain("<title>What&#39;s Ahead · Lira Lens</title>");
    expect(html).toContain("The next dates haven&#39;t been announced yet");
    expect(html).not.toContain("data-upcoming-row");
    for (const c of Object.values(CALENDARS)) {
      expect(html).toContain(`href="${c.calendarUrl}" target="_blank" rel="noopener"`);
    }
    expect(html).toContain("Source: TCMB calendar");
    expect(html).toContain("Source: TÜİK release calendar");
    expect(html.match(/\(opens in a new tab\)/g)).toHaveLength(2);
    // The Ahead tab is current on its own page.
    expect(html).toMatch(/<a class="nav-bar__link" href="\/en\/ahead\/" aria-current="page">/);
  });

  it("with an empty calendar, in Turkish", async () => {
    writeCalendar([]);
    const tr = (await getStaticPaths()).find((p) => p.params.lang === "tr")!;
    const html = await container.renderToString(Ahead, { props: tr.props, params: { lang: "tr" }, request: new Request("http://localhost/tr/ahead/") });
    expect(html).toContain("Sonraki tarihler henüz duyurulmadı");
    expect(html).toContain("Kaynak: TCMB takvimi");
  });

  it("the build-time empty state is visible (not hidden)", async () => {
    writeCalendar([]);
    const en = (await getStaticPaths()).find((p) => p.params.lang === "en")!;
    const html = await container.renderToString(Ahead, { props: en.props, params: { lang: "en" }, request: new Request("http://localhost/en/ahead/") });
    expect(html).toMatch(/<div class="ahead-empty" data-ahead-empty>/);
    expect(html).not.toContain("data-upcoming-list");
  });
});

describe("What's Ahead rows branch (Story 4.4)", () => {
  it("also renders the empty state, hidden, after the list, for the client filter to reveal", async () => {
    writeCalendar([ENTRY]);
    store.noteFlags = OK;
    const en = (await getStaticPaths()).find((p) => p.params.lang === "en")!;
    const html = await container.renderToString(Ahead, { props: en.props, params: { lang: "en" }, request: new Request("http://localhost/en/ahead/") });
    expect(html).toContain("data-upcoming-row");
    expect(html).toMatch(/<div class="ahead-empty" data-ahead-empty hidden>/);
    expect(html.indexOf("data-upcoming-list")).toBeLessThan(html.indexOf("data-ahead-empty"));
    expect(html).toContain("The next dates haven&#39;t been announced yet");
    for (const [type, c] of Object.entries(CALENDARS)) {
      expect(html).toContain(`href="${c.calendarUrl}" target="_blank" rel="noopener" data-calendar-link="${type}"`);
    }
  });
});
