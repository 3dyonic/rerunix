import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { caseOf, claudeArgs, firstPrompt, logOf, parseResult, readStage, runningStage, stagePlan, startStage, workspaceFor, type Runner } from "../src/core/stage";
import { readRuns } from "../src/core/runs";

const SKILL = `---
name: brief-writer
description: Writes a one-page brief. Use when someone asks for a brief.
---

# Brief writer

## Steps

1. Run \`python3 tools/collect.py\` to read the notes.
2. Save the brief to \`briefs/[name].md\`.
`;

const made: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
afterEach(() => {
  delete process.env.RERUNIX_SESSIONS_DIR;
  while (made.length) fs.rmSync(made.pop()!, { recursive: true, force: true });
});

function repo() {
  const root = tmp("rerunix-stage-repo-");
  const dir = path.join(root, ".claude", "skills", "brief-writer");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), SKILL);
  fs.mkdirSync(path.join(root, "tools"));
  fs.writeFileSync(path.join(root, "tools", "collect.py"), "print('notes')\n");
  fs.chmodSync(path.join(root, "tools", "collect.py"), 0o755);
  return { root, skill: { id: "brief-writer", name: "brief-writer", file: path.join(dir, "SKILL.md") } };
}

/** A log as Claude Code writes it: the skill loads only when the run's folder has it. */
function logFor(cwd: string, sessionId: string) {
  const loads = fs.existsSync(path.join(cwd, ".claude", "skills", "brief-writer", "SKILL.md"));
  const rows: object[] = [{ type: "user", sessionId, cwd, message: { content: "write the brief" } }];
  if (loads)
    rows.push(
      { type: "assistant", message: { model: "m", content: [{ type: "tool_use", id: "t1", name: "Skill", input: { skill: "brief-writer" } }] } },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "Launching skill: brief-writer" }] } },
      { type: "user", isMeta: true, message: { content: [{ type: "text", text: `Base directory for this skill: ${cwd}/.claude/skills/brief-writer\n\n# Brief writer` }] } },
    );
  rows.push({ type: "assistant", message: { model: "m", content: [{ type: "text", text: "Done." }] } });
  return rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
}

