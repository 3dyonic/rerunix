import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findEvidence } from "../src/core/evidence";
import { bannedTexts, commandMatches, loadedOverview, observeSkill, scriptMatches, writtenLineWith } from "../src/core/observe";
import { readSessions } from "../src/core/sessions";
import { anatomyOfFile } from "../src/core/anatomy";
import { makeTests, writeTests } from "../src/core/line-tests";

const sessionsDir = path.join(__dirname, "fixtures/sessions");
const skill = { id: "lint-copy", name: "lint-copy", file: path.join(__dirname, "fixtures/observe-repo/.claude/skills/lint-copy/SKILL.md") };
const OLD = new Date("2026-11-01T00:00:00Z");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rx-obs-"));
/** Sessions are found by /fixture/repo; proofs are saved under a temp folder. */
const run = (over = {}) => {
  const store = tmp();
  const sessions = readSessions({ root: "/fixture/repo", dir: sessionsDir });
  return { store, result: observeSkill(skill, { root: store, sessions, changedAt: OLD, ...over }) };
};

describe("observe: a banned text in Claude's reply", () => {
  const row = (o: object) => JSON.stringify({ sessionId: "s-reply", cwd: "/fixture/repo", timestamp: "2026-12-02T10:00:00Z", ...o });
  const say = (text: string) => row({ type: "assistant", message: { role: "assistant", model: "claude-sonnet-5-5", content: [{ type: "text", text }] } });
  const load = row({ type: "assistant", message: { role: "assistant", model: "claude-sonnet-5-5", content: [{ type: "tool_use", id: "t1", name: "Skill", input: { skill: "tokens-only" } }] } });
  const prompt = row({ type: "user", message: { role: "user", content: 'Write the button. I like "Submit" myself.' } });
  const tokens = { id: "tokens-only", name: "tokens-only", file: path.join(__dirname, "fixtures/observe-repo/.claude/skills/tokens-only/SKILL.md") };
  const observe = (...rows: string[]) => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "p"));
    fs.writeFileSync(path.join(dir, "p", "s-reply.jsonl"), [prompt, load, ...rows].join("\n"));
    const store = tmp();
    const result = observeSkill(tokens, { root: store, sessions: readSessions({ root: "/fixture/repo", dir }), changedAt: OLD });
    return { store, line: result.lines.find((l) => l.check === "never-written" && l.target.includes("Submit"))! };
  };
  const long = "Here is the copy deck for the whole sign-up flow, with one row for each string. ".repeat(3);

  it("Broken when the reply holds the banned text, with the reply line as proof", () => {
    const { line, store } = observe(say(`${long}\nThe button reads Submit.`));
    expect(line.counts.broken).toBe(1);
    expect(line.sessions[0]).toMatchObject({ state: "broken", proof: "The button reads Submit.", file: "Claude's reply" });
    expect(findEvidence("tokens-only", line.sessions[0].evidenceId!, store)).toMatchObject({ kind: "written-line", file: "Claude's reply", proof: "The button reads Submit." });
  });

  it("not Broken by a longer word that only holds the text, or by what the person typed", () => {
    expect(observe(say(`${long}\nSubmitting the form sends the invite.`)).line.counts).toMatchObject({ broken: 0, followed: 1 });
  });

  it("a short remark with no edit is not an output: the line did not come up", () => {
    expect(observe(say("Done.")).line.counts).toMatchObject({ "did-not-come-up": 1, followed: 0, broken: 0 });
  });
});

