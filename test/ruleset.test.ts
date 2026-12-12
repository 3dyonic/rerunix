import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

// The rules on the main branch live in .github/rulesets/main.json and are applied from that file.
// These tests keep the file safe to apply: a required check that never runs on a pull request
// would block every merge, and a wider bypass would let changes skip the checks.

const ROOT = path.resolve(import.meta.dirname, "..");
const WORKFLOWS = path.join(ROOT, ".github", "workflows");
const GITHUB_ACTIONS_APP = 15368;

type Rule = { type: string; parameters?: Record<string, unknown> };
type Ruleset = {
  target: string;
  enforcement: string;
  conditions: { ref_name: { include: string[]; exclude: string[] } };
  bypass_actors: { actor_id: number; actor_type: string; bypass_mode: string }[];
  rules: Rule[];
};

const ruleset: Ruleset = JSON.parse(readFileSync(path.join(ROOT, ".github", "rulesets", "main.json"), "utf8"));
const rule = (type: string) => ruleset.rules.find((r) => r.type === type);

type Job = { name?: string; if?: string; uses?: string; steps?: { name?: string; run?: string; env?: Record<string, string> }[] };
type Workflow = { on?: unknown; jobs?: Record<string, Job> };

function workflows(): { file: string; wf: Workflow }[] {
  return readdirSync(WORKFLOWS)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
    .map((file) => ({ file, wf: parse(readFileSync(path.join(WORKFLOWS, file), "utf8")) as Workflow }));
}

// True when a pull request into main starts this workflow on every change.
function runsOnEveryPullRequest(on: unknown): boolean {
  if (on === "pull_request") return true;
  if (Array.isArray(on)) return on.includes("pull_request");
  if (!on || typeof on !== "object" || !("pull_request" in on)) return false;
  const pr = (on as Record<string, unknown>).pull_request;
  if (pr == null) return true;
  const filter = pr as Record<string, unknown>;
  if (filter.paths || filter["paths-ignore"] || filter["branches-ignore"]) return false;
  if (Array.isArray(filter.branches) && !filter.branches.includes("main")) return false;
  return true;
}

// True when the job's own condition leaves out pull requests.
function skipsPullRequests(condition: string | undefined): boolean {
  if (!condition) return false;
  if (/event_name\s*!=\s*'pull_request'/.test(condition)) return true;
  return /event_name\s*==/.test(condition) && !/event_name\s*==\s*'pull_request'/.test(condition);
}

// The check names a pull request into main reports, from the jobs that run on it.
// A job that calls another workflow reports "<job> / <called job>", so only its prefix is known here.
function pullRequestChecks(): { exact: Set<string>; prefixes: string[] } {
  const exact = new Set<string>();
  const prefixes: string[] = [];
  for (const { wf } of workflows()) {
    if (!runsOnEveryPullRequest(wf.on)) continue;
    for (const [key, job] of Object.entries(wf.jobs ?? {})) {
      if (skipsPullRequests(job.if)) continue;
      const name = job.name ?? key;
      if (job.uses) prefixes.push(`${name} / `);
      else exact.add(name);
    }
  }
  return { exact, prefixes };
}

describe("rules on the main branch", () => {
  it("apply to the default branch and are switched on", () => {
    expect(ruleset.target).toBe("branch");
    expect(ruleset.enforcement).toBe("active");
    expect(ruleset.conditions.ref_name.include).toEqual(["~DEFAULT_BRANCH"]);
    expect(ruleset.conditions.ref_name.exclude).toEqual([]);
  });

  it("block deleting main and rewriting its history", () => {
    expect(rule("deletion")).toBeDefined();
    expect(rule("non_fast_forward")).toBeDefined();
  });

  it("take every change through a pull request that one maintainer can merge", () => {
    const pr = rule("pull_request");
    expect(pr).toBeDefined();
    // An approval or a code owner review would need a second person, so no PR could merge.
    expect(pr?.parameters?.required_approving_review_count).toBe(0);
    expect(pr?.parameters?.require_code_owner_review).toBe(false);
    expect(pr?.parameters?.require_last_push_approval).toBe(false);
  });

  it("require the tests and the security checks, each reported by GitHub Actions", () => {
    const checks = rule("required_status_checks")?.parameters?.required_status_checks as
      | { context: string; integration_id?: number }[]
      | undefined;
    expect(checks?.map((c) => c.context).sort()).toEqual(
      ["audit", "check", "dependency-review", "gitleaks", "osv-scanner-pr / osv-scan", "zizmor"].sort(),
    );
    for (const c of checks ?? []) expect(c.integration_id, c.context).toBe(GITHUB_ACTIONS_APP);
  });

  it("require only checks that every pull request into main reports", () => {
    const checks = rule("required_status_checks")?.parameters?.required_status_checks as { context: string }[];
    const { exact, prefixes } = pullRequestChecks();
    const missing = checks
      .map((c) => c.context)
      .filter((context) => !exact.has(context) && !prefixes.some((p) => context.startsWith(p)));
    expect(missing).toEqual([]);
  });

  it("let nothing past them, and a release whose changelog commit is refused only warns", () => {
    // GitHub does not let a personal repository's workflows bypass a ruleset, so the release's
    // changelog commit on main is refused. The release is already out by then, so it must not fail.
    expect(ruleset.bypass_actors).toEqual([]);
    const release = workflows().find((w) => w.file === "release.yml")?.wf;
    const step = release?.jobs?.release?.steps?.find((s) => s.name === "Save the changelog on main");
    expect(step?.run).toMatch(/else\s+echo "::warning::Could not save CHANGELOG\.md on main/);
    expect(step?.run).not.toMatch(/\bexit 1\b/);
  });
});

describe("which checks a pull request reports", () => {
  it("leaves out a workflow limited to some paths, and a job only for pushes", () => {
    expect(runsOnEveryPullRequest({ pull_request: { paths: ["src/**"] } })).toBe(false);
    expect(runsOnEveryPullRequest({ pull_request: { branches: ["RC1"] } })).toBe(false);
    expect(runsOnEveryPullRequest({ pull_request: null, push: { branches: ["main"] } })).toBe(true);
    expect(runsOnEveryPullRequest({ push: { branches: ["main"] } })).toBe(false);
    expect(skipsPullRequests("github.event_name != 'pull_request'")).toBe(true);
    expect(skipsPullRequests("github.event_name == 'schedule'")).toBe(true);
    expect(skipsPullRequests("github.event_name == 'pull_request'")).toBe(false);
    expect(skipsPullRequests(undefined)).toBe(false);
  });
});
