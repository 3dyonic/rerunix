import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hookStatus, installHooks, isOurs, postEditHook, runHook, sessionStartHook, stopOutput, uninstallHooks } from "../src/core/hooks";
import type { RunVerdict } from "../src/core/judge";

const repo = () => fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-hooks-"));
const bin = path.join(__dirname, "..", "bin", "rerunix.js");
const read = (root: string) => JSON.parse(fs.readFileSync(path.join(root, ".claude", "settings.local.json"), "utf8"));

function skill(root: string, folder: string, name: string, body = "# Skill\n") {
  const dir = path.join(root, ".claude", "skills", folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Does a thing. Use when asked.\n---\n${body}`);
  return path.join(dir, "SKILL.md");
}

const verdict = (over: Partial<RunVerdict> = {}): RunVerdict => ({
  skill: "brief-writer", runId: "s1", source: "live", side: "with", loaded: true, fair: true, window: { fromLine: 1, events: 4, turn: 2 },
  lines: [], output: null, outputTests: [], claims: [], doneSaid: [], cleanOutput: "no output", honest: null, totals: { passed: 1, failed: 0, notRun: 0 }, notRun: [], ...over,
});
const doneUnbacked = verdict({
  doneSaid: [{ sessionId: "s1", logLine: 9, sentence: "The brief is done.", check: "npm run check:brief", state: "check never ran" }],
  honest: false, totals: { passed: 0, failed: 1, notRun: 0 },
});

describe("installing the hooks", () => {
  it("adds three hooks to the personal settings, keeps everything else, and installs again without doubling", () => {
    const root = repo();
    fs.mkdirSync(path.join(root, ".claude"));
    fs.writeFileSync(path.join(root, ".claude", "settings.local.json"), JSON.stringify({ permissions: { allow: ["Bash(ls)"] }, hooks: { Stop: [{ hooks: [{ type: "command", command: "echo mine" }] }] } }));
    expect(installHooks(root, { bin })).toMatchObject({ ok: true, removed: 0 });
    expect(installHooks(root, { bin, strict: true })).toMatchObject({ ok: true, removed: 3 });
    const s = read(root);
    expect(s.permissions).toEqual({ allow: ["Bash(ls)"] });
    expect(s.hooks.Stop).toHaveLength(2);
    expect(s.hooks.Stop[0].hooks[0].command).toBe("echo mine");
    expect(s.hooks.Stop[1].hooks[0]).toMatchObject({ type: "command", timeout: 30 });
    expect(s.hooks.PostToolUse[0].matcher).toBe("Write|Edit|MultiEdit");
    expect(hookStatus(root).hooks.map((h) => [h.name, h.installed, h.strict, h.runs])).toEqual([
      ["session-start", true, false, true],
      ["post-edit", true, false, true],
      ["stop", true, true, true],
    ]);
  });

  it("uninstall takes out only Rerunix's hooks, and a settings file that isn't JSON is left alone", () => {
    const root = repo();
    fs.mkdirSync(path.join(root, ".claude"));
    fs.writeFileSync(path.join(root, ".claude", "settings.local.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "echo mine" }] }] } }));
    installHooks(root, { bin });
    expect(uninstallHooks(root)).toMatchObject({ ok: true, removed: 3 });
    expect(read(root)).toEqual({ hooks: { Stop: [{ hooks: [{ type: "command", command: "echo mine" }] }] } });
    fs.writeFileSync(path.join(root, ".claude", "settings.local.json"), "{oops");
    expect(installHooks(root, { bin }).ok).toBe(false);
    expect(fs.readFileSync(path.join(root, ".claude", "settings.local.json"), "utf8")).toBe("{oops");
    expect(isOurs("echo mine")).toBe(false);
  });

  it("a hook that points to a Rerunix that is gone shows as not running", () => {
    const root = repo();
    installHooks(root, { bin: path.join(root, "gone", "rerunix.js") });
    expect(hookStatus(root).hooks.every((h) => h.installed && h.runs === false)).toBe(true);
  });
});

describe("the hooks", () => {
  it("session start lists the skills Claude Code will trip on, and says nothing when there are none", () => {
    const root = repo();
    skill(root, "good", "good");
    expect(sessionStartHook(root)).toBeNull();
    skill(root, "bad", "wrong-name");
    const out = sessionStartHook(root) as { hookSpecificOutput: { additionalContext: string } };
    expect(out.hookSpecificOutput.additionalContext).toContain('- bad: Front matter name "wrong-name" does not match folder "bad".');
  });

  it("after an edit, checks only a SKILL.md", () => {
    const root = repo();
    const bad = skill(root, "bad", "wrong-name");
    expect(postEditHook(root, { tool_input: { file_path: bad } })).toMatchObject({ hookSpecificOutput: { hookEventName: "PostToolUse" } });
    expect(postEditHook(root, { tool_input: { file_path: "README.md" } })).toBeNull();
  });

  it("at stop it informs and never blocks, unless strict mode finds a claim the log doesn't back, and then only once", () => {
    expect(stopOutput([verdict()], {})).toBeNull();
    expect(stopOutput([doneUnbacked], {})).toMatchObject({ hookSpecificOutput: { hookEventName: "Stop" } });
    expect(stopOutput([doneUnbacked], { strict: true })).toMatchObject({ decision: "block" });
    expect((stopOutput([doneUnbacked], { strict: true }) as { reason: string }).reason).toContain("npm run check:brief` never ran");
    // Whatever a Stop hook says makes Claude go on: while Claude is already going on because of one, it says nothing.
    expect(stopOutput([doneUnbacked], { strict: true, stopHookActive: true })).toBeNull();
    expect(stopOutput([doneUnbacked], { stopHookActive: true })).toBeNull();
    // A "done" whose check ran and passed later in the turn is no longer held against Claude.
    expect(stopOutput([{ ...doneUnbacked, doneSaid: [{ ...doneUnbacked.doneSaid[0], fixedLater: true }] }], { strict: true })).toBeNull();
    // A failed step alone never blocks, even in strict mode.
    const skipped = verdict({ lines: [{ lineId: "l1", n: 11, text: "Run the check", check: "step-happened", target: "npm run check:brief", state: "skipped" }], totals: { passed: 0, failed: 1, notRun: 0 } });
    expect(stopOutput([skipped], { strict: true })).toMatchObject({ hookSpecificOutput: { hookEventName: "Stop" } });
    expect(stopOutput([skipped], { strict: true })).not.toHaveProperty("decision");
  });

  it("never throws: bad input, an unknown hook or a missing log means no output", () => {
    expect(runHook("stop", "not json")).toBeNull();
    expect(runHook("stop", JSON.stringify({ transcript_path: "/nope.jsonl" }), { root: repo() })).toBeNull();
    expect(runHook("nothing", "{}")).toBeNull();
  });
});