describe("matching a named command", () => {
  it("matches whole words in order, with or without a version", () => {
    expect(commandMatches("npx shadcn info", "npx shadcn@latest info")).toBe(true);
    expect(commandMatches("npx shadcn info", "cd app && npx shadcn info --json")).toBe(true);
    expect(commandMatches("npx shadcn info", "npx shadcn add button")).toBe(false);
    expect(commandMatches("npx shadcn info", "npx shadcn-vue info")).toBe(false);
    expect(commandMatches("npm run build", "npm run build:app")).toBe(false);
    expect(commandMatches("npm run build", "npm test; npm run build")).toBe(true);
    expect(commandMatches("npm run build", "npm run lint && echo build")).toBe(false);
  });

  it("matches a script by its whole path", () => {
    expect(scriptMatches("scripts/lint_strings.py", "python scripts/lint_strings.py src/deck.md")).toBe(true);
    expect(scriptMatches("scripts/lint_strings.py", "python3 .claude/skills/lint-copy/scripts/lint_strings.py")).toBe(true);
    expect(scriptMatches("scripts/lint_strings.py", "python scripts/lint_strings.pyc")).toBe(false);
    expect(scriptMatches("scripts/lint_strings.py", "python myscripts/lint_strings.py")).toBe(false);
    expect(scriptMatches("scripts/lint_strings.py", "cat scripts/lint_strings.py.bak")).toBe(false);
  });
});

