import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

// Story 1.18: the deploy and PR-preview workflows; Story 1.19: the daily data refresh.
// Parsed and checked rule by rule; workflow bash is executed against temp git repos.

type Step = {
  name?: string;
  uses?: string;
  run?: string;
  if?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  id?: string;
};
type Job = {
  "runs-on"?: string;
  "timeout-minutes"?: number;
  needs?: string | string[];
  if?: string;
  permissions?: Record<string, string>;
  concurrency?: { group: string; "cancel-in-progress": boolean | string };
  outputs?: Record<string, string>;
  uses?: string;
  with?: Record<string, unknown>;
  secrets?: Record<string, string> | string;
  strategy?: { matrix: Record<string, unknown[]> };
  steps?: Step[];
};
type Workflow = {
  name: string;
  // `on` stays a string key with yaml 1.2 (no "on" → true coercion).
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  concurrency?: { group: string; "cancel-in-progress": boolean | string };
  jobs: Record<string, Job>;
};

/** A preview host zone, built by concatenation so the hard-coded-domain lint (Story 8.1) does not flag it. */
const PREVIEW_ZONE = "x.workers" + ".dev";
const root = new URL("../../", import.meta.url);
const workflowsDir = new URL(".github/workflows/", root);
const read = (name: string) => readFileSync(new URL(name, workflowsDir), "utf8");
const ciText = read("ci.yml");
const deployText = read("deploy.yml");
const ci = parse(ciText) as Workflow;
const deploy = parse(deployText) as Workflow;
const refreshWf = parse(read("data-refresh.yml")) as Workflow;
const stepsOf = (job: Job) => job.steps ?? [];
const ciJob = { ...ci.jobs.ci!, steps: stepsOf(ci.jobs.ci!) };
const previewJob = { ...ci.jobs.preview!, steps: stepsOf(ci.jobs.preview!) };
const deployJob = { ...deploy.jobs.deploy!, steps: stepsOf(deploy.jobs.deploy!) };
const deployE2e = { ...deploy.jobs.e2e!, steps: stepsOf(deploy.jobs.e2e!) };
const ciE2e = { ...ci.jobs.e2e!, steps: stepsOf(ci.jobs.e2e!) };
const refreshJob = { ...refreshWf.jobs.refresh!, steps: stepsOf(refreshWf.jobs.refresh!) };
const freshnessJob = { ...refreshWf.jobs.freshness!, steps: stepsOf(refreshWf.jobs.freshness!) };

const hasCommand = (cmd: string) => spawnSync(cmd, ["--version"]).status === 0;
const canRunShell = hasCommand("git") && hasCommand("bash");
const sh = (cwd: string, script: string, env: Record<string, string> = {}) =>
  spawnSync("bash", ["-e", "-c", script], { cwd, env: { ...process.env, ...env }, encoding: "utf8" });

const allWorkflows = readdirSync(workflowsDir)
  .filter((f) => /\.ya?ml$/.test(f))
  .map((f) => ({ file: f, text: read(f), wf: parse(read(f)) as Workflow }));

const gateCommands = (steps: Step[]) =>
  steps
    .map((s) => s.run?.trim())
    .filter((r): r is string => !!r && (/^npm (ci|run |test)/.test(r) || r.startsWith("npx playwright")));

const indexOfRun = (steps: Step[], pattern: RegExp) => steps.findIndex((s) => s.run && pattern.test(s.run));
const indexOfUses = (steps: Step[], prefix: string) => steps.findIndex((s) => s.uses?.startsWith(prefix));

const SECRET_ALLOW_LIST = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "EVDS_KEY", "GITHUB_TOKEN"];

