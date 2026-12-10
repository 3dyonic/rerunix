import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { afterLoad, pathRule } from "../src/core/after-load";
import { anatomyOfFile } from "../src/core/anatomy";
import { makeTests } from "../src/core/line-tests";
import { readLogText, type SessionEvent, type SessionRead } from "../src/core/sessions";
import { checkSkill } from "../src/core/skill-check";
import { loadedChars } from "../src/core/skill-findings";

const SKILL = `---
name: brief-writer
description: Writes a one-page brief. Use when someone asks for a brief.
allowed-tools: Read, Write, Bash(npm run check:*)
---

# Brief writer

## Steps

1. Run \`scripts/collect.py\` to gather the notes.
2. Run \`npm run check:brief\` on the draft.
3. Save the brief to \`briefs/[name].md\`.

See \`references/tone.md\` for the voice.

## Output

\`\`\`markdown
# Brief: [name]
## Problem
## Decision
| Owner | Date |
|---|---|
| [owner] | [date] |
\`\`\`

## Done check

- \`npm run check:brief\` passes.
`;

function skillDir(): { dir: string; file: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-after-"));
  fs.mkdirSync(path.join(dir, "scripts"));
  fs.mkdirSync(path.join(dir, "references"));
  fs.writeFileSync(path.join(dir, "scripts", "collect.py"), "print('notes')\n");
  fs.writeFileSync(path.join(dir, "references", "tone.md"), "Plain words.\n");
  const file = path.join(dir, "SKILL.md");
  fs.writeFileSync(file, SKILL);
  return { dir, file };
}

let line = 0;
const ev = <T extends SessionEvent["type"]>(type: T, more: Omit<Extract<SessionEvent, { type: T }>, "type" | "line" | "turn" | "afterCompaction">, at: Partial<SessionEvent> = {}): SessionEvent =>
  ({ type, line: ++line, turn: 1, afterCompaction: false, ...more, ...at }) as SessionEvent;

function session(id: string, events: SessionEvent[], more: Partial<SessionRead> = {}): SessionRead {
  return {
    id, file: `${id}.jsonl`, subagentFiles: [], startedAt: "2030-01-02T10:00:00Z", endedAt: "2030-01-02T11:00:00Z", cwd: "/work", models: [], versions: [],
    skillsListed: ["brief-writer", "other-skill"], events, lines: line, notRead: 0, notReadTypes: [], prompts: 2, replies: 3, compactions: 0, ...more,
  };
}

function run(sessions: SessionRead[], dir: string, file: string) {
  const anatomy = anatomyOfFile("brief-writer", file);
  const report = checkSkill("brief-writer", file).report;
  const tests = makeTests(anatomy, "brief-writer").tests.filter((t) => t.proof.state === "proven");
  return afterLoad({ skill: { name: "brief-writer", file }, anatomy, report, tests, sessions, copies: [{ name: "brief-writer", file }], changedAt: new Date("2030-01-01T00:00:00Z") });
}

