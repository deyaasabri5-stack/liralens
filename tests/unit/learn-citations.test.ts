import { describe, expect, it } from "vitest";
import { checkCitations, checkNoH1, checkPageLinks, checkRawLinks, checkUnusedSources, linkedEventIds } from "../../src/lib/content/learn-checks";
import { EVENT_PAGE_LINK_PREFIX, escapeHtml, eventIdOfPageLink, LEARN_PAGE_LINKS, renderCitations, renderPageLinks } from "../../src/lib/learn-citations";

// Story 6.1: the inline citation rewrite and the pure body checks of a Learn Article.

const SOURCES = [
  { id: "a", url: "https://example.org/a" },
  { id: "q", url: 'https://example.org/q?x=1&y="2"<' },
];

describe("renderCitations", () => {
  it("turns a #src- link into a new-tab link to the source, with ↗ and the hidden text", () => {
    expect(renderCitations('<p>Rates <a href="#src-a">rose</a>.</p>', SOURCES, "opens in a new tab")).toBe(
      '<p>Rates <a href="https://example.org/a" target="_blank" rel="noopener noreferrer" class="cite">rose' +
        '<span aria-hidden="true" class="cite__mark">↗</span><span class="visually-hidden"> (opens in a new tab)</span></a>.</p>',
    );
  });

  it("escapes the URL and the label, keeps the claim's own HTML", () => {
    const out = renderCitations('<a href="#src-q"><em>claim</em></a>', SOURCES, 'a <b> & "c"');
    expect(out).toContain('href="https://example.org/q?x=1&#38;y=&#34;2&#34;&#60;"');
    expect(out).toContain("<em>claim</em><span");
    expect(out).toContain('<span class="visually-hidden"> (a &#60;b&#62; &#38; &#34;c&#34;)</span>');
  });

  it("leaves an unknown id and other links untouched; rewrites every citation", () => {
    const html = '<a href="#src-nope">x</a> <a href="#other">y</a> <a href="#src-a">1</a> <a href="#src-a">2</a>';
    const out = renderCitations(html, SOURCES, "t");
    expect(out).toContain('<a href="#src-nope">x</a>');
    expect(out).toContain('<a href="#other">y</a>');
    expect(out.match(/class="cite"/g)).toHaveLength(2);
  });

  it("rewrites a citation with a title attribute (Markdown [claim](#src-a \"t\")), dropping the title", () => {
    const out = renderCitations('<a href="#src-a" title="t">claim</a>', SOURCES, "t");
    expect(out).toContain('<a href="https://example.org/a" target="_blank" rel="noopener noreferrer" class="cite">claim<span');
    expect(out).not.toContain("#src-");
  });

  it("escapeHtml escapes the five special characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&#38;&#60;&#62;&#34;&#39;");
  });
});