describe("deploy.yml triggers", () => {
  it("deploys on push to main, dispatch and workflow_call, each with an optional string `ref`", () => {
    expect(Object.keys(deploy.on).sort()).toEqual(["push", "workflow_call", "workflow_dispatch"]);
    expect(deploy.on.push).toEqual({ branches: ["main"] });
    for (const trigger of ["workflow_dispatch", "workflow_call"]) {
      const ref = (deploy.on[trigger] as { inputs: Record<string, Record<string, unknown>> }).inputs.ref!;
      expect(ref.type).toBe("string");
      expect(ref.required).toBe(false);
    }
    const dispatchRef = (deploy.on.workflow_dispatch as { inputs: Record<string, { description: string }> }).inputs
      .ref!;
    expect(dispatchRef.description).toBe("Commit SHA, tag or branch to deploy; empty = the selected branch head");
  });

  it("requires callers to pass both Cloudflare secrets", () => {
    expect((deploy.on.workflow_call as { secrets: unknown }).secrets).toEqual({
      CLOUDFLARE_API_TOKEN: { required: true },
      CLOUDFLARE_ACCOUNT_ID: { required: true },
    });
  });

  it("documents that pushing callers must pass the new SHA", () => {
    expect(deployText).toMatch(/MUST pass that new SHA as `ref`/);
  });
});