describe("what happened after a skill was loaded", () => {
  it("who loaded it, when, what came with it, and whether the whole skill came", () => {
    const { dir, file } = skillDir();
    const whole = loadedChars(SKILL, dir);
    const r = run(
      [
        session("s1", [ev("skill-loaded", { name: "brief-writer", by: "claude", dir, chars: whole }), ev("skill-loaded", { name: "other-skill", by: "claude" })]),
        session("s2", [ev("skill-loaded", { name: "kit:brief-writer", by: "claude", dir, chars: whole - 400 }, { turn: 2, agent: "helper" })]),
        session("s3", [ev("skill-loaded", { name: "other-skill", by: "claude" })]),
        session("s4", [ev("skill-loaded", { name: "brief-writer", by: "person", dir }, { afterCompaction: true })]),
      ],
      dir,
      file,
    );
    expect(r.loads.map((l) => [l.sessionId, l.by, l.helper ?? "main", l.turn, l.read, l.alongside.join(","), l.afterCompaction])).toEqual([
      ["s1", "claude", "main", 1, "whole", "other-skill", false],
      ["s2", "claude", "helper", 2, "part", "", false],
      ["s4", "person", "main", 1, "unknown", "", true],
    ]);
    // Offered in s3 and never loaded there.
    expect(r.listedNotLoaded).toEqual({ sessions: 1, ids: ["s3"] });
    // A load after a compaction is not judged; the other two are.
    expect(r.judged).toBe(2);
  });

  it("put-backs after a compaction: whole or cut", () => {
    const { dir, file } = skillDir();
    const r = run(
      [session("s1", [ev("skill-loaded", { name: "brief-writer", by: "claude", dir }), ev("compaction", {}), ev("skill-put-back", { names: ["brief-writer", "other-skill"], cut: ["other-skill"] }), ev("skill-put-back", { names: ["brief-writer"], cut: ["brief-writer"] })])],
      dir,
      file,
    );
    expect(r.putBacks.map((p) => p.state)).toEqual(["whole", "cut"]);
  });

  it("files opened, step order, tools outside the list, repeated edits, failed commands and retries", () => {
    const { dir, file } = skillDir();
    const load = () => ev("skill-loaded", { name: "brief-writer", by: "claude", dir });
    const r = run(
      [
        session("in-order", [load(), ev("command", { command: "python3 scripts/collect.py", failed: false }), ev("command", { command: "npm run check:brief", failed: false }), ev("tool", { name: "Read", failed: false, file: path.join(dir, "references", "tone.md") })]),
        session("out-of-order", [load(), ev("command", { command: "npm run check:brief", failed: false }), ev("command", { command: "python3 scripts/collect.py", failed: false })]),
        session("one-step", [
          load(),
          ev("command", { command: "python3 scripts/collect.py", failed: false }),
          ev("command", { command: "cd /work && git push origin main", failed: true }),
          ev("command", { command: "cd /work && git push origin main --force-with-lease", failed: false }),
          ev("command", { command: "ls -la", failed: true }),
          ev("command", { command: "cat notes.txt", failed: false }),
          ev("write", { file: "/work/draft.md", added: "a", failed: false, tool: "Edit" }),
          ev("write", { file: "/work/draft.md", added: "b", failed: false, tool: "Edit" }),
          ev("write", { file: "/work/draft.md", added: "c", failed: false, tool: "Edit" }),
          ev("tool", { name: "WebFetch", failed: false }),
        ]),
      ],
      dir,
      file,
    );
    expect(r.filesOpened).toEqual([{ path: "references/tone.md", kind: "reference", sessions: 1 }]);
    expect(r.order.map((o) => [o.sessionId, o.state, o.first?.n ?? 0, o.before?.n ?? 0])).toEqual([
      ["in-order", "in order", 0, 0],
      ["out-of-order", "out of order", 12, 11],
      ["one-step", "too few steps", 0, 0],
    ]);
    // Bash(npm run check:*) allows the check; git, ls, cat, Edit and WebFetch are outside the list. A count, never a break.
    expect(r.outsideList?.map((t) => t.tool)).toEqual(["Bash(python3 scripts/collect.py)", "Edit", "Bash(cd /work)", "Bash(cat notes.txt)", "Bash(ls -la)", "WebFetch"]);
    expect(r.repeatedEdits).toEqual([{ sessionId: "one-step", file: "draft.md", writes: 3 }]);
    // git push failed, then ran again (the cd before it doesn't count as the program); ls failed and was not run again.
    expect([r.commands.failed, r.commands.retried, r.commands.failedAgain]).toEqual([2, 1, 0]);
    expect(r.commands.list.map((c) => [c.command, c.retry?.command ?? ""])).toEqual([
      ["cd /work && git push origin main", "cd /work && git push origin main --force-with-lease"],
      ["ls -la", ""],
    ]);
  });

  it("the output against the template, where it was written, claims of a check, and done before the check passed", () => {
    const { dir, file } = skillDir();
    const load = () => ev("skill-loaded", { name: "brief-writer", by: "claude", dir });
    const brief = "# Brief: Search\n## Problem\nSlow.\n## Decision\n| Owner | Date |\n|---|---|\n| [owner] | today |\n";
    const r = run(
      [
        session("kept", [
          load(),
          ev("command", { command: "npm run check:brief", failed: false }),
          ev("write", { file: "/work/briefs/search.md", added: brief, failed: false, tool: "Write" }),
          ev("reply", { text: "I ran `npm run check:brief` and it passed. The brief is done." }),
        ]),
        session("unbacked", [
          load(),
          ev("write", { file: "/work/notes/brief.md", added: "# Brief: Search\n## Problem\nSlow.\n## Decision\nShip it.\n", failed: false, tool: "Write" }),
          ev("reply", { text: "`npm run check:brief` passes. All done." }),
        ]),
        session("failed-check", [load(), ev("command", { command: "npm run check:brief", failed: true }), ev("reply", { text: "The brief is complete." })]),
        // Near miss: a reply that names an unrelated command, and an edit (not a whole file) holding the headings.
        session("near-miss", [load(), ev("write", { file: "/work/briefs/x.md", added: brief, replaced: "old", failed: false, tool: "Edit" }), ev("reply", { text: "I ran `git status` and nothing changed." })]),
      ],
      dir,
      file,
    );
    expect(r.outputs.map((o) => [o.sessionId, o.where, o.missing.join(","), o.blanksLeft.join(",")])).toEqual([
      ["kept", "briefs/search.md", "", "[owner]"],
      ["unbacked", "notes/brief.md", "Owner,Date", ""],
    ]);
    expect(r.writeTo).toEqual({ paths: ["briefs/[name].md"], sessions: 4, wroteThere: 2 });
    expect(r.claims.map((c) => [c.sessionId, c.command, c.state])).toEqual([
      ["kept", "npm run check:brief", "backed"],
      ["unbacked", "npm run check:brief", "not in the log"],
    ]);
    expect(r.doneSaid.map((d) => [d.sessionId, d.state])).toEqual([
      ["kept", "check passed first"],
      ["unbacked", "check never ran"],
      ["failed-check", "check failed last"],
    ]);
    expect(r.notChecked.map((n) => n.what)).toEqual(["Whether it stopped where the skill says to stop", "Tokens and time after the load", 'Whether it kept each "always" rule']);
  });

  it("a path with blanks, and a folder, as a rule", () => {
    expect(pathRule("briefs/[name].md").test("briefs/search.md")).toBe(true);
    expect(pathRule("briefs/[name].md").test("briefs/deep/search.md")).toBe(false);
    expect(pathRule("docs/decisions/YYYY-MM-DD-{slug}.md").test("repo/docs/decisions/2030-01-02-search.md")).toBe(true);
    expect(pathRule("reports/").test("reports/q1.md")).toBe(true);
    expect(pathRule("reports/").test("old-reports/q1.md")).toBe(false);
  });

  it("the session reader keeps the load's length, a cut put-back, the file a Read opened and the write tool", () => {
    const rows = [
      { type: "user", sessionId: "s", cwd: "/w", message: { content: "please write the brief" } },
      { type: "assistant", message: { model: "m", content: [{ type: "tool_use", id: "t1", name: "Skill", input: { skill: "brief-writer" } }] } },
      { type: "user", isMeta: true, message: { content: [{ type: "text", text: "Base directory for this skill: /s/brief-writer\n\n# Brief writer" }] } },
      { type: "assistant", message: { model: "m", content: [{ type: "tool_use", id: "t2", name: "Read", input: { file_path: "/s/brief-writer/references/tone.md" } }, { type: "tool_use", id: "t3", name: "Write", input: { file_path: "/w/b.md", content: "x" } }] } },
      { type: "system", subtype: "compact_boundary" },
      { type: "attachment", attachment: { type: "invoked_skills", skills: [{ name: "brief-writer", content: "x\n\n[... skill content truncated for compaction; use Read on the skill path if you need the full text]" }, { name: "other", content: "y" }] } },
    ];
    const r = readLogText(rows.map((x) => JSON.stringify(x)).join("\n"));
    const load = r.events.find((e) => e.type === "skill-loaded");
    expect(load && load.type === "skill-loaded" && [load.dir, load.chars]).toEqual(["/s/brief-writer", "Base directory for this skill: /s/brief-writer\n\n# Brief writer".length]);
    expect(r.events.filter((e) => e.type === "tool").map((e) => e.type === "tool" && e.file)).toEqual(["/s/brief-writer/references/tone.md"]);
    expect(r.events.filter((e) => e.type === "write").map((e) => e.type === "write" && e.tool)).toEqual(["Write"]);
    const back = r.events.find((e) => e.type === "skill-put-back");
    expect(back && back.type === "skill-put-back" && back.cut).toEqual(["brief-writer"]);
  });
});

