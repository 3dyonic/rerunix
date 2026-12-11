import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hookProof, hookStatus, installHooks, isOurs, postEditHook, proofText, runHook, sessionStartHook, stopOutput, uninstallHooks } from "../src/core/hooks";
import { readLogText, type SessionRead } from "../src/core/sessions";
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

describe("what the hooks did, from the session logs", () => {
  const ours = (name: string) => `/usr/bin/node /opt/rerunix/bin/rerunix.js hook ${name}`;
  const at = (n: number) => `2026-01-01T10:00:0${n}.000Z`;
  const attach = (n: number, a: Record<string, unknown>) => JSON.stringify({ type: "attachment", timestamp: at(n), sessionId: "s1", cwd: "/repo", attachment: a });
  const summary = (n: number, toolUseID: string, infos: Record<string, unknown>[], failed: number[] = []) =>
    JSON.stringify({ type: "system", subtype: "stop_hook_summary", timestamp: at(n), sessionId: "s1", cwd: "/repo", toolUseID, hookCount: infos.length, hookInfos: infos, failedHookErrorIndexes: failed });
  const log = [
    attach(1, { type: "hook_success", hookName: "SessionStart:startup", hookEvent: "SessionStart", toolUseID: "a", command: ours("session-start"), exitCode: 0, durationMs: 2800 }),
    // Someone else's hook is not Rerunix's, and context a hook added is not a run.
    attach(2, { type: "hook_success", hookName: "SessionStart:startup", hookEvent: "SessionStart", toolUseID: "a", command: "other-tool start", exitCode: 0, durationMs: 50 }),
    attach(2, { type: "hook_additional_context", hookName: "SessionStart", hookEvent: "SessionStart", toolUseID: "SessionStart", content: ["x"] }),
    // A Stop hook is written twice, as its own entry and in the summary: it counts once.
    attach(3, { type: "hook_success", hookName: "Stop", hookEvent: "Stop", toolUseID: "t1", command: ours("stop"), exitCode: 0, durationMs: 200 }),
    summary(3, "t1", [{ command: ours("stop"), durationMs: 200 }, { command: "other-tool stop" }]),
    // An older summary with no time, and one that failed.
    summary(4, "t2", [{ command: ours("stop") }]),
    summary(5, "t3", [{ command: ours("stop"), durationMs: 400 }], [0]),
    attach(6, { type: "hook_blocking_error", hookName: "Stop", hookEvent: "Stop", toolUseID: "t4", blockingError: { blockingError: "no", command: ours("stop") } }),
    attach(7, { type: "hook_cancelled", hookName: "PostToolUse:Edit", hookEvent: "PostToolUse", toolUseID: "e1", command: ours("post-edit"), durationMs: 30000, timedOut: true, timeoutMs: 30000 }),
  ].join("\n");
  const session = (id: string, text: string): SessionRead => ({ id, file: `/logs/${id}.jsonl`, hooks: readLogText(text).hooks } as SessionRead);

  it("reads each run once, with how it ended and how long it took", () => {
    const runs = readLogText(log).hooks;
    expect(runs).toHaveLength(8);
    expect(runs.filter((r) => r.event === "Stop" && r.command === ours("stop")).map((r) => [r.outcome, r.ms ?? null])).toEqual([["ran", 200], ["ran", null], ["failed", 400], ["blocked", null]]);
    expect(runs.find((r) => r.event === "PostToolUse")).toMatchObject({ outcome: "timed out", ms: 30000, line: 9 });
  });

  it("counts only Rerunix's hooks, per hook, with the sample and where the last run is written", () => {
    const p = hookProof([session("s1", log), session("s2", attach(8, { type: "hook_success", hookEvent: "SessionStart", toolUseID: "b", command: ours("session-start"), exitCode: 0, durationMs: 3000 }))]);
    expect(p.sessionsRead).toBe(2);
    const [start, edit, stop] = p.hooks;
    expect(start).toMatchObject({ name: "session-start", runs: 2, sessions: 2, timed: 2, totalMs: 5800, medianMs: 2900, longestMs: 3000, last: { file: "/logs/s2.jsonl", line: 1 } });
    expect(edit).toMatchObject({ runs: 1, notOk: { "timed out": 1 } });
    expect(stop).toMatchObject({ runs: 4, sessions: 1, timed: 2, totalMs: 600, medianMs: 300, notOk: { failed: 1, blocked: 1 } });
    const text = proofText(p).join("\n");
    expect(text).toContain("(2 sessions read)");
    expect(text).toContain("stop: ran 4 times in 1 session. A typical run took 300 ms (the median), the longest 400 ms, 600 ms in all (the log gives a time for 2 of 4 runs). Not ok: 1 failed, 1 blocked.");
    expect(text).not.toContain("other-tool");
  });

  it("says plainly when a hook has not run yet", () => {
    expect(proofText(hookProof([])).join("\n")).toContain("session-start: no run in the logs yet.");
  });
});