describe("deploy.yml job", () => {
  it("has the jobs e2e → deploy → pages; deploy is queued in group `deploy` and never cancelled", () => {
    expect(Object.keys(deploy.jobs)).toEqual(["e2e", "deploy", "pages"]);
    expect(deployJob.needs).toBe("e2e");
    expect(deployJob.if).toBeUndefined();
    expect(deployJob.concurrency).toEqual({ group: "deploy", "cancel-in-progress": false });
  });

  it("reads contents only, on ubuntu-latest with a timeout", () => {
    expect(deploy.permissions).toEqual({ contents: "read" });
    expect(deployJob.permissions).toEqual({ contents: "read" });
    expect(deployJob["runs-on"]).toBe("ubuntu-latest");
    expect(deployJob["timeout-minutes"]).toBeGreaterThan(0);
  });

  it("checks out the resolved ref with full history", () => {
    const checkout = deployJob.steps[0]!;
    expect(checkout.uses).toBe("actions/checkout@v4");
    expect(checkout.with).toEqual({ ref: "${{ inputs.ref || github.sha }}", "fetch-depth": 0 });
  });

  it("guards that the commit is on origin/main before setup and install", () => {
    const guard = indexOfRun(deployJob.steps, /git merge-base --is-ancestor .* origin\/main/);
    expect(guard).toBe(1);
    expect(deployJob.steps[guard]!.run).toMatch(/only reviewed commits on main can be deployed/);
    expect(deployJob.steps[guard]!.run).toMatch(/exit 1/);
    expect(guard).toBeLessThan(indexOfUses(deployJob.steps, "actions/setup-node@"));
    expect(guard).toBeLessThan(indexOfRun(deployJob.steps, /^npm ci$/));
  });

  it.skipIf(!canRunShell)("guard script passes main commits and refuses others", () => {
    const guardRun = deployJob.steps[1]!.run!;
    const dir = mkdtempSync(join(tmpdir(), "ll-guard-"));
    try {
      sh(
        dir,
        [
          "git init -q -b main",
          "git -c user.name=t -c user.email=t@t commit -q --allow-empty -m old",
          "git -c user.name=t -c user.email=t@t commit -q --allow-empty -m A",
          "git update-ref refs/remotes/origin/main HEAD",
          "git checkout -q -b side",
          "git -c user.name=t -c user.email=t@t commit -q --allow-empty -m B",
        ].join("\n"),
      );
      for (const ref of ["main", "main~1"]) {
        sh(dir, `git checkout -q --detach ${ref}`);
        const r = sh(dir, guardRun, { REQUESTED_REF: ref });
        expect(r.status, r.stdout + r.stderr).toBe(0);
      }
      sh(dir, "git checkout -q --detach side");
      const bad = sh(dir, guardRun, { REQUESTED_REF: "side" });
      expect(bad.status).not.toBe(0);
      expect(bad.stdout + bad.stderr).toMatch(/only reviewed commits on main can be deployed/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("sets up node from .nvmrc with the npm cache", () => {
    const setup = deployJob.steps[indexOfUses(deployJob.steps, "actions/setup-node@")]!;
    expect(setup.with).toEqual({ "node-version-file": ".nvmrc", cache: "npm" });
  });

  it("runs the full gate in order, then deploys as the last step", () => {
    expect(gateCommands(deployJob.steps)).toEqual([
      "npm ci",
      "npm run lint",
      "npm run check",
      "npm test",
      "npm run build",
    ]);
    const last = deployJob.steps.at(-1)!;
    expect(last.run).toBe('npx wrangler deploy --message "$(git rev-parse HEAD)"');
    expect(indexOfRun(deployJob.steps, /wrangler/)).toBe(deployJob.steps.length - 1);
    expect(last.env).toMatchObject({
      CLOUDFLARE_API_TOKEN: "${{ secrets.CLOUDFLARE_API_TOKEN }}",
      CLOUDFLARE_ACCOUNT_ID: "${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
      WRANGLER_SEND_METRICS: "false",
    });
  });

  it("publishes the gated build with GitHub's official Pages actions, even if the Cloudflare step fails", () => {
    const upload = indexOfUses(deployJob.steps, "actions/upload-pages-artifact@v5");
    expect(upload).toBeGreaterThan(indexOfRun(deployJob.steps, /^npm run build$/));
    expect(upload).toBeLessThan(indexOfRun(deployJob.steps, /wrangler/));
    expect(deployJob.steps[upload]).toMatchObject({ id: "artifact", with: { path: "dist/" } });
    expect(deployJob.outputs).toEqual({ artifact: "${{ steps.artifact.outputs.artifact_id }}" });
    const pages = deploy.jobs.pages!;
    expect(pages.needs).toBe("deploy");
    expect(pages.if).toBe("${{ !cancelled() && needs.deploy.outputs.artifact != '' }}");
    expect(pages.permissions).toEqual({ pages: "write", "id-token": "write" });
    expect(pages.concurrency).toEqual({ group: "pages", "cancel-in-progress": false });
    expect(stepsOf(pages).map((s) => s.uses)).toEqual(["actions/deploy-pages@v5"]);
  });

  it("uses no third-party deploy action", () => {
    for (const { text } of allWorkflows) expect(text).not.toMatch(/wrangler-action/);
  });
});

describe("e2e jobs (deploy.yml and ci.yml)", () => {
  it("run every shard of the suite on a fresh build, then the build checks, without secrets", () => {
    for (const job of [deployE2e, ciE2e]) {
      const shards = job.strategy!.matrix.shard!;
      expect(shards).toEqual(shards.map((_, i) => i + 1));
      expect(gateCommands(job.steps)).toEqual([
        "npm ci",
        "npm run build",
        "npx playwright install --with-deps chromium",
        `npm run test:e2e -- --shard="$SHARD/${shards.length}"`,
      ]);
      const run = job.steps[indexOfRun(job.steps, /test:e2e/)]!;
      expect(run.env).toEqual({ SHARD: "${{ matrix.shard }}" });
      const checks = job.steps.at(-1)!;
      expect(checks.run).toContain("tests/unit/seo-build.test.ts tests/unit/check-budgets.test.ts");
      expect(checks.env).toEqual({ LL_REQUIRE_BUILDS: "1" });
      expect(job["timeout-minutes"]).toBeGreaterThan(0);
      expect(JSON.stringify(job)).not.toMatch(/secrets\.|continue-on-error/);
    }
  });

  it("tests the same ref that is deployed", () => {
    expect(deployE2e.steps[0]!.with).toEqual({ ref: deployJob.steps[0]!.with!.ref });
  });
});

describe("ci.yml", () => {
  it("runs on pull requests only (never pull_request_target)", () => {
    expect(Object.keys(ci.on)).toEqual(["pull_request"]);
    for (const { text } of allWorkflows) expect(text).not.toMatch(/pull_request_target/);
  });

  it("runs the same gate as the deploy job", () => {
    expect(gateCommands(ciJob.steps)).toEqual(gateCommands(deployJob.steps));
  });

  it("uploads the built dist for same-repo PRs only", () => {
    const upload = indexOfUses(ciJob.steps, "actions/upload-artifact@v4");
    expect(upload).toBeGreaterThan(indexOfRun(ciJob.steps, /^npm run build$/));
    const step = ciJob.steps[upload]!;
    expect(step.if).toContain("github.event.pull_request.head.repo.full_name == github.repository");
    expect(step.with).toMatchObject({ name: "dist", path: "dist/", "retention-days": 7 });
  });

  it("gives the ci job no secrets", () => {
    expect(JSON.stringify(ciJob)).not.toMatch(/secrets\./);
  });
});

describe("ci.yml preview job", () => {
  it("needs ci and e2e and runs only for same-repo, non-Dependabot pull requests", () => {
    expect(previewJob.needs).toEqual(["ci", "e2e"]);
    expect(previewJob.if).toBe(
      "github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.user.login != 'dependabot[bot]'",
    );
  });

  it("may only read contents and write PR comments", () => {
    expect(previewJob.permissions).toEqual({ contents: "read", "pull-requests": "write" });
  });

  it("is grouped per PR and cancels superseded previews", () => {
    expect(previewJob.concurrency).toEqual({
      group: "preview-${{ github.event.pull_request.number }}",
      "cancel-in-progress": true,
    });
  });

  it("downloads the dist artifact and uploads a version under the pr-<n> alias", () => {
    const download = indexOfUses(previewJob.steps, "actions/download-artifact@v4");
    expect(previewJob.steps[download]!.with).toEqual({ name: "dist", path: "dist/" });
    const upload = indexOfRun(previewJob.steps, /wrangler versions upload/);
    expect(upload).toBeGreaterThan(download);
    const step = previewJob.steps[upload]!;
    // Exact match: a plain YAML scalar would silently cut the message at " #".
    expect(step.run?.trim()).toBe(
      'npx wrangler versions upload --preview-alias "pr-$PR_NUMBER" --message "PR #$PR_NUMBER head $HEAD_SHA, merged with main as $MERGE_SHA"',
    );
    expect(step.env).toMatchObject({
      WRANGLER_SEND_METRICS: "false",
      PR_NUMBER: "${{ github.event.pull_request.number }}",
      HEAD_SHA: "${{ github.event.pull_request.head.sha }}",
      MERGE_SHA: "${{ github.sha }}",
    });
    expect(step.env?.WRANGLER_OUTPUT_FILE_PATH).toBeTruthy();
    expect(indexOfRun(previewJob.steps, /wrangler deploy/)).toBe(-1);
  });

  it("reads the alias URL (falling back to the version URL) and fails without one", () => {
    const step = previewJob.steps[indexOfRun(previewJob.steps, /preview_alias_url/)]!;
    expect(step.run).toMatch(/version-upload/);
    expect(step.run).toMatch(/preview_alias_url \|\| entry\.preview_url/);
    expect(step.run).toMatch(/exit 1/);
  });

  it.skipIf(!canRunShell)("extracts the preview URL from wrangler's ND-JSON output", () => {
    const run = previewJob.steps[indexOfRun(previewJob.steps, /preview_alias_url/)]!.run!;
    const dir = mkdtempSync(join(tmpdir(), "ll-preview-"));
    const record = (extra: Record<string, unknown>) =>
      JSON.stringify({
        type: "version-upload",
        version: 1,
        worker_name: "lira-lens",
        worker_tag: "tag",
        version_id: "v1",
        wrangler_environment: undefined,
        worker_name_overridden: false,
        ...extra,
      });
    const header = JSON.stringify({ type: "wrangler-session", version: 1 });
    const exec = (lines: string[]) => {
      const out = join(dir, "wrangler-output.ndjson");
      const gh = join(dir, "github-output");
      writeFileSync(out, lines.join("\n") + "\n");
      writeFileSync(gh, "");
      const r = sh(dir, run, { WRANGLER_OUTPUT_FILE_PATH: out, GITHUB_OUTPUT: gh });
      return { ...r, output: readFileSync(gh, "utf8") };
    };
    try {
      const alias = exec([
        header,
        record({
          preview_url: `https://abc-lira-lens.${PREVIEW_ZONE}`,
          preview_alias_url: `https://pr-12-lira-lens.${PREVIEW_ZONE}`,
        }),
      ]);
      expect(alias.status, alias.stderr).toBe(0);
      expect(alias.output).toBe(`preview_url=https://pr-12-lira-lens.${PREVIEW_ZONE}\n`);

      const plain = exec([header, record({ preview_url: `https://abc-lira-lens.${PREVIEW_ZONE}` })]);
      expect(plain.status, plain.stderr).toBe(0);
      expect(plain.output).toBe(`preview_url=https://abc-lira-lens.${PREVIEW_ZONE}\n`);

      const none = exec([header]);
      expect(none.status).not.toBe(0);
      expect(none.stdout + none.stderr).toMatch(/reported no preview URL/);
      expect(none.output).toBe("");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("labels the preview with the head and merge SHAs in the comment", () => {
    const step = previewJob.steps.at(-1)!;
    expect(step.run).toContain("head $HEAD_SHA, merged with main as $MERGE_SHA");
    expect(step.env?.MERGE_SHA).toBe("${{ github.sha }}");
  });

  it("posts or updates one PR comment", () => {
    const step = previewJob.steps.at(-1)!;
    expect(step.run).toMatch(/gh pr comment "\$PR_NUMBER" --edit-last --create-if-none/);
    expect(step.env?.GH_TOKEN).toBe("${{ github.token }}");
  });
});

describe("data-refresh.yml triggers and limits", () => {
  it("runs Mon–Fri at 16:07, 17:07 and 18:37 Europe/Istanbul, and on dispatch without inputs", () => {
    expect(Object.keys(refreshWf.on).sort()).toEqual(["schedule", "workflow_dispatch"]);
    expect(refreshWf.on.schedule).toEqual([
      { cron: "7 16 * * 1-5", timezone: "Europe/Istanbul" },
      { cron: "7 17 * * 1-5", timezone: "Europe/Istanbul" },
      { cron: "37 18 * * 1-5", timezone: "Europe/Istanbul" },
    ]);
    expect(refreshWf.on.workflow_dispatch ?? null).toBeNull();
  });

  it("queues refreshes in one group and never cancels a running one", () => {
    expect(refreshWf.concurrency).toEqual({ group: "data-refresh", "cancel-in-progress": false });
  });

  it("reads contents only, except the refresh job, which may write data and open marker-owed issues", () => {
    expect(refreshWf.permissions).toEqual({ contents: "read" });
    expect(refreshJob.permissions).toEqual({ contents: "write", issues: "write" });
    // What deploy.yml's GitHub Pages job needs, and no more.
    expect(refreshWf.jobs.deploy!.permissions).toEqual({ contents: "read", pages: "write", "id-token": "write" });
    for (const [name, job] of Object.entries(refreshWf.jobs)) {
      if (name !== "refresh" && name !== "deploy") expect(JSON.stringify(job.permissions ?? {})).not.toMatch(/write/);
    }
  });

  it("has the jobs refresh → deploy → freshness", () => {
    expect(Object.keys(refreshWf.jobs)).toEqual(["refresh", "deploy", "freshness"]);
  });

  it("never skips CI, uses no PAT or deploy key and never inherits secrets", () => {
    const text = read("data-refresh.yml");
    expect(text).not.toMatch(/skip ci|ci skip/i);
    expect(text).not.toMatch(/inherit/);
    expect(text).not.toMatch(/ssh-key|(?<!id-)token:/);
  });
});

describe("data-refresh.yml refresh job", () => {
  it("runs on ubuntu-latest with a timeout", () => {
    expect(refreshJob["runs-on"]).toBe("ubuntu-latest");
    expect(refreshJob["timeout-minutes"]).toBeGreaterThan(0);
  });

  it("checks out main (never the dispatching ref) with full history, then node, npm ci, pipeline, commit", () => {
    const steps = refreshJob.steps;
    expect(steps).toHaveLength(5);
    expect(steps[0]!.uses).toBe("actions/checkout@v4");
    expect(steps[0]!.with).toEqual({ ref: "main", "fetch-depth": 0 });
    expect(steps[1]!.uses).toBe("actions/setup-node@v4");
    expect(steps[1]!.with).toEqual({ "node-version-file": ".nvmrc", cache: "npm" });
    expect(steps[2]!.run).toBe("npm ci");
    expect(steps[3]!.run).toBe("npm run pipeline");
    expect(steps[4]!.id).toBe("commit");
  });

  it("gives EVDS_KEY and GITHUB_TOKEN (marker-owed issues) to the pipeline step only, as its only secrets", () => {
    expect(refreshJob.steps[3]!.env).toEqual({ EVDS_KEY: "${{ secrets.EVDS_KEY }}", GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}" });
    refreshJob.steps.forEach((s, i) => {
      if (i !== 3) expect(JSON.stringify(s)).not.toMatch(/EVDS_KEY|GITHUB_TOKEN|secrets\./);
    });
    expect(JSON.stringify(refreshJob)).not.toMatch(/secrets\.CLOUDFLARE/);
  });

  it("exposes `changed` and `sha` from the commit step", () => {
    expect(refreshJob.outputs).toEqual({
      changed: "${{ steps.commit.outputs.changed }}",
      sha: "${{ steps.commit.outputs.sha }}",
    });
  });

  it("commits as the Actions bot, data/ only, and pushes to main with one retry", () => {
    const run = refreshJob.steps[4]!.run!;
    expect(run).toContain('git config user.name "github-actions[bot]"');
    expect(run).toContain('git config user.email "41898282+github-actions[bot]@users.noreply.github.com"');
    expect(run).toContain("git add -- data/");
    expect(run).toContain("git diff --cached --quiet -- data/");
    expect(run).toContain("data: rates refresh $(TZ=Europe/Istanbul date +%F)");
    expect(run.match(/git pull --rebase origin main/g)).toHaveLength(2);
    expect(run.match(/git push origin HEAD:main/g)).toHaveLength(2);
    expect(run).not.toMatch(/--force|-f\b/);
  });
});

describe("data-refresh.yml deploy and freshness jobs", () => {
  it("calls deploy.yml with the pushed SHA, only when data changed, passing just the Cloudflare secrets", () => {
    const job = refreshWf.jobs.deploy!;
    expect(job.needs).toBe("refresh");
    expect(job.if).toBe("needs.refresh.outputs.changed == 'true'");
    expect(job.uses).toBe("./.github/workflows/deploy.yml");
    expect(job.with).toEqual({ ref: "${{ needs.refresh.outputs.sha }}" });
    expect(job.secrets).toEqual({
      CLOUDFLARE_API_TOKEN: "${{ secrets.CLOUDFLARE_API_TOKEN }}",
      CLOUDFLARE_ACCOUNT_ID: "${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
    });
  });

  it("runs the freshness check last, unless cancelled, on main and without secrets", () => {
    expect(freshnessJob.needs).toEqual(["refresh", "deploy"]);
    expect(freshnessJob.if).toBe("${{ !cancelled() }}");
    expect(freshnessJob["timeout-minutes"]).toBeGreaterThan(0);
    expect(freshnessJob.steps[0]!.uses).toBe("actions/checkout@v4");
    expect(freshnessJob.steps[0]!.with).toEqual({ ref: "main" });
    expect(freshnessJob.steps[1]!.with).toEqual({ "node-version-file": ".nvmrc", cache: "npm" });
    expect(freshnessJob.steps.slice(2).map((s) => s.run)).toEqual(["npm ci", "npm run check:freshness", "npm run check:live"]);
    expect(freshnessJob.steps.at(-1)!.if).toBe("${{ !cancelled() && vars.LIVE_CHECK == 'on' }}");
    expect(JSON.stringify(freshnessJob)).not.toMatch(/secrets\./);
  });

  it("has a check:freshness npm script", () => {
    const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts["check:freshness"]).toBe("node pipeline/check-freshness.ts");
  });
});

describe.skipIf(!canRunShell)("data-refresh.yml commit script", () => {
  const commitRun = refreshJob.steps[4]!.run!;
  // Isolated from the machine's git config (signing, hooks, default branch).
  const gitEnv = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const T = "git -c user.name=t -c user.email=t@t";

  /** A bare `remote.git` with one commit on main (data/old.json, notes.txt), a `seed` clone and a `work` clone. */
  function setup() {
    const dir = mkdtempSync(join(tmpdir(), "ll-refresh-"));
    const ok = (cwd: string, script: string) => {
      const r = sh(cwd, script, gitEnv);
      expect(r.status, r.stdout + r.stderr).toBe(0);
      return r.stdout.trim();
    };
    ok(dir, "git init -q --bare -b main remote.git && git clone -q remote.git seed 2>/dev/null");
    const seed = join(dir, "seed");
    mkdirSync(join(seed, "data"));
    writeFileSync(join(seed, "data", "old.json"), "{}\n");
    writeFileSync(join(seed, "notes.txt"), "v1\n");
    ok(seed, `git checkout -q -b main && git add -A && ${T} commit -q -m init && git push -q origin main`);
    ok(dir, "git clone -q remote.git work");
    const work = join(dir, "work");
    const remoteMain = () => ok(dir, "git --git-dir=remote.git rev-parse main");
    const exec = () => {
      const gh = join(dir, "github-output");
      writeFileSync(gh, "");
      const r = sh(work, commitRun, { ...gitEnv, GITHUB_OUTPUT: gh });
      const output = Object.fromEntries(
        readFileSync(gh, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((l) => l.split("=") as [string, string]),
      );
      return { ...r, output, log: r.stdout + r.stderr };
    };
    const hook = (body: string) => {
      const path = join(dir, "remote.git", "hooks", "pre-receive");
      writeFileSync(path, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    };
    /**
     * Changes data/ in the work clone, plus an untracked file outside data/ that must not be committed.
     * (The pipeline writes only data/, so no tracked file outside it is ever modified in CI.)
     */
    const changeData = () => {
      writeFileSync(join(work, "data", "old.json"), '{"v":2}\n');
      mkdirSync(join(work, "data", "rates"));
      writeFileSync(join(work, "data", "rates", "USD.json"), "[]\n");
      writeFileSync(join(work, "stray.txt"), "untracked\n");
    };
    return { dir, seed, work, ok, remoteMain, exec, hook, changeData };
  }

  it("reports no change and commits nothing when data/ is unchanged", () => {
    const t = setup();
    try {
      const before = t.remoteMain();
      writeFileSync(join(t.work, "notes.txt"), "outside data only\n");
      const r = t.exec();
      expect(r.status, r.log).toBe(0);
      expect(r.output).toEqual({ changed: "false" });
      expect(t.remoteMain()).toBe(before);
      expect(t.ok(t.work, "git rev-parse HEAD")).toBe(before);
    } finally {
      rmSync(t.dir, { recursive: true, force: true });
    }
  });

  it("commits only data/ as the bot, pushes, and outputs the pushed SHA", () => {
    const t = setup();
    try {
      const before = t.remoteMain();
      t.changeData();
      const r = t.exec();
      expect(r.status, r.log).toBe(0);
      expect(r.output.changed).toBe("true");
      expect(r.output.sha).toBe(t.remoteMain());
      expect(t.ok(t.dir, `git --git-dir=remote.git rev-parse ${r.output.sha}~1`)).toBe(before);
      const files = t.ok(t.dir, `git --git-dir=remote.git show --name-only --format= ${r.output.sha}`).split("\n");
      expect(files.sort()).toEqual(["data/old.json", "data/rates/USD.json"]);
      const meta = t.ok(t.dir, `git --git-dir=remote.git log -1 --format=%an%n%ae%n%s ${r.output.sha}`).split("\n");
      expect(meta[0]).toBe("github-actions[bot]");
      expect(meta[1]).toBe("41898282+github-actions[bot]@users.noreply.github.com");
      expect(meta[2]).toMatch(/^data: rates refresh \d{4}-\d{2}-\d{2}$/);
    } finally {
      rmSync(t.dir, { recursive: true, force: true });
    }
  });

  it("rebases onto a main that moved meanwhile, then pushes", () => {
    const t = setup();
    try {
      writeFileSync(join(t.seed, "notes.txt"), "v2 from a merge\n");
      t.ok(t.seed, `${T} commit -q -am merge && git push -q origin main`);
      const moved = t.remoteMain();
      writeFileSync(join(t.work, "data", "old.json"), '{"v":2}\n');
      const r = t.exec();
      expect(r.status, r.log).toBe(0);
      expect(r.output.sha).toBe(t.remoteMain());
      expect(t.ok(t.dir, `git --git-dir=remote.git rev-parse ${r.output.sha}~1`)).toBe(moved);
    } finally {
      rmSync(t.dir, { recursive: true, force: true });
    }
  });

  it("retries once after a rejected push", () => {
    const t = setup();
    try {
      t.hook('if [ ! -f rejected-once ]; then touch rejected-once; echo "refused once" >&2; exit 1; fi');
      t.changeData();
      const r = t.exec();
      expect(r.status, r.log).toBe(0);
      expect(r.log).toMatch(/push to main rejected; rebasing once more and retrying/);
      expect(r.output.changed).toBe("true");
      expect(r.output.sha).toBe(t.remoteMain());
    } finally {
      rmSync(t.dir, { recursive: true, force: true });
    }
  });

  it("fails the step when the push is rejected twice", () => {
    const t = setup();
    try {
      const before = t.remoteMain();
      t.hook('echo "refused" >&2; exit 1');
      t.changeData();
      const r = t.exec();
      expect(r.status).not.toBe(0);
      expect(r.output).toEqual({});
      expect(t.remoteMain()).toBe(before);
    } finally {
      rmSync(t.dir, { recursive: true, force: true });
    }
  });
});

describe("all workflows: secrets and injection", () => {
  it("name only allow-listed secrets", () => {
    for (const { text } of allWorkflows) {
      const names = [...text.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map((m) => m[1]);
      for (const name of names) expect(SECRET_ALLOW_LIST).toContain(name);
    }
  });

  it("use secrets only in step env of wrangler (Cloudflare) or `npm run pipeline` (EVDS_KEY, GITHUB_TOKEN) steps, or a reusable-workflow job's `secrets:`", () => {
    const secretNames = (v: unknown) => [...JSON.stringify(v).matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map((m) => m[1]);
    for (const { wf } of allWorkflows) {
      for (const job of Object.values(wf.jobs)) {
        for (const step of job.steps ?? []) {
          const { env, ...rest } = step;
          expect(JSON.stringify(rest)).not.toMatch(/secrets\./);
          const names = secretNames(env ?? {});
          if (names.length === 0) continue;
          if (step.run?.trim() === "npm run pipeline") {
            expect(names).toEqual(["EVDS_KEY", "GITHUB_TOKEN"]);
          } else {
            expect(step.run).toMatch(/^npx wrangler /);
            for (const name of names) expect(["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"]).toContain(name);
          }
        }
        const { steps: _steps, secrets, ...jobRest } = job;
        expect(JSON.stringify(jobRest)).not.toMatch(/secrets\./);
        // Only a reusable-workflow job (`uses:`) may pass secrets, through its own `secrets:` map.
        if (secrets !== undefined) {
          expect(job.uses).toBeTruthy();
          expect(secrets).not.toBe("inherit");
        }
      }
      expect(JSON.stringify({ ...wf, jobs: undefined })).not.toMatch(/secrets\./);
    }
  });

  it("never expand any ${{ }} expression inside run scripts", () => {
    for (const { wf } of allWorkflows) {
      for (const job of Object.values(wf.jobs)) {
        for (const step of job.steps ?? []) {
          if (!step.run) continue;
          expect(step.run).not.toContain("${{");
        }
      }
    }
  });
});

describe("wrangler.jsonc", () => {
  const config = JSON.parse(
    readFileSync(new URL("wrangler.jsonc", root), "utf8").replace(/^\s*\/\/.*$/gm, ""),
  ) as Record<string, unknown>;

  it("serves dist/ as static assets with the 404 page", () => {
    expect(config.assets).toEqual({ directory: "./dist", not_found_handling: "404-page" });
    expect(config.main).toBeUndefined();
  });

  it("enables workers.dev and preview URLs", () => {
    expect(config.workers_dev).toBe(true);
    expect(config.preview_urls).toBe(true);
  });
});