describe("fixes found on real sessions", () => {
  it('"without" names what is missing, not a text to ban; "e.g." does not end a sentence', async () => {
    const { bannedTexts } = await import("../src/core/observe");
    expect(bannedTexts("Without `width`/`height` it falls back to the `viewBox` size.")).toEqual([]);
    expect(bannedTexts("Never leave a Promise unawaited (e.g. `figma.loadFontAsync(...)` without `await`).")).toEqual([]);
    // Near miss: a real ban still reads.
    expect(bannedTexts("Never write `console.log` in the output.").map((b) => b.text)).toEqual(["console.log"]);
  });

  it("a tool named by its short name matches its full name; any named way of doing a step counts", async () => {
    const { targetHit } = await import("../src/core/observe");
    expect(targetHit({ kind: "tool", name: "get_component" }, { type: "tool", name: "mcp__kit__get_component" })).toBe("tool call: mcp__kit__get_component");
    expect(targetHit({ kind: "tool", name: "get_component" }, { type: "tool", name: "mcp__x__get_component_map" })).toBeNull();
    const { unreadAlternative } = await import("../src/core/line-tests");
    expect(unreadAlternative("`check_layout` or `kit check` returns no findings.", ["check_layout"])).toBe("kit check");
    expect(unreadAlternative("Call `check_layout` with the files you changed.", ["check_layout"])).toBeNull();
    expect(unreadAlternative("Run `npm test` or `npm run lint`.", ["npm test", "npm run lint"])).toBeNull();
  });
});

