import { createServer, type IncomingMessage, type Server } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { USER_AGENT, checkLinks, collectExternalUrls, formatBlocked, formatBroken } from "../../scripts/check-external-links.ts";

// Story 8.9 (D4): the by-hand external link check, tested only against a local mock server on
// 127.0.0.1 (never the real internet).

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

describe("checkLinks() against a local mock server", () => {
  let server: Server;
  let base: string;
  let refused: string;
  const requests: { method: string; path: string; ua: string | undefined; headers: IncomingMessage["headers"] }[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      const path = req.url ?? "/";
      requests.push({ method: req.method ?? "", path, ua: req.headers["user-agent"], headers: req.headers });
      const redirect = (status: number, to: string) => res.writeHead(status, { location: to }).end();
      switch (path) {
        case "/ok":
          return res.writeHead(200).end("ok");
        case "/moved":
          return redirect(301, "/ok");
        case "/found-missing":
          return redirect(302, "/missing");
        case "/missing":
          return res.writeHead(404).end();
        case "/error":
          return res.writeHead(500).end();
        case "/head-405":
          return res.writeHead(req.method === "HEAD" ? 405 : 200).end();
        case "/head-403":
          return res.writeHead(req.method === "HEAD" ? 403 : 200).end();
        case "/head-501":
          return res.writeHead(req.method === "HEAD" ? 501 : 200).end();
        case "/forbidden":
          return res.writeHead(403).end();
        case "/unauthorized":
          return res.writeHead(401).end();
        case "/too-many":
          return res.writeHead(429).end();
        case "/slow":
          return; // never answers
        case "/loop-a":
          return redirect(302, "/loop-b");
        case "/loop-b":
          return redirect(302, "/loop-a");
        default: {
          const hop = /^\/chain-(\d+)$/.exec(path);
          if (hop) return redirect(302, `/chain-${Number(hop[1]) + 1}`);
          return res.writeHead(404).end();
        }
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    // A port nothing listens on: open a server, note its port, close it.
    const spare = createServer();
    await new Promise<void>((resolve) => spare.listen(0, "127.0.0.1", resolve));
    refused = `http://127.0.0.1:${(spare.address() as AddressInfo).port}/`;
    await new Promise<void>((resolve) => spare.close(() => resolve()));
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("passes 200, 301→200 and HEAD 405→GET 200; lists every other case as broken", async () => {
    const paths = ["/ok", "/moved", "/head-405", "/found-missing", "/missing", "/error", "/slow", "/loop-a", "/chain-0"];
    const urls = [...paths.map((p) => `${base}${p}`), refused];
    const results = await checkLinks(urls, { timeoutMs: 300, concurrency: 4 });
    const by = Object.fromEntries(results.map((r) => [r.url.replace(base, ""), r]));
    expect(by["/ok"]).toEqual({ url: `${base}/ok`, ok: true, status: 200 });
    expect(by["/moved"]).toMatchObject({ ok: true, status: 200 });
    expect(by["/head-405"]).toMatchObject({ ok: true, status: 200 });
    expect(by["/found-missing"]).toMatchObject({ ok: false, status: 404, reason: expect.stringContaining("HTTP 404 (after redirect to") });
    expect(by["/missing"]).toMatchObject({ ok: false, status: 404, reason: "HTTP 404" });
    expect(by["/error"]).toMatchObject({ ok: false, status: 500, reason: "HTTP 500" });
    expect(by["/slow"]).toMatchObject({ ok: false, reason: "timeout after 300 ms" });
    expect(by["/loop-a"]).toMatchObject({ ok: false, reason: expect.stringContaining("redirect loop") });
    expect(by["/chain-0"]).toMatchObject({ ok: false, reason: "more than 5 redirects" });
    expect(results.find((r) => r.url === refused)).toMatchObject({ ok: false, reason: expect.stringMatching(/ECONNREFUSED|fetch failed|refused/i) });
    expect(results.map((r) => r.url)).toEqual(urls);

    // HEAD first, GET only on the 405.
    expect(requests.filter((r) => r.path === "/head-405").map((r) => r.method)).toEqual(["HEAD", "GET"]);
    expect(requests.filter((r) => r.path === "/ok").every((r) => r.method === "HEAD")).toBe(true);
    // The chain stops after 5 followed hops: /chain-0 … /chain-5 are requested, /chain-6 never.
    expect(requests.some((r) => r.path === "/chain-5")).toBe(true);
    expect(requests.some((r) => r.path === "/chain-6")).toBe(false);
  });

  it("falls back to GET when HEAD answers 403 or 501", async () => {
    const results = await checkLinks([`${base}/head-403`, `${base}/head-501`], { timeoutMs: 1000 });
    expect(results).toEqual([
      { url: `${base}/head-403`, ok: true, status: 200 },
      { url: `${base}/head-501`, ok: true, status: 200 },
    ]);
    for (const path of ["/head-403", "/head-501"]) expect(requests.filter((r) => r.path === path).map((r) => r.method)).toEqual(["HEAD", "GET"]);
  });

  it("reports a final 401, 403 or 429 as blocked (listed apart), not broken", async () => {
    const urls = ["/forbidden", "/unauthorized", "/too-many", "/missing"].map((p) => `${base}${p}`);
    const results = await checkLinks(urls, { timeoutMs: 1000 });
    expect(results.slice(0, 3).map((r) => [r.ok, r.blocked, r.status])).toEqual([
      [false, true, 403],
      [false, true, 401],
      [false, true, 429],
    ]);
    expect(results[3]).toMatchObject({ ok: false, status: 404 });
    expect(results[3]?.blocked).toBeUndefined();
    // A 403 on HEAD is retried with GET before it counts as blocked.
    expect(requests.filter((r) => r.path === "/forbidden").map((r) => r.method)).toEqual(["HEAD", "GET"]);
    const uses = urls.map((url) => ({ url, usedIn: ["x"] }));
    expect(formatBroken(results, uses)).toEqual([`  - ${base}/missing: HTTP 404; used in: x`]);
    expect(formatBlocked(results, uses)).toEqual([
      `  - ${base}/forbidden: HTTP 403; used in: x`,
      `  - ${base}/unauthorized: HTTP 401; used in: x`,
      `  - ${base}/too-many: HTTP 429; used in: x`,
    ]);
  });

  it("sends only the generic User-Agent and no personal data on every request", () => {
    expect(USER_AGENT).toBe("LiraLens-LinkCheck/1.0");
    expect(requests.length).toBeGreaterThan(0);
    for (const r of requests) {
      expect(r.ua).toBe(USER_AGENT);
      expect(r.headers.from).toBeUndefined();
      expect(r.headers.cookie).toBeUndefined();
      // Only transport headers plus our two: no e-mail, name or URL of a person anywhere.
      expect(JSON.stringify(r.headers)).not.toContain("@");
      expect(r.headers.referer).toBeUndefined();
    }
  });

  it("formatBroken() lists URL, reason and where used", () => {
    const lines = formatBroken(
      [
        { url: "https://a.example/", ok: true, status: 200 },
        { url: "https://b.example/", ok: false, status: 404, reason: "HTTP 404" },
      ],
      [{ url: "https://b.example/", usedIn: ["x/meta.yaml sources[0] (b)", "y/en.md (body)"] }],
    );
    expect(lines).toEqual(["  - https://b.example/: HTTP 404; used in: x/meta.yaml sources[0] (b); y/en.md (body)"]);
  });
});

describe("collectExternalUrls()", () => {
  it("collects source URLs, body URLs, data sources, calendars and officialUrl, deduplicated with where used", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-links-"));
    try {
      const events = join(dir, "events");
      mkdirSync(join(events, "e"), { recursive: true });
      writeFileSync(
        join(events, "e", "meta.yaml"),
        "sources:\n  - {id: tcmb, kind: official, url: 'https://tcmb.example/a'}\n  - {id: aa, kind: news, url: 'https://news.example/b'}\n",
      );
      writeFileSync(join(events, "e", "en.md"), "---\ntitle: T\n---\nSee https://news.example/b. And [x](https://body.example/c).\n");
      const learn = join(dir, "learn");
      mkdirSync(join(learn, "l"), { recursive: true });
      writeFileSync(join(learn, "l", "meta.yaml"), "sources:\n  - {id: t, kind: official, url: 'https://tcmb.example/a'}\n");
      const fixed = join(dir, "fixed");
      mkdirSync(join(fixed, "f"), { recursive: true });
      writeFileSync(join(fixed, "f", "meta.yaml"), "required: false\n");
      writeFileSync(join(fixed, "f", "en.md"), "---\nfactChecked: false\n---\nSee <https://fixed.example/e>.\n");
      const pages = join(dir, "pages");
      mkdirSync(join(pages, "about"), { recursive: true });
      writeFileSync(join(pages, "about", "meta.yaml"), "{}\n");
      writeFileSync(join(pages, "about", "tr.md"), "---\nfactChecked: false\n---\n[Site](https://page.example/f)\n");
      const i18n = join(dir, "i18n");
      mkdirSync(i18n);
      writeFileSync(join(i18n, "en.json"), JSON.stringify({ "A.key": "Read https://ui.example/g.", "B.key": "no url", "C.key": 3 }));
      const data = join(dir, "data");
      mkdirSync(join(data, "calendar"), { recursive: true });
      writeFileSync(join(data, "calendar", "events.json"), JSON.stringify([{ id: "cpi-1", officialUrl: "https://cal.example/d" }]));
      const urls = collectExternalUrls({
        eventsDir: events,
        upcomingDir: join(dir, "none"),
        learnDir: learn,
        fixedDir: fixed,
        pagesDir: pages,
        i18nDir: i18n,
        dataDir: data,
        sources: [{ id: "S", url: "https://src.example/", termsUrl: "https://src.example/terms" }],
        calendars: { "cpi-release": { calendarUrl: "https://cal.example/d" } },
      });
      expect(urls.map((u) => u.url)).toEqual([
        "https://body.example/c",
        "https://cal.example/d",
        "https://fixed.example/e",
        "https://news.example/b",
        "https://page.example/f",
        "https://src.example/",
        "https://src.example/terms",
        "https://tcmb.example/a",
        "https://ui.example/g",
      ]);
      const where = Object.fromEntries(urls.map((u) => [u.url, u.usedIn]));
      expect(where["https://tcmb.example/a"]).toHaveLength(2);
      expect(where["https://fixed.example/e"]).toEqual([expect.stringMatching(/f\/en\.md \(body\)$/)]);
      expect(where["https://page.example/f"]).toEqual([expect.stringMatching(/about\/tr\.md \(body\)$/)]);
      expect(where["https://ui.example/g"]).toEqual(["src/i18n/en.json A.key"]);
      expect(where["https://news.example/b"]).toEqual([expect.stringMatching(/e\/en\.md \(body\)$/), expect.stringMatching(/e\/meta\.yaml sources\[1\] \(aa\)$/)]);
      expect(where["https://cal.example/d"]).toEqual(["data/calendar/events.json cpi-1 officialUrl", "src/lib/calendars.ts CALENDARS cpi-release calendarUrl"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("collects the real site's URLs (no network)", () => {
    const urls = collectExternalUrls();
    expect(urls.length).toBeGreaterThan(20);
    expect(urls.every((u) => /^https?:\/\//.test(u.url) && u.usedIn.length > 0)).toBe(true);
    expect(urls.map((u) => u.url)).toContain("https://evds3.tcmb.gov.tr/");
  });
});

describe("the link check is by hand only", () => {
  it("no workflow file and no lint/build/test/e2e/deploy/check script runs check-external-links", () => {
    const workflows = join(ROOT, ".github", "workflows");
    for (const f of readdirSync(workflows)) {
      expect(readFileSync(join(workflows, f), "utf8"), f).not.toMatch(/check-external-links|links:check/);
    }
    const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
    for (const [name, command] of Object.entries(scripts)) {
      if (name === "links:check") expect(command).toBe("node scripts/check-external-links.ts");
      else expect(command, name).not.toMatch(/check-external-links|links:check/);
    }
    expect(readFileSync(join(ROOT, "playwright.config.ts"), "utf8")).not.toMatch(/check-external-links|links:check/);
  });
});