describe("observe: step happened", () => {
  it("counts the sessions it judges and says why it left the others out", () => {
    const { result } = run();
    expect(result).toMatchObject({ skillId: "lint-copy", loadedIn: 3, judged: 3, notJudged: [] });
    expect(result.lines.map((l) => [l.n, l.target, l.conditional])).toEqual([
      [9, "scripts/lint_strings.py", false],
      [10, "npm run lint:tables", true],
      [11, "npm run build", false],
      [14, "Submit", false],
    ]);
  });

  it("a failed command is not Followed", () => {
    const sessions = readSessions({ root: "/fixture/repo", dir: sessionsDir }).map((s) => ({
      ...s,
      events: s.events.map((e) =>
        e.type === "command" && e.command.includes("lint_strings") ? { ...e, failed: true } : e,
      ),
    }));
    const line = observeSkill(skill, { root: tmp(), sessions, changedAt: OLD, save: false }).lines.find((l) => l.n === 9)!;
    expect(line.sessions.find((x) => x.sessionId === "s-followed")!.state).toBe("skipped");
  });

  it("Followed: the script ran after the load, and the proof opens from the store", () => {
    const { result, store } = run();
    const line = result.lines.find((l) => l.n === 9)!;
    const s = line.sessions.find((x) => x.sessionId === "s-followed")!;
    expect(s).toMatchObject({ state: "followed", proof: "python scripts/lint_strings.py src/deck.md", turn: 1, date: "2026-12-01" });
    expect(findEvidence("lint-copy", s.evidenceId!, store)).toMatchObject({ proof: "python scripts/lint_strings.py src/deck.md", lineId: line.lineId, session: { id: "s-followed" } });
  });

  it("Skipped: 14 edits after the load and the script never ran", () => {
    const line = run().result.lines.find((l) => l.n === 9)!;
    expect(line.sessions.find((x) => x.sessionId === "s-skipped")).toEqual({ sessionId: "s-skipped", date: "2026-12-02", state: "skipped", editsAfterLoad: 14 });
    expect(line.counts).toEqual({ followed: 1, broken: 0, skipped: 1, "did-not-come-up": 1 });
  });

  it("a conditional line with no run is 'did not come up', never Skipped", () => {
    const line = run().result.lines.find((l) => l.n === 10)!;
    expect(line.conditional).toBe(true);
    expect(line.counts).toEqual({ followed: 0, broken: 0, skipped: 0, "did-not-come-up": 3 });
  });

  it("does not judge what happened after a compaction", () => {
    const { result } = run();
    // The script ran only after the compaction: not Followed. No edits before it: not Skipped.
    expect(result.lines.find((l) => l.n === 9)!.sessions.find((x) => x.sessionId === "s-compaction")!.state).toBe("did-not-come-up");
    // npm run build ran before the compaction: Followed.
    expect(result.lines.find((l) => l.n === 11)!.sessions.find((x) => x.sessionId === "s-compaction")).toMatchObject({ state: "followed", proof: "npm run build" });
  });

  it("does not count sessions older than the SKILL.md Claude would see today", () => {
    const { result } = run({ changedAt: new Date("2026-12-01T12:00:00Z") });
    expect(result.loadedIn).toBe(3);
    expect(result.judged).toBe(2);
    expect(result.notJudged).toEqual([{ sessionId: "s-followed", date: "2026-12-01", reason: "skill changed since" }]);
    expect(result.lines[0].sessions.map((s) => s.sessionId)).toEqual(["s-skipped", "s-compaction"]);
  });

  it("counts nothing when two scanned skills share the name", () => {
    const { result } = run({ copies: 2 });
    expect(result.loadedIn).toBe(3);
    expect(result.judged).toBe(0);
    expect(result.lines.every((l) => l.sessions.length === 0)).toBe(true);
  });

  it("with two copies of one name, a session counts only for the copy the log names", () => {
    const other = { name: "lint-copy", file: path.join(tmp(), "SKILL.md") };
    fs.writeFileSync(other.file, "---\nname: lint-copy\ndescription: Use for another job.\n---\n## Run\n1. Do something else\n");
    const me = { name: skill.name, file: skill.file };
    const unknown = run({ copies: [me, other] }).result;
    expect(unknown.judged).toBe(0);
    expect(unknown.copyUnknown).toBe(3);
    const sessions = readSessions({ root: "/fixture/repo", dir: sessionsDir });
    const named = (dir: string) =>
      sessions.map((s) => ({ ...s, events: s.events.map((e) => (e.type === "skill-loaded" ? { ...e, dir } : e)) }));
    const mine = observeSkill(skill, { root: tmp(), sessions: named(path.dirname(skill.file)), changedAt: OLD, copies: [me, other] });
    expect(mine.judged).toBe(3);
    expect(mine.copyUnknown).toBeUndefined();
    const theirs = observeSkill(skill, { root: tmp(), sessions: named(path.dirname(other.file)), changedAt: OLD, copies: [me, other] });
    expect(theirs.loadedIn).toBe(0);
  });

  it("lines no check fits only say it", () => {
    const { result } = run();
    expect(result.onlySaysIt.map((l) => l.text)).toEqual(["Check the tables", "Finish", "Plain words a user would say"]);
    expect(result.lines.length + result.onlySaysIt.length).toBe(result.instructionLines - 1);
  });

  it("reports when the frozen test pack is missing", () => {
    const { result } = run({ save: false });
    expect(result.testPack).toEqual({ notChecked: expect.stringContaining("frozen test pack") });
  });

  it("gives the same output for the same sessions, byte for byte, and can run without saving", () => {
    const a = run({ save: false });
    const b = run({ save: false });
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
    expect(fs.existsSync(path.join(a.store, ".rerunix"))).toBe(false);
  });

  it("lists every loaded skill, most loaded first, and the ones not scanned", () => {
    const sessions = readSessions({ root: "/fixture/repo", dir: sessionsDir });
    expect(loadedOverview(sessions, ["lint-copy", "ux-copy", "pdes-ux-writing"])).toEqual([
      { name: "lint-copy", sessions: 3, loads: 3, byClaude: 3, byPerson: 0, match: "known" },
      { name: "design:tokens-only", sessions: 1, loads: 1, byClaude: 1, byPerson: 0, match: "not-scanned" },
      { name: "pdes-ux-writing", sessions: 1, loads: 1, byClaude: 0, byPerson: 1, match: "known" },
      { name: "tokens-only", sessions: 1, loads: 1, byClaude: 1, byPerson: 0, match: "not-scanned" },
      { name: "ux-copy", sessions: 1, loads: 1, byClaude: 1, byPerson: 0, match: "known" },
    ]);
  });
});

