import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

// Story 1.18: the deploy and PR-preview workflows, parsed and checked rule by rule.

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
  uses?: string;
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

const root = new URL("../../", import.meta.url);
const workflowsDir = new URL(".github/workflows/", root);
const read = (name: string) => readFileSync(new URL(name, workflowsDir), "utf8");
const ciText = read("ci.yml");
const deployText = read("deploy.yml");
const ci = parse(ciText) as Workflow;
const deploy = parse(deployText) as Workflow;
const stepsOf = (job: Job) => job.steps ?? [];
const ciJob = { ...ci.jobs.ci!, steps: stepsOf(ci.jobs.ci!) };
const previewJob = { ...ci.jobs.preview!, steps: stepsOf(ci.jobs.preview!) };
const deployJob = { ...deploy.jobs.deploy!, steps: stepsOf(deploy.jobs.deploy!) };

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

const SECRET_ALLOW_LIST = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "EVDS_KEY"];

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
  it("has one job, queued in group `deploy` and never cancelled", () => {
    expect(Object.keys(deploy.jobs)).toEqual(["deploy"]);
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
      "npx playwright install --with-deps chromium",
      "npm run test:e2e",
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

  it("uses no third-party deploy action", () => {
    for (const { text } of allWorkflows) expect(text).not.toMatch(/wrangler-action/);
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

  it("uploads the e2e-tested dist for same-repo PRs only, after e2e", () => {
    const upload = indexOfUses(ciJob.steps, "actions/upload-artifact@v4");
    expect(upload).toBeGreaterThan(indexOfRun(ciJob.steps, /^npm run test:e2e$/));
    const step = ciJob.steps[upload]!;
    expect(step.if).toContain("github.event.pull_request.head.repo.full_name == github.repository");
    expect(step.with).toMatchObject({ name: "dist", path: "dist/", "retention-days": 7 });
  });

  it("gives the ci job no secrets", () => {
    expect(JSON.stringify(ciJob)).not.toMatch(/secrets\./);
  });
});

describe("ci.yml preview job", () => {
  it("needs ci and runs only for same-repo, non-Dependabot pull requests", () => {
    expect(previewJob.needs).toBe("ci");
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
          preview_url: "https://abc-lira-lens.x.workers.dev",
          preview_alias_url: "https://pr-12-lira-lens.x.workers.dev",
        }),
      ]);
      expect(alias.status, alias.stderr).toBe(0);
      expect(alias.output).toBe("preview_url=https://pr-12-lira-lens.x.workers.dev\n");

      const plain = exec([header, record({ preview_url: "https://abc-lira-lens.x.workers.dev" })]);
      expect(plain.status, plain.stderr).toBe(0);
      expect(plain.output).toBe("preview_url=https://abc-lira-lens.x.workers.dev\n");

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

describe("all workflows: secrets and injection", () => {
  it("name only allow-listed secrets", () => {
    for (const { text } of allWorkflows) {
      const names = [...text.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map((m) => m[1]);
      for (const name of names) expect(SECRET_ALLOW_LIST).toContain(name);
    }
  });

  it("use secrets only as step env of wrangler steps", () => {
    for (const { wf } of allWorkflows) {
      for (const job of Object.values(wf.jobs)) {
        for (const step of job.steps ?? []) {
          const { env, ...rest } = step;
          expect(JSON.stringify(rest)).not.toMatch(/secrets\./);
          if (env && JSON.stringify(env).includes("secrets.")) expect(step.run).toMatch(/^npx wrangler /);
        }
        const { steps: _steps, ...jobRest } = job;
        // A reusable-workflow job (`uses:`) may pass secrets through its own `secrets:` key.
        if (jobRest.uses) continue;
        expect(JSON.stringify(jobRest)).not.toMatch(/secrets\./);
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