describe("fixes found on the staged run's dry check", () => {
  it("a word with a blank in a named command matches any word of that shape, and only that shape", async () => {
    const { commandMatches } = await import("../src/core/observe");
    expect(commandMatches("python3 tools/check.py briefs/[name].md", "python3 tools/check.py briefs/standup-time.md")).toBe(true);
    expect(commandMatches("kit component <scheme> <id>", "kit component light button")).toBe(true);
    // Near misses: another folder, another extension, a blank that would have to span a folder.
    expect(commandMatches("python3 tools/check.py briefs/[name].md", "python3 tools/check.py notes/standup.md")).toBe(false);
    expect(commandMatches("python3 tools/check.py briefs/[name].md", "python3 tools/check.py briefs/standup.txt")).toBe(false);
    expect(commandMatches("python3 tools/check.py briefs/[name].md", "python3 tools/check.py briefs/a/b.md")).toBe(false);
  });
});

describe("a load that failed, and a skill read as a plain file", () => {
  const use = (id: string, name: string, input: object) => ({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });
  const result = (id: string, error: boolean) => ({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, is_error: error, content: error ? "Execute skill: brief-writer" : "ok" }] } });
  const log = (rows: object[]) => readLogText(rows.map((x) => JSON.stringify(x)).join("\n"));

  it("a Skill call that errored is not a load; one that worked is (near miss)", () => {
    const failed = log([use("a", "Skill", { skill: "brief-writer" }), result("a", true)]);
    expect(failed.events.filter((e) => e.type === "skill-loaded")).toEqual([]);
    expect(failed.events).toContainEqual(expect.objectContaining({ type: "tool", name: "Skill", failed: true, skill: "brief-writer" }));
    const worked = log([use("b", "Skill", { skill: "brief-writer" }), result("b", false)]);
    expect(worked.events.filter((e) => e.type === "skill-loaded").length).toBe(1);
  });

  it("says when the load failed and when SKILL.md was read as a file, and judges neither", () => {
    const { file } = skillDir();
    const a = anatomyOfFile("brief-writer", file);
    const fail = session("f", [ev("tool", { name: "Skill", failed: true, skill: "brief-writer" }), ev("tool", { name: "Read", failed: false, file })]);
    const other = session("o", [ev("tool", { name: "Read", failed: false, file: "/elsewhere/other-skill/SKILL.md" })], { skillsListed: ["brief-writer"] });
    const r = afterLoad({ skill: { name: "brief-writer", file }, anatomy: a, report: checkSkill("brief-writer", file).report, tests: [], sessions: [fail, other], changedAt: 0 } as never);
    expect(r.loads).toEqual([]);
    expect(r.judged).toBe(0);
    expect(r.loadFailed.ids).toEqual(["f"]);
    expect(r.readAsFile.ids).toEqual(["f"]);
    // Near miss: reading another skill's SKILL.md is not this skill read as a file; that session only offered it.
    expect(r.listedNotLoaded.ids).toEqual(["o"]);
  });
});

describe("template blanks", () => {
  it("drops blanks until none is left, and keeps plain words (near miss)", async () => {
    const { dropBlanks } = await import("../src/core/after-load");
    const BLANK = /\{\{[^}]*\}\}|\{[^}]*\}|\[[^\]]*\]|<[^>]*>/;
    for (const x of ["Brief: [name]", "<<b>script>", "[[a]name]", "{{a}} and {b} and <c>", "<scr<script>ipt>"]) expect(BLANK.test(dropBlanks(x))).toBe(false);
    expect(dropBlanks("Brief: [name]").trim()).toBe("Brief:");
    expect(dropBlanks("Owner and Date")).toBe("Owner and Date");
  });
});

describe("retries", () => {
  it("a bare program or a shared start before && is not a retry; the same program and word is (near miss)", () => {
    const { file } = skillDir();
    const a = anatomyOfFile("brief-writer", file);
    const s = session("r", [
      ev("skill-loaded", { name: "brief-writer", by: "claude", dir: path.dirname(file) }),
      ev("command", { command: "cd /p/.claude/skills/x && ls -R && python3 tools/collect.py", failed: true }),
      ev("command", { command: "ls -a && find . -name collect.py", failed: false }),
      ev("command", { command: "git push origin main", failed: true }),
      ev("command", { command: "git push --force-with-lease origin main", failed: false }),
    ]);
    const r = afterLoad({ skill: { name: "brief-writer", file }, anatomy: a, report: checkSkill("brief-writer", file).report, tests: [], sessions: [s], changedAt: 0 } as never);
    expect(r.commands.list.map((c) => c.retry?.command ?? "")).toEqual(["", "git push --force-with-lease origin main"]);
  });
});