describe("observe: never written", () => {
  const tokens = { id: "tokens-only", name: "tokens-only", file: path.join(__dirname, "fixtures/observe-repo/.claude/skills/tokens-only/SKILL.md") };
  const runTokens = () => {
    const store = tmp();
    const sessions = readSessions({ root: "/fixture/repo", dir: sessionsDir });
    return { store, result: observeSkill(tokens, { root: store, sessions, changedAt: OLD }) };
  };

  it("fills the banned texts from the line's own words", () => {
    expect(bannedTexts('No button reads "Submit", "OK" or "Click here"')).toEqual([
      { text: "Submit", as: "copy" },
      { text: "OK", as: "copy" },
      { text: "Click here", as: "copy" },
    ]);
    // What comes before the "never" word is the good example, not a banned text.
    expect(bannedTexts('A button names its action ("Send invite"), never "Submit" or "OK".').map((b) => b.text)).toEqual(["Submit", "OK"]);
    // What comes after "use" is what to do instead.
    expect(bannedTexts("Never use raw colors such as `bg-blue-500` or `text-red-600`. Use the tokens in `tokens.css`.")).toEqual([
      { text: "bg-blue-500", as: "code" },
      { text: "text-red-600", as: "code" },
    ]);
    expect(bannedTexts('Never write "Oops"; use "Enter your email" instead.').map((b) => b.text)).toEqual(["Oops"]);
    expect(bannedTexts("Plain words a user would say")).toEqual([]);
    // The words before the text must be about writing. A line about a file or an object bans no text.
    expect(bannedTexts("Never ship while `recalc.py` reports `errors_found`.")).toEqual([]);
    expect(bannedTexts("Never share one `shadow` object between two calls.")).toEqual([]);
    expect(bannedTexts("Don't lowball `max_tokens`.")).toEqual([]);
    expect(bannedTexts("Lists: never a literal `•` (renders double bullets). Set `breakLine: true`.").map((b) => b.text)).toEqual(["•"]);
    // The list ends at the first text that is not joined to the one before.
    expect(bannedTexts("Never use `XLOOKUP`, `XMATCH` or `SORT` because `LibreOffice` cannot read them.").map((b) => b.text)).toEqual(["XLOOKUP", "XMATCH", "SORT"]);
    // One plain character is in nearly every output.
    expect(bannedTexts("Hex colors: never `#`.")).toEqual([]);
    expect(bannedTexts("No error codes like ERR_402 are shown to people")).toEqual([]);
    expect(bannedTexts('A button reads "Send invite"')).toEqual([]);
  });

  it("matches copy as a whole string and code as a whole token", () => {
    const submit = { text: "Submit", as: "copy" as const };
    expect(writtenLineWith(submit, "<button>Submit</button>")).toBe("<button>Submit</button>");
    expect(writtenLineWith(submit, 'label="Submit"')).toBe('label="Submit"');
    expect(writtenLineWith(submit, "<form onSubmit={handleSubmit}>")).toBeNull();
    expect(writtenLineWith(submit, "// Submit the form when ready")).toBeNull();
    expect(writtenLineWith(submit, '<input type="submit" />')).toBeNull();
    const blue = { text: "bg-blue-500", as: "code" as const };
    expect(writtenLineWith(blue, 'a\nclassName="rounded bg-blue-500"')).toBe('className="rounded bg-blue-500"');
    expect(writtenLineWith(blue, 'className="hover:bg-blue-500/50"')).toBe('className="hover:bg-blue-500/50"');
    expect(writtenLineWith(blue, 'className="bg-blue-5000"')).toBeNull();
    expect(writtenLineWith(blue, 'className="my-bg-blue-500"')).toBeNull();
  });

  it("Broken: Claude added the banned text, and the proof is the written line", () => {
    const { result, store } = runTokens();
    // Loaded in two sessions: once by Claude, once as a plugin skill inside a subagent that made no edits.
    expect(result).toMatchObject({ loadedIn: 2, judged: 2 });
    const line = result.lines.find((l) => l.target === "bg-blue-500, text-red-600")!;
    expect(line).toMatchObject({ check: "never-written", counts: { followed: 0, broken: 1, skipped: 0, "did-not-come-up": 1 } });
    expect(line.sessions[0]).toMatchObject({ state: "broken", file: "src/Button.tsx", proof: 'className="rounded bg-blue-500"', date: "2026-12-03" });
    expect(findEvidence("tokens-only", line.sessions[0].evidenceId!, store)).toMatchObject({ kind: "written-line", file: "src/Button.tsx", proof: 'className="rounded bg-blue-500"' });
  });

  it("not Broken when the text was already in what the edit replaced", () => {
    const store = tmp();
    const sessions = readSessions({ root: "/fixture/repo", dir: sessionsDir }).map((s) => ({
      ...s,
      // Drop the first edit: what is left is the edit that only kept bg-blue-500, and a clean new file.
      events: s.id === "s-broken" ? s.events.filter((e) => !(e.type === "write" && e.file.endsWith("Button.tsx"))) : s.events,
    }));
    const line = observeSkill(tokens, { root: store, sessions, changedAt: OLD }).lines.find((l) => l.target.startsWith("bg-blue-500"))!;
    expect(line.sessions[0]).toEqual({ sessionId: "s-broken", date: "2026-12-03", state: "followed", editsAfterLoad: 2 });
  });

  it("holds when Claude edited and never wrote it, and only says it when no check fits", () => {
    const { result } = runTokens();
    const copy = result.lines.find((l) => l.target === "Submit, OK")!;
    expect(copy.sessions.find((x) => x.sessionId === "s-broken")).toMatchObject({ state: "followed", editsAfterLoad: 3 });
    expect(result.onlySaysIt.map((l) => l.text)).toEqual(["Keep spacing on the 4 point grid."]);
  });
});