describe("Learn body checks", () => {
  const meta = { sources: [{ id: "a" }, { id: "b" }] };

  it("checkUnusedSources names every source the body never cites", () => {
    expect(checkUnusedSources("x [c](#src-a) [d](#src-b)", meta)).toEqual([]);
    expect(checkUnusedSources("x [c](#src-a)", meta)).toEqual([
      'source "b": listed in meta.yaml but never cited in this language ([claim](#src-b))',
    ]);
  });

  it("counts reference-style citations as cited and checks their ids", () => {
    const body = "x [c][r1] [d][r2]\n\n[r1]: #src-a\n  [r2]: <#src-b>\n";
    expect(checkUnusedSources(body, meta)).toEqual([]);
    expect(checkCitations(body, meta)).toEqual([]);
    expect(checkCitations("[c][r]\n\n[r]: #src-nope\n", meta)).toEqual(['citation (#src-nope): "nope" is not a listed source id']);
    expect(checkCitations("x [c](#src-nope)", meta)).toEqual(['citation (#src-nope): "nope" is not a listed source id']);
  });

  it.each([
    ["see www.a.example/p today", "www.a.example/p"],
    ["write to someone@a.example now", "someone@a.example"],
    ['<a href="//a.example/p">x</a>', "//a.example/p"],
    ["[x](javascript:alert(1))", "javascript:alert(1"],
    ["[x](data:text/html,hi)", "data:text/html,hi"],
    ["[x](tel:+900000)", "tel:+900000"],
    ["[x](ftp://a.example/f)", "ftp://a.example/f"],
    ["<tel:+900000>", "tel:+900000"],
    ['<a href="javascript:void(0)">x</a>', "javascript:void(0)"],
    ["[x](https://a.example/p)", "https://a.example/p"],
    ["see http://a.example now", "http://a.example"],
    ["<https://a.example>", "https://a.example"],
    ["[m](mailto:x@a.example)", "mailto:x@a.example"],
    ["[r](//a.example/p)", "//a.example/p"],
    ["<a href=\"https://a.example\">x</a>", "https://a.example"],
  ])("checkRawLinks flags %s", (body, link) => {
    expect(checkRawLinks(body)).toEqual([`raw external link "${link}": cite a source with [claim](#src-{id}) instead`]);
  });

  it("checkRawLinks allows citations and plain text", () => {
    expect(checkRawLinks("A claim ([c](#src-a)). Prices: 5/10. Source data: TÜİK; tel: none.")).toEqual([]);
  });

  it("checkNoH1 flags ATX, setext and HTML h1, not h2", () => {
    expect(checkNoH1("## Section\n\nText")).toEqual([]);
    expect(checkNoH1("#hashtag-like text")).toEqual([]);
    expect(checkNoH1("Intro\n\n# Title")).toHaveLength(1);
    expect(checkNoH1("Title\n===")).toHaveLength(1);
    expect(checkNoH1("<h1>T</h1>")).toHaveLength(1);
    expect(checkNoH1("Intro\n\n---")).toEqual([]);
    // With the frontmatter's line count, the error names the file line.
    expect(checkNoH1("\n# Title", 7)[0]).toMatch(/^line 9: /);
  });
});

