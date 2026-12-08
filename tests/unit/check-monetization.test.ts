import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CHECKLIST,
  MONETIZATION_GATE_ITEM,
  consentConfigErrors,
  donationUrlErrors,
  gateItemTicked,
  monetizationErrors,
} from "../../scripts/check-monetization";

const root = fileURLToPath(new URL("../..", import.meta.url));
const off = { ads: false, donations: false, donationUrl: "" };
/** A consent tool and ad network that pass (Story 8.4): names here are placeholders, never a vendor. */
const realLike = {
  consentTool: { adapter: "certified-cmp" as never, origins: ["https://cmp.test"] },
  adNetwork: { scriptUrl: "https://ads.test/loader.js", origins: ["https://ads.test"] },
};
const unticked = `## Monetization\n\n- [ ] **${MONETIZATION_GATE_ITEM}.** Date: ____\n`;
const ticked = `## Monetization\n\n- [x] **${MONETIZATION_GATE_ITEM}.** Date: 2027-01-01\n`;

describe("monetizationErrors (Story 8.3, D2)", () => {
  it("passes with both flags off, whatever the checklist says", () => {
    expect(monetizationErrors(off, unticked)).toEqual([]);
    expect(monetizationErrors(off, undefined)).toEqual([]);
  });

  it("Gate missing: fails naming the flag and the checklist item when ads or donations is on", () => {
    const ads = monetizationErrors({ ...off, ads: true, ...realLike }, unticked);
    expect(ads).toHaveLength(1);
    expect(ads[0]).toContain("site.config.ts ads is true");
    expect(ads[0]).toContain(`"${MONETIZATION_GATE_ITEM}"`);
    const donations = monetizationErrors({ ads: false, donations: true, donationUrl: "https://donate.example/x" }, unticked);
    expect(donations).toHaveLength(2); // the gate, and the placeholder host
    expect(donations[0]).toContain("site.config.ts donations is true");
    expect(donations[0]).toContain(MONETIZATION_GATE_ITEM);
    expect(monetizationErrors({ ...off, ads: true, ...realLike }, undefined)).toHaveLength(1);
    expect(monetizationErrors({ ...off, ads: true, ...realLike }, "no such item here")).toHaveLength(1);
  });

  it("Gate ticked: passes", () => {
    expect(monetizationErrors({ ads: true, donations: false, donationUrl: "", ...realLike }, ticked)).toEqual([]);
    // A configured donation URL must not be a placeholder host, even with the gate ticked.
    expect(monetizationErrors({ ads: false, donations: true, donationUrl: "https://donate.example/x" }, ticked)).toEqual([
      'donations is on but donationUrl "https://donate.example/x" is a placeholder host (donate.example): set the donation provider\'s real address',
    ]);
    expect(monetizationErrors({ ...off, ads: true, ...realLike }, ticked.replace("[x]", "[X]"))).toEqual([]);
  });

  it("Empty URL: fails when donations is on with an empty or non-https donationUrl", () => {
    expect(monetizationErrors({ ads: false, donations: true, donationUrl: "" }, ticked)).toEqual([
      "donations is on but donationUrl is empty: set site.config.ts donationUrl to the donation provider's https: address",
    ]);
    expect(monetizationErrors({ ads: false, donations: true, donationUrl: "  " }, ticked)[0]).toContain("donationUrl is empty");
    expect(monetizationErrors({ ads: false, donations: true, donationUrl: "http://donate.example/x" }, ticked)[0]).toContain(
      "is not an https: address",
    );
    expect(monetizationErrors({ ads: false, donations: true, donationUrl: "donate.example" }, ticked)[0]).toContain("is not a URL");
  });

  it("checks the donation URL only when donations are on", () => {
    expect(donationUrlErrors({ ads: true, donations: false, donationUrl: "" })).toEqual([]);
    expect(donationUrlErrors({ ads: false, donations: true, donationUrl: "" }, "effective (fixture) ")[0]).toMatch(/^effective \(fixture\) donations is on/);
  });

  it("rejects reserved and localhost hosts for the configured value, but allows the fixture's .example", () => {
    const on = (donationUrl: string) => ({ ads: false, donations: true, donationUrl });
    for (const url of ["https://donate.example/x", "https://a.test/", "https://x.invalid/", "https://localhost/", "https://pay.localhost/", "https://example.com/d"]) {
      expect(donationUrlErrors(on(url))[0], url).toContain("is a placeholder host");
    }
    expect(donationUrlErrors(on("https://donate.example/lira-lens"), "effective (fixture) ", { allowReserved: true })).toEqual([]);
  });

  it("rejects a donationUrl with surrounding whitespace", () => {
    const on = (donationUrl: string) => ({ ads: false, donations: true, donationUrl });
    expect(donationUrlErrors(on(" https://donate.example/x"), "", { allowReserved: true })).toEqual([
      'donations is on but donationUrl " https://donate.example/x" has surrounding whitespace',
    ]);
    expect(donationUrlErrors(on("https://donate.example/x\n"), "", { allowReserved: true })[0]).toContain("surrounding whitespace");
  });
});