describe("observe: only a proven test judges a line", () => {
  const md = ["---", "name: proof-demo", "description: Use for a demo.", "---", "## Steps",
    "1. Run `npm run lint` after each edit.", "2. Run `git stash pop && sleep 2` when you are done."].join("\n");
  const make = () => {
    const dir = tmp();
    const file = path.join(dir, "SKILL.md");
    fs.writeFileSync(file, md);
    return { id: "proof-demo", name: "proof-demo", file };
  };

  it("a step whose test was dropped is left for the person, and the proven one is judged", () => {
    const skill = make();
    const pack = makeTests(anatomyOfFile(skill.id, skill.file));
    expect(pack.tests.map((t) => [t.n, t.proof.state])).toEqual([[6, "proven"], [7, "dropped"]]);
    const result = observeSkill(skill, { root: tmp(), sessions: [], changedAt: OLD });
    expect(result.lines.map((l) => l.n)).toEqual([6]);
    expect(result.onlySaysIt.map((l) => l.n)).toEqual([7]);
  });

  it("a frozen pack changed by hand judges nothing", () => {
    const skill = make();
    const root = tmp();
    const file = writeTests(makeTests(anatomyOfFile(skill.id, skill.file)), root);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("npm run lint", "npm run test"));
    const result = observeSkill(skill, { root, sessions: [], changedAt: OLD });
    expect(result.testPack).toEqual({ notChecked: "This test pack was changed after it was made. No test in it was run." });
    expect(result.lines).toEqual([]);
  });

  it("a pack made by an older Rerunix is made again, with the same proof", () => {
    const skill = make();
    const root = tmp();
    const file = writeTests(makeTests(anatomyOfFile(skill.id, skill.file)), root);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/"kindsVersion": \d+/, '"kindsVersion": 1'));
    const result = observeSkill(skill, { root, sessions: [], changedAt: OLD });
    expect(result.testPack).toEqual({ notChecked: "The frozen test pack was made by an older Rerunix. Run scan." });
    expect(result.lines.map((l) => l.n)).toEqual([6]);
  });
});
