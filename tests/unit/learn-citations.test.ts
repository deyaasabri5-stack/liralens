import { describe, expect, it } from "vitest";
import { checkCitations, checkNoH1, checkRawLinks, checkUnusedSources } from "../../src/lib/content/learn-checks";
import { escapeHtml, renderCitations } from "../../src/lib/learn-citations";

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