// Story 6.3: site links `[text](#page-{key})`.
describe("renderPageLinks", () => {
  const HREFS = {
    "outlook-usd-try": "/en/outlook/usd/",
    sources: "/en/sources/",
    "events-tcmb-decision": "/en/events/?type=tcmb-decision",
    ahead: "/en/ahead/",
    "currency-usd": "/en/currency/usd/",
    events: { "2023-06-fixture-rate-decision": "/en/events/2023-06-fixture-rate-decision/" },
  };

  it("knows exactly the Outlook, Sources, TCMB-decision Events, What's Ahead and USD Currency keys", () => {
    expect(LEARN_PAGE_LINKS).toEqual(["outlook-usd-try", "sources", "events-tcmb-decision", "ahead", "currency-usd"]);
  });

  it("no fixed key starts with the Event prefix, so none is shadowed by the event- family (Story 6.7)", () => {
    for (const key of LEARN_PAGE_LINKS) expect(key.startsWith(EVENT_PAGE_LINK_PREFIX), key).toBe(false);
  });

  it("resolves the USD Currency key to a same-tab link (Story 6.7)", () => {
    expect(renderPageLinks('<a href="#page-currency-usd">USD/TRY page</a>', HREFS)).toBe('<a href="/en/currency/usd/">USD/TRY page</a>');
  });

  it("resolves an Event key while the Event resolves; otherwise unwraps it to text (Story 6.7)", () => {
    const html = '<a href="#page-event-2023-06-fixture-rate-decision">the decision</a> and <a href="#page-event-2018-08-currency-crisis">the crisis</a>';
    expect(renderPageLinks(html, HREFS)).toBe('<a href="/en/events/2023-06-fixture-rate-decision/">the decision</a> and the crisis');
    // No events map at all: every Event link is plain text.
    const { events: _events, ...noEvents } = HREFS;
    expect(renderPageLinks(html, noEvents)).toBe("the decision and the crisis");
    // An inherited property name is not an Event.
    expect(renderPageLinks('<a href="#page-event-constructor">c</a>', HREFS)).toBe("c");
    // A non-kebab Event id is not a known key: left untouched (the page then fails the build).
    expect(renderPageLinks('<a href="#page-event-Bad_Id">b</a>', HREFS)).toBe('<a href="#page-event-Bad_Id">b</a>');
  });

  it("resolves the Events and Ahead keys (Story 6.6); an unbuilt Ahead page unwraps to text", () => {
    const html = '<a href="#page-events-tcmb-decision">past decisions</a> and <a href="#page-ahead">What&#39;s Ahead</a>';
    expect(renderPageLinks(html, HREFS)).toBe('<a href="/en/events/?type=tcmb-decision">past decisions</a> and <a href="/en/ahead/">What&#39;s Ahead</a>');
    expect(renderPageLinks(html, { ...HREFS, ahead: null })).toBe('<a href="/en/events/?type=tcmb-decision">past decisions</a> and What&#39;s Ahead');
  });

  it("resolves a known key to a same-tab link, with no ↗ and no target", () => {
    expect(renderPageLinks('<p>See <a href="#page-sources">Sources &amp; Method</a>.</p>', HREFS)).toBe(
      '<p>See <a href="/en/sources/">Sources &amp; Method</a>.</p>',
    );
    const out = renderPageLinks('<a href="#page-outlook-usd-try" title="t"><em>Outlook</em></a>', HREFS);
    expect(out).toBe('<a href="/en/outlook/usd/"><em>Outlook</em></a>');
    expect(out).not.toContain("target");
    expect(out).not.toContain("↗");
  });

  it("unwraps a link whose target is not built to its plain text", () => {
    expect(renderPageLinks('<p>The <a href="#page-outlook-usd-try">USD/TRY Outlook</a> shows</p>', { ...HREFS, "outlook-usd-try": null })).toBe(
      "<p>The USD/TRY Outlook shows</p>",
    );
  });

  it("leaves an unknown key, citations and other links untouched; rewrites every page link", () => {
    const html = '<a href="#page-nope">x</a> <a href="#src-a">y</a> <a href="#other">z</a> <a href="#page-sources">1</a> <a href="#page-sources">2</a>';
    const out = renderPageLinks(html, HREFS);
    expect(out).toContain('<a href="#page-nope">x</a>');
    expect(out).toContain('<a href="#src-a">y</a>');
    expect(out).toContain('<a href="#other">z</a>');
    expect(out.match(/href="\/en\/sources\/"/g)).toHaveLength(2);
  });

  it("escapes the href", () => {
    expect(renderPageLinks('<a href="#page-sources">s</a>', { ...HREFS, sources: '/x?a=1&b="2"<' })).toBe(
      '<a href="/x?a=1&#38;b=&#34;2&#34;&#60;">s</a>',
    );
  });
});