describe("consentConfigErrors (Story 8.4, D6)", () => {
  const ads = (consentTool: unknown, adNetwork: unknown) =>
    consentConfigErrors({ ...off, ads: true, consentTool, adNetwork } as Parameters<typeof consentConfigErrors>[0]);

  it("passes with ads off whatever the consent and ad settings are", () => {
    expect(consentConfigErrors(off)).toEqual([]);
    expect(consentConfigErrors({ ...off, consentTool: { adapter: "fake", origins: [] }, adNetwork: { scriptUrl: "http://x", origins: [] } })).toEqual([]);
  });

  it("passes with ads on, a real adapter and an https script whose origin is listed", () => {
    expect(ads(realLike.consentTool, realLike.adNetwork)).toEqual([]);
  });

  it.each(["none", "fake"])("Bad config: fails naming consentTool.adapter when it is %s", (adapter) => {
    const errors = ads({ adapter, origins: [] }, realLike.adNetwork);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(`consentTool.adapter is "${adapter}"`);
  });

  it("treats a missing consent tool as the fail-closed none", () => {
    expect(consentConfigErrors({ ...off, ads: true, adNetwork: realLike.adNetwork })[0]).toContain('consentTool.adapter is "none"');
  });

  it.each(["", "http://ads.test/loader.js", "ads.test/loader.js", "javascript:alert(1)"])(
    "Bad config: fails naming adNetwork.scriptUrl for %j",
    (scriptUrl) => {
      const errors = ads(realLike.consentTool, { scriptUrl, origins: ["https://ads.test"] });
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("adNetwork.scriptUrl");
      expect(errors[0]).toContain("is not an https: URL");
    },
  );

  it("Bad config: fails naming adNetwork.origins when the script's origin is not listed", () => {
    const errors = ads(realLike.consentTool, { scriptUrl: "https://cdn.ads.test/loader.js", origins: ["https://ads.test"] });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("adNetwork.origins");
    expect(errors[0]).toContain("https://cdn.ads.test");
  });

  it.each(["*", "'unsafe-inline'", "https://ads.test; script-src *", "https://ads.test/path", "http://ads.test", "https://ADS.test", "https:", ""])(
    "Bad config: fails naming the key for the origin %j",
    (bad) => {
      const consent = ads({ ...realLike.consentTool, origins: [bad] }, realLike.adNetwork);
      expect(consent).toEqual([expect.stringContaining(`consentTool.origins holds ${JSON.stringify(bad)}`)]);
      const network = ads(realLike.consentTool, { ...realLike.adNetwork, origins: ["https://ads.test", bad] });
      expect(network).toEqual([expect.stringContaining(`adNetwork.origins holds ${JSON.stringify(bad)}`)]);
    },
  );

  it("monetizationErrors includes them", () => {
    const errors = monetizationErrors({ ...off, ads: true }, ticked);
    expect(errors.some((e) => e.includes("consentTool.adapter"))).toBe(true);
    expect(errors.some((e) => e.includes("adNetwork.scriptUrl"))).toBe(true);
  });
});

describe("gateItemTicked", () => {
  it("needs the item as a checkbox, every occurrence ticked", () => {
    expect(gateItemTicked(ticked)).toBe(true);
    expect(gateItemTicked(unticked)).toBe(false);
    expect(gateItemTicked(`Prose mentioning ${MONETIZATION_GATE_ITEM} is not an item.`)).toBe(false);
    expect(gateItemTicked(`${ticked}\n  - [ ] ${MONETIZATION_GATE_ITEM} again`)).toBe(false);
  });

  it("parent ticked, a child unticked: fails; every child ticked: passes", () => {
    const tree = (a: string, b: string) =>
      `- [x] **${MONETIZATION_GATE_ITEM}.** Status: done\n  - [${a}] **AdSense holder.** ok\n    continuation line\n\n  - [${b}] **Payout.** ok\n  - a plain note\n\n- [ ] **Another item.**\n`;
    expect(gateItemTicked(tree("x", " "))).toBe(false);
    expect(gateItemTicked(tree(" ", "x"))).toBe(false);
    expect(gateItemTicked(tree("x", "X"))).toBe(true);
  });

  it("finds the item, unticked, in the real launch checklist", () => {
    const text = readFileSync(DEFAULT_CHECKLIST, "utf8");
    expect(text).toMatch(new RegExp(`^- \\[ \\] .*${MONETIZATION_GATE_ITEM.replace(/[()§.]/g, "\\$&")}`, "m"));
    expect(gateItemTicked(text)).toBe(false);
  });
});

describe("scripts/check-monetization.ts", () => {
  const run = (env: Record<string, string> = {}) => {
    const base = { ...process.env };
    delete base.PUBLIC_LL_FIXTURE_ADS;
    delete base.PUBLIC_LL_FIXTURE_DONATIONS;
    delete base.MONETIZATION_CHECKLIST;
    return spawnSync(process.execPath, [join(root, "scripts", "check-monetization.ts")], {
      cwd: root,
      env: { ...base, ...env },
      encoding: "utf8",
    });
  };

  it("passes on the real config (both flags off)", () => {
    const res = run();
    expect(res.stderr).toBe("");
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("check-monetization: ok (configured: ads off, donations off; effective with test-only fixture switches: ads off, donations off)");
  });

  it("passes in the fixture build: the fake donation URL is https, and the configured flags stay off", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-monetization-"));
    try {
      writeFileSync(join(dir, "checklist.md"), unticked);
      const res = run({ PUBLIC_LL_FIXTURE_ADS: "on", PUBLIC_LL_FIXTURE_DONATIONS: "on", MONETIZATION_CHECKLIST: join(dir, "checklist.md") });
      expect(res.status).toBe(0);
      expect(res.stdout).toContain("configured: ads off, donations off; effective with test-only fixture switches: ads on, donations on");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs in npm run lint and npm run build, before astro build", () => {
    const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(scripts.lint).toContain("node scripts/check-monetization.ts");
    const build: string = scripts.build;
    expect(build).toContain("node scripts/check-monetization.ts");
    expect(build.indexOf("check-monetization")).toBeLessThan(build.indexOf("astro build"));
  });
});