describe("runs started from the app", () => {
  it("reads claude -p's result: the session and what it cost; anything else is no result", () => {
    const out = JSON.stringify({ type: "result", session_id: "abc", total_cost_usd: 0.12, usage: { input_tokens: 10, cache_creation_input_tokens: 20, cache_read_input_tokens: 30, output_tokens: 5 } });
    expect(parseResult(`noise\n${out}\n`)).toEqual({ sessionId: "abc", cost: { usd: 0.12, tokens: { input: 10, cacheWrite: 20, cacheRead: 30, output: 5 } } });
    expect(parseResult(JSON.stringify({ session_id: "x" }))).toEqual({ sessionId: "x", cost: null });
    expect(parseResult("Error: not logged in")).toBeNull();
  });

  it("the same task is the same case, whatever blanks surround it", () => {
    expect(caseOf("Write the brief")).toBe(caseOf("  Write the brief \n"));
    expect(caseOf("Write the brief")).not.toBe(caseOf("Write a brief"));
  });

  it("a run's folder: with has the skill, without never does, and both get the files its steps name", () => {
    const { root, skill } = repo();
    const plan = stagePlan(skill, "write the brief", 2, root);
    expect(plan.total).toBe(4);
    expect(plan.files).toEqual(["tools/collect.py"]);
    expect(plan.allowed).toContain("Bash(python3 tools/collect.py:*)");
    expect(plan.perRun).toBeNull();
    const w = workspaceFor("with", skill, plan.files, root);
    const wo = workspaceFor("without", skill, plan.files, root);
    made.push(w, wo);
    expect(fs.existsSync(path.join(w, ".claude", "skills", "brief-writer", "SKILL.md"))).toBe(true);
    expect(fs.existsSync(path.join(wo, ".claude"))).toBe(false);
    for (const d of [w, wo]) {
      expect(fs.readFileSync(path.join(d, "tools", "collect.py"), "utf8")).toBe("print('notes')\n");
      expect(fs.statSync(path.join(d, "tools", "collect.py")).mode & 0o111).not.toBe(0);
    }
  });

  it("a file a step names that is not in the repo is reported, never copied", () => {
    const { root, skill } = repo();
    fs.rmSync(path.join(root, "tools"), { recursive: true });
    const plan = stagePlan(skill, "write the brief", 1, root);
    expect(plan.files).toEqual([]);
    expect(plan.missing.map((m) => m.path)).toEqual(["tools/collect.py"]);
  });

  it("runs each side, judges each run from its own log, keeps the cost, and removes the folders", async () => {
    const { root, skill } = repo();
    const logs = tmp("rerunix-stage-logs-");
    process.env.RERUNIX_SESSIONS_DIR = logs;
    const seen: string[] = [];
    let n = 0;
    const sides: string[] = [];
    const fake: Runner = async (cwd, prompt, allowed, side) => {
      seen.push(cwd);
      sides.push(side);
      expect(prompt).toBe("write the brief");
      expect(allowed).toContain("Skill");
      const id = `s${++n}`;
      fs.mkdirSync(path.join(logs, "proj"), { recursive: true });
      fs.writeFileSync(path.join(logs, "proj", `${id}.jsonl`), logFor(cwd, id));
      return { sessionId: id, cost: { usd: 0.5, tokens: { input: 1, cacheWrite: 2, cacheRead: 3, output: 4 } } };
    };
    const plan = stagePlan(skill, "write the brief", 1, root);
    const { job, done } = startStage(plan, skill, root, fake);
    expect(runningStage("brief-writer", root)?.id).toBe(job.id);
    const end = await done;
    expect(end.finishedAt).toBeTruthy();
    expect(end.runs.map((r) => [r.side, r.state, r.fair, r.usd])).toEqual([["with", "judged", true, 0.5], ["without", "judged", true, 0.5]]);
    expect(sides.sort()).toEqual(["with", "without"]);
    expect(readStage(job.id, root)?.finishedAt).toBe(end.finishedAt);
    expect(runningStage("brief-writer", root)).toBeNull();
    for (const d of seen) expect(fs.existsSync(d)).toBe(false);
    const kept = readRuns("brief-writer", root);
    expect(kept.map((v) => [v.side, v.loaded, v.case, v.cost?.usd])).toEqual(
      expect.arrayContaining([["with", true, caseOf("write the brief"), 0.5], ["without", false, caseOf("write the brief"), 0.5]]),
    );
    // The next estimate comes from these runs, and the task offered first is the one just run.
    expect(stagePlan(skill, "write the brief", 1, root).perRun).toEqual({ usd: 0.5, tokens: 10, from: 2 });
    expect(firstPrompt(skill, root)).toBe("write the brief");
  });

  it("runs without the skill in safe mode with the Skill tool blocked, and with the skill as before", () => {
    const allowed = ["Skill", "Read", "Write"];
    const without = claudeArgs("do it", allowed, "without");
    expect(without).toContain("--safe-mode");
    expect(without.slice(without.indexOf("--disallowedTools"), without.indexOf("--disallowedTools") + 2)).toEqual(["--disallowedTools", "Skill"]);
    expect(without.slice(without.indexOf("--allowedTools") + 1)).toEqual(["Read", "Write"]);
    const withSkill = claudeArgs("do it", allowed, "with");
    expect(withSkill).not.toContain("--safe-mode");
    expect(withSkill).not.toContain("--disallowedTools");
    expect(withSkill.slice(withSkill.indexOf("--allowedTools") + 1)).toEqual(allowed);
  });

  it("a run without the skill where another skill loads is not a fair run, says why, and is not counted", async () => {
    const { root, skill } = repo();
    const logs = tmp("rerunix-stage-logs-");
    process.env.RERUNIX_SESSIONS_DIR = logs;
    let n = 0;
    const fake: Runner = async (cwd, _prompt, _allowed, side) => {
      const id = `u${++n}`;
      let log = logFor(cwd, id);
      if (side === "without") log = log.replace('"content":"Done."', '"content":"Done."').replace(/\n$/, "\n" + JSON.stringify({ type: "assistant", message: { model: "m", content: [{ type: "tool_use", id: "t9", name: "Skill", input: { skill: "tone-and-voice" } }] } }) + "\n");
      fs.mkdirSync(path.join(logs, "proj"), { recursive: true });
      fs.writeFileSync(path.join(logs, "proj", `${id}.jsonl`), log);
      return { sessionId: id, cost: null };
    };
    const end = await startStage(stagePlan(skill, "write the brief", 1, root), skill, root, fake).done;
    const without = end.runs.find((r) => r.side === "without")!;
    expect([without.state, without.fair]).toEqual(["judged", false]);
    expect(without.unfair).toMatch(/^The skill tone-and-voice loaded at log line \d+, in a run meant to have no skill\.$/);
    expect(end.runs.find((r) => r.side === "with")!.unfair).toBeUndefined();
  });

  it("a run that fails says why, keeps nothing, and the others still finish", async () => {
    const { root, skill } = repo();
    process.env.RERUNIX_SESSIONS_DIR = tmp("rerunix-stage-logs-");
    const fake: Runner = async () => {
      throw new Error("Claude Code (claude) is not on this machine's PATH.");
    };
    const end = await startStage(stagePlan(skill, "write the brief", 1, root), skill, root, fake).done;
    expect(end.runs.every((r) => r.state === "failed" && r.why?.includes("PATH"))).toBe(true);
    expect(readRuns("brief-writer", root)).toEqual([]);
  });

  it("a session log is found in whichever project folder Claude Code put it", () => {
    const logs = tmp("rerunix-stage-logs-");
    fs.mkdirSync(path.join(logs, "-private-var-x"), { recursive: true });
    fs.writeFileSync(path.join(logs, "-private-var-x", "abc.jsonl"), "{}\n");
    expect(logOf("abc", logs)).toBe(path.join(logs, "-private-var-x", "abc.jsonl"));
    expect(logOf("nope", logs)).toBeNull();
  });
});