describe("checkPageLinks", () => {
  it("accepts known keys (inline, reference and HTML) and plain text", () => {
    const body = "See [the Outlook](#page-outlook-usd-try), [m][r] and <a href=\"#page-sources\">s</a>.\n\n[r]: #page-sources\n";
    expect(checkPageLinks(body)).toEqual([]);
    expect(checkPageLinks("No links, a ratio 1/2 and a path-like word a/b.")).toEqual([]);
  });

  it("names an unknown key, inline and in a reference definition", () => {
    expect(checkPageLinks("[x](#page-nope)")).toEqual(['page link (#page-nope): "nope" is not a known page (outlook-usd-try, sources, events-tcmb-decision, ahead, currency-usd, event-{id})']);
    expect(checkPageLinks("[x][r]\n\n[r]: <#page-home>\n")).toEqual(['page link (#page-home): "home" is not a known page (outlook-usd-try, sources, events-tcmb-decision, ahead, currency-usd, event-{id})']);
  });

  it("names a site link written by hand", () => {
    expect(checkPageLinks("[x](/en/outlook/usd/)")).toEqual(['site link "/en/outlook/usd/" written by hand: use [text](#page-{key}) (outlook-usd-try, sources, events-tcmb-decision, ahead, currency-usd, event-{id})']);
    expect(checkPageLinks('<a href="/tr/sources/">s</a>')[0]).toContain('site link "/tr/sources/"');
    expect(checkPageLinks("[x][r]\n\n[r]: /en/\n")[0]).toContain('site link "/en/"');
    // Protocol-relative and other external links are raw external links (checkRawLinks), not reported twice.
    expect(checkPageLinks("[x](//example.org/a)")).toEqual([]);
    expect(checkPageLinks("[x](https://example.org/a) <a href=\"mailto:a@b.c\">m</a>")).toEqual([]);
  });

  it("names relative site links, other anchors and empty targets, any href case", () => {
    const cases: [string, string][] = [
      ["[x](../sources/)", "../sources/"],
      ["[x](en/outlook/usd/)", "en/outlook/usd/"],
      ["[x](sources)", "sources"],
      ["[x](#other)", "#other"],
      ["[x]()", ""],
      ['<a href="../sources/">s</a>', "../sources/"],
      ['<a HREF = "#other">s</a>', "#other"],
      ["[x][r]\n\n[r]: sources\n", "sources"],
    ];
    for (const [body, link] of cases) expect(checkPageLinks(body), body).toEqual([`site link "${link}" written by hand: use [text](#page-{key}) (outlook-usd-try, sources, events-tcmb-decision, ahead, currency-usd, event-{id})`]);
    expect(checkPageLinks('<a HREF="#page-nope">x</a>')).toEqual(['page link (#page-nope): "nope" is not a known page (outlook-usd-try, sources, events-tcmb-decision, ahead, currency-usd, event-{id})']);
    // Citations and footnote definitions are not site links.
    expect(checkPageLinks('[c](#src-a) <a href="#src-b">d</a>\n\n[^1]: A footnote.\n')).toEqual([]);
  });

  it("accepts the USD Currency key and an Event key for any kebab-case id (Story 6.7)", () => {
    expect(checkPageLinks("[u](#page-currency-usd) [e](#page-event-2018-08-currency-crisis) [n](#page-event-nope)")).toEqual([]);
    expect(checkPageLinks("[e](#page-event-Bad_Id)")).toEqual(['page link (#page-event-Bad_Id): "event-Bad_Id" is not a known page (outlook-usd-try, sources, events-tcmb-decision, ahead, currency-usd, event-{id})']);
    expect(checkPageLinks("[e](#page-event-)")[0]).toContain('"event-" is not a known page');
  });

  it("page links do not trip the citation checks", () => {
    const body = "[c](#src-a) [d](#src-b) [o](#page-outlook-usd-try) [s][r]\n\n[r]: #page-sources\n";
    const meta = { sources: [{ id: "a" }, { id: "b" }] };
    expect(checkCitations(body, meta)).toEqual([]);
    expect(checkUnusedSources(body, meta)).toEqual([]);
    expect(checkRawLinks(body)).toEqual([]);
  });
});

// Story 6.7: the Event ids a body links to.
describe("linkedEventIds", () => {
  it("lists each kebab-case Event id once, inline, reference and HTML, in order of first link", () => {
    const body =
      "[a](#page-event-2021-11-tcmb-rate-cut) [b](#page-event-2018-08-currency-crisis) [c][r] <a href=\"#page-event-2021-11-tcmb-rate-cut\">d</a>\n\n[r]: #page-event-x\n";
    expect(linkedEventIds(body)).toEqual(["2021-11-tcmb-rate-cut", "2018-08-currency-crisis", "x"]);
  });

  it("ignores other page links, citations and non-kebab ids", () => {
    expect(linkedEventIds("[s](#page-sources) [t](#page-events-tcmb-decision) [c](#src-a) [u](#page-currency-usd) [b](#page-event-Bad_Id)")).toEqual([]);
  });

  it("eventIdOfPageLink takes only the event- family", () => {
    expect(eventIdOfPageLink("event-2018-08-currency-crisis")).toBe("2018-08-currency-crisis");
    expect(eventIdOfPageLink("events-tcmb-decision")).toBeNull();
    expect(eventIdOfPageLink("event-")).toBeNull();
    expect(eventIdOfPageLink("event-../x")).toBeNull();
  });
});
