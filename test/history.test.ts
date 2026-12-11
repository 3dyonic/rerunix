/**
 * A skill's history (7.01 to 7.04), on a real git repo made for the test, with fixed commit dates.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { judgeContext, judgeRun, type RunVerdict } from "../src/core/judge";
import { changedSinceProof, folderRecord, gitBlobId, historyText, recentRecord, skillHistory, versionsSinceProof } from "../src/core/history";
import type { SessionEvent, SessionRead } from "../src/core/sessions";

const SKILL = `---
name: brief-writer
description: Writes a one-page brief. Use when someone asks for a brief.
---

# Brief writer

## Steps

1. Run \`python3 scripts/check.py\` on the draft.
2. Save the brief to \`briefs/[name].md\`.
`;

const BRIEF = "# Brief: standup time\n\nMove it to 10:00.\n";

function git(cwd: string, args: string[], date?: string) {
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) };
  return execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function repo() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rx-history-")));
  const dir = path.join(root, ".claude", "skills", "brief-writer");
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), SKILL);
  fs.writeFileSync(path.join(dir, "scripts", "check.py"), "print('ok')\n");
  fs.writeFileSync(path.join(dir, "LICENSE"), "MIT\n");
  git(root, ["init", "-q", "-b", "main"]);
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "skill"], "2030-01-01T09:00:00Z");
  return { root, dir, file: path.join(dir, "SKILL.md") };
}

let line = 0;
const ev = <T extends SessionEvent["type"]>(type: T, more: Omit<Extract<SessionEvent, { type: T }>, "type" | "line" | "turn" | "afterCompaction">): SessionEvent =>
  ({ type, line: ++line, turn: 1, afterCompaction: false, ...more }) as SessionEvent;

function run(root: string, id: string, events: SessionEvent[], more: Partial<SessionRead> = {}): SessionRead {
  return {
    id, file: `${id}.jsonl`, subagentFiles: [], startedAt: "2030-01-02T10:00:00.000Z", endedAt: "2030-01-02T11:00:00.000Z", cwd: root,
    models: ["claude-opus-5-5"], versions: ["2.1.272"], skillsListed: ["brief-writer"], events, lines: line, notRead: 0, notReadTypes: [],
    prompts: 1, replies: 1, compactions: 0, ...more,
  };
}

function goodRun(root: string, file: string, id = "run-good-1") {
  const ctx = judgeContext({ id: "brief-writer", name: "brief-writer", file }, root);
  return judgeRun(ctx, {
    source: "live",
    side: "with",
    session: run(root, id, [
      ev("skill-loaded", { name: "brief-writer", by: "claude", at: "2030-01-02T10:05:00.000Z" }),
      ev("command", { command: "python3 scripts/check.py", failed: false }),
      ev("write", { file: "briefs/standup-time.md", added: BRIEF, failed: false, tool: "Write" }),
      ev("write", { file: "notes.md", added: "first\n", failed: false, tool: "Write" }),
      ev("write", { file: "notes.md", added: "second", replaced: "first", failed: false, tool: "Edit" }),
    ]),
  });
}

describe("the judge keeps what history needs, from the log and the folder", () => {
  it("records the run's time, versions, models, the skill's files and the files Claude wrote", () => {
    const { root, file } = repo();
    const v = goodRun(root, file);
    expect(v.ranAt).toBe("2030-01-02T10:05:00.000Z");
    expect(v.claudeVersions).toEqual(["2.1.272"]);
    expect(v.models).toEqual(["claude-opus-5-5"]);
    // Packaging files are not what Claude reads: a license change is no change to the skill.
    expect(Object.keys(v.folder!.files)).toEqual(["SKILL.md", "scripts/check.py"]);
    // A whole write keeps git's id of the text; a file edited after its write keeps none.
    expect(v.wrote).toEqual([
      { file: path.join(root, "briefs/standup-time.md"), logLine: expect.any(Number), blob: gitBlobId(BRIEF) },
      { file: path.join(root, "notes.md"), logLine: expect.any(Number) },
    ]);
  });

  it("git's id of a text is the one git itself gives", () => {
    const { root } = repo();
    fs.writeFileSync(path.join(root, "x.md"), BRIEF);
    expect(gitBlobId(BRIEF)).toBe(git(root, ["hash-object", "x.md"]));
  });
});

describe("7.01: whether the skill changed since it was last proven", () => {
  it("names each file changed, added or removed since the run that proved it", () => {
    const { root, dir, file } = repo();
    const v = goodRun(root, file);
    expect(changedSinceProof([v], folderRecord(dir))).toMatchObject({ changed: false, proof: { runId: "run-good-1", date: "2030-01-02" } });
    fs.writeFileSync(path.join(dir, "LICENSE"), "Apache-2.0\n");
    expect(changedSinceProof([v], folderRecord(dir)).changed).toBe(false);
    fs.writeFileSync(path.join(dir, "scripts", "check.py"), "print('stricter')\n");
    fs.mkdirSync(path.join(dir, "references"));
    fs.writeFileSync(path.join(dir, "references", "style.md"), "Short.\n");
    const c = changedSinceProof([v], folderRecord(dir));
    expect(c.changed).toBe(true);
    expect(c.files).toEqual({ changed: ["scripts/check.py"], added: ["references/style.md"], removed: [] });
  });

  it("does not guess: no proof, or a proof that kept no record of the files, is not checked", () => {
    const { root, dir, file } = repo();
    const v = goodRun(root, file);
    const failed: RunVerdict = { ...v, totals: { ...v.totals, failed: 1 } };
    expect(changedSinceProof([failed], folderRecord(dir))).toMatchObject({ proof: null, changed: null, notChecked: expect.stringMatching(/none that passed every check/) });
    const old: RunVerdict = { ...v, folder: undefined };
    expect(changedSinceProof([old], folderRecord(dir))).toMatchObject({ changed: null, notChecked: expect.stringMatching(/older Rerunix/) });
  });
});

describe("7.02: whether Claude Code or the model changed since it was last proven", () => {
  it("compares the run that proved it with the newest session here", () => {
    const { root, file } = repo();
    const v = goodRun(root, file);
    const same = versionsSinceProof([v], { claudeVersion: "2.1.272", models: ["claude-opus-5-5"], from: "2030-01-03" }, "not allowed");
    expect([same.claudeCode, same.models, same.notChecked]).toEqual(["same", "same", []]);
    const moved = versionsSinceProof([v], { claudeVersion: "2.1.280", models: ["claude-fable-5-2"], from: "2030-01-03" }, "not allowed");
    expect([moved.claudeCode, moved.models]).toEqual(["newer", "different"]);
    const back = versionsSinceProof([v], { claudeVersion: "2.1.200", models: ["claude-opus-5-5"], from: "2030-01-03" }, "not allowed");
    expect(back.claudeCode).toBe("older");
  });

  it("says what it could not read: sessions not allowed, none here, or a proof with no version", () => {
    const { root, file } = repo();
    const v = goodRun(root, file);
    expect(versionsSinceProof([v], null, "Rerunix may not read sessions.")).toMatchObject({ claudeCode: null, notChecked: ["Rerunix may not read sessions."] });
    expect(versionsSinceProof([v], { claudeVersion: null, models: [], from: null }, "x").notChecked).toEqual(["This repo has no session logs, so the version in use now is unknown."]);
    const old: RunVerdict = { ...v, claudeVersions: undefined };
    expect(versionsSinceProof([old], { claudeVersion: "2.1.272", models: ["claude-opus-5-5"], from: "2030-01-03" }, "x")).toMatchObject({ claudeCode: null, notChecked: [expect.stringMatching(/older Rerunix/)] });
  });
});

describe("7.03: the record over recent runs", () => {
  it("shows the last 10 runs of each source in time order, never added together, and marks a changed skill", () => {
    const { root, dir, file } = repo();
    const base = goodRun(root, file);
    const at = (i: number) => `2030-01-${String(i + 1).padStart(2, "0")}T10:00:00.000Z`;
    const live = Array.from({ length: 12 }, (_, i): RunVerdict => ({ ...base, runId: `live-${String(i).padStart(2, "0")}`, ranAt: at(i) }));
    // The skill changes before the 12th run.
    fs.writeFileSync(path.join(dir, "SKILL.md"), SKILL + "\n3. Ask for a review.\n");
    live[11] = { ...live[11], folder: folderRecord(dir) };
    const staged: RunVerdict = { ...base, runId: "staged-1", source: "staged", side: "without", fair: false, unfair: "The skill loaded in a run meant to be without it." };
    const r = recentRecord([...live].reverse().concat(staged));
    expect(r.map((s) => [s.source, s.total, s.shown.length])).toEqual([["staged-without", 1, 1], ["live", 12, 10]]);
    const shown = r[1].shown;
    expect(shown.map((x) => x.runId)).toEqual(live.slice(2).map((x) => x.runId));
    expect(shown.map((x) => x.skillChanged)).toEqual([false, false, false, false, false, false, false, false, false, true]);
    expect(r[0].shown[0]).toMatchObject({ fair: false, unfair: expect.stringMatching(/meant to be without/) });
  });
});

describe("7.04: what happened in git to the files Claude wrote with the skill", () => {
  it("follows each file: not committed, committed as written or changed, changed later, deleted", () => {
    const { root, dir, file } = repo();
    const v = goodRun(root, file);
    const at = (h: ReturnType<typeof skillHistory>, f: string) => h.work.files.find((x) => x.file === f)!.git;
    const history = () => skillHistory("brief-writer", dir, [v], null, "not allowed", root);

    // notes.md was committed once before the run: that commit is not what happened to Claude's work.
    fs.writeFileSync(path.join(root, "notes.md"), "older\n");
    git(root, ["add", "notes.md"]);
    git(root, ["commit", "-q", "-m", "old notes"], "2030-01-01T12:00:00Z");
    fs.mkdirSync(path.join(root, "briefs"));
    fs.writeFileSync(path.join(root, "briefs", "standup-time.md"), BRIEF);
    fs.writeFileSync(path.join(root, "notes.md"), "second\n");
    expect(at(history(), "notes.md")).toEqual({ state: "not committed", inWorkTree: true });
    expect(at(history(), "briefs/standup-time.md")).toEqual({ state: "not committed", inWorkTree: true });

    git(root, ["add", "briefs/standup-time.md"]);
    git(root, ["commit", "-q", "-m", "brief"], "2030-01-03T09:00:00Z");
    expect(at(history(), "briefs/standup-time.md")).toMatchObject({ state: "committed", date: "2030-01-03", asWritten: true, laterCommits: 0, now: "in the last commit" });

    fs.writeFileSync(path.join(root, "briefs", "standup-time.md"), BRIEF + "\nOwner: Dana.\n");
    git(root, ["add", "briefs/standup-time.md"]);
    git(root, ["commit", "-q", "-m", "owner"], "2030-01-04T09:00:00Z");
    git(root, ["rm", "-q", "briefs/standup-time.md"]);
    git(root, ["commit", "-q", "-m", "drop"], "2030-01-05T09:00:00Z");
    const gone = at(history(), "briefs/standup-time.md");
    expect(gone).toMatchObject({ state: "committed", asWritten: true, laterCommits: 2, now: "deleted", deletedIn: expect.stringMatching(/^[0-9a-f]{12}$/) });

    // Committed with changes to what Claude wrote; no whole write kept, so whether it is as written is unknown.
    git(root, ["add", "notes.md"]);
    git(root, ["commit", "-q", "-m", "notes"], "2030-01-06T09:00:00Z");
    expect(at(history(), "notes.md")).toMatchObject({ state: "committed", date: "2030-01-06", asWritten: null, laterCommits: 0 });

    // A whole write committed with changes is not "as written".
    const plan: RunVerdict = { ...v, wrote: [{ file: path.join(root, "plan.md"), logLine: 9, blob: gitBlobId("Ship it.\n") }] };
    fs.writeFileSync(path.join(root, "plan.md"), "Ship it on Friday.\n");
    git(root, ["add", "plan.md"]);
    git(root, ["commit", "-q", "-m", "plan"], "2030-01-07T09:00:00Z");
    expect(skillHistory("brief-writer", dir, [plan], null, "x", root).work.files[0].git).toMatchObject({ state: "committed", asWritten: false });

    const text = historyText(history()).join("\n");
    expect(text).toMatch(/briefs\/standup-time\.md \(run run-good on 2030-01-02, log line \d+\): committed in [0-9a-f]{12} on 2030-01-03, as Claude wrote it, changed in 2 later commits, deleted since in [0-9a-f]{12}/);
  });

  it("says when a file was written outside the repo, or the folder is not in git", () => {
    const { root, dir, file } = repo();
    const v = goodRun(root, file);
    const outside: RunVerdict = { ...v, wrote: [{ file: path.join(os.tmpdir(), "eval-run", "brief.md"), logLine: 3 }] };
    expect(skillHistory("brief-writer", dir, [outside], null, "x", root).work.files[0].git).toEqual({ notChecked: expect.stringMatching(/outside this repo/) });
    const plain = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rx-nogit-")));
    expect(skillHistory("brief-writer", dir, [v], null, "x", plain).work.notChecked).toContain("This folder is not in git, so what happened to the files can't be read.");
  });
});
