import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { describe, expect, it } from "vitest";
import { copyOf, countOf, inside, loadedSkills, measuredLoads, readLogText, readSessions, type SessionRead } from "../src/core/sessions";

const dir = path.join(__dirname, "fixtures/sessions");
const ROOT = "/fixture/repo";
const SECRET = "ZEBRA-SECRET-7731";
const all = () => readSessions({ root: ROOT, dir });
const one = (id: string): SessionRead => {
  const s = all().find((x) => x.id === id);
  if (!s) throw new Error(`no session ${id}`);
  return s;
};

describe("session reader on the test sessions", () => {
  it("reads only this repo's sessions, oldest first", () => {
    expect(all().map((s) => s.id)).toEqual(["s-followed", "s-skipped", "s-broken", "s-typed", "s-compaction", "s-subagent", "s-unknown", "s-rate-job"]);
    expect(readSessions({ root: "/other/repo", dir }).map((s) => s.id)).toEqual(["s-other"]);
    expect(readSessions({ root: "/fixture", dir })).toHaveLength(8);
    expect(readSessions({ root: "/fixture/repo-2", dir })).toHaveLength(0);
  });

  it("finds a skill loaded by Claude and the command run after it", () => {
    const s = one("s-followed");
    const load = s.events.find((e) => e.type === "skill-loaded");
    expect(load).toMatchObject({ name: "lint-copy", by: "claude", turn: 1, afterCompaction: false });
    const cmd = s.events.find((e) => e.type === "command");
    expect(cmd).toMatchObject({ command: "python scripts/lint_strings.py src/deck.md", failed: false });
    expect(cmd!.line).toBeGreaterThan(load!.line);
    expect(s).toMatchObject({ cwd: ROOT, models: ["claude-sonnet-5-5"], versions: ["2.1.330"], notRead: 0, prompts: 1, startedAt: "2026-12-01T10:00:01.000Z" });
    expect(s.skillsListed).toEqual(["lint-copy", "pdes-ux-writing", "tokens-only", "ux-copy"]);
  });

  it("counts 14 edits and no script run", () => {
    const s = one("s-skipped");
    expect(countOf(s, "write")).toBe(14);
    expect(s.events.filter((e) => e.type === "command").map((e) => (e.type === "command" ? e.command : ""))).toEqual(["git status"]);
  });

  it("keeps the text an edit added and the text it replaced", () => {
    const writes = one("s-broken").events.filter((e) => e.type === "write");
    expect(writes).toHaveLength(3);
    expect(writes[0]).toMatchObject({ file: "/fixture/repo/src/Button.tsx", added: 'className="rounded bg-blue-500"', replaced: 'className="rounded"' });
    expect(writes[1]).toMatchObject({ replaced: 'className="p-4 bg-blue-500"' });
    expect(writes[2]).not.toHaveProperty("replaced");
  });

  it("finds a skill the person loaded with /name", () => {
    const s = one("s-typed");
    expect(s.events[0]).toMatchObject({ type: "skill-loaded", name: "pdes-ux-writing", by: "person" });
    // What the person typed after the command name is theirs: it is not kept.
    expect(s.events[0]).not.toHaveProperty("args");
    expect(JSON.stringify(s.events)).not.toContain("signup flow");
    expect(loadedSkills(s, ["pdes-ux-writing", "ux-copy"])).toEqual([{ name: "pdes-ux-writing", by: "person", loads: 1, match: "known" }]);
  });

  it("marks everything after a compaction", () => {
    const s = one("s-compaction");
    expect(s.compactions).toBe(1);
    expect(s.prompts).toBe(2);
    const kinds = s.events.filter((e) => e.type !== "reply").map((e) => `${e.type}${e.afterCompaction ? "*" : ""}`);
    expect(kinds).toEqual(["skill-loaded", "command", "compaction*", "skill-put-back*", "command*"]);
    expect(s.events.find((e) => e.type === "skill-put-back")).toMatchObject({ names: ["lint-copy"] });
  });

  it("folds subagent files into their session", () => {
    const s = one("s-subagent");
    expect(s.subagentFiles).toHaveLength(1);
    expect(s.events.find((e) => e.type === "skill-loaded")).toMatchObject({ name: "design:tokens-only", agent: "a1" });
    expect(s.events.find((e) => e.type === "command")).toMatchObject({ command: "npx vitest run", failed: true, agent: "a1" });
    expect(loadedSkills(s, ["tokens-only"])[0].match).toBe("known");
    const pair = one("s-rate-job");
    expect(pair.subagentFiles).toHaveLength(2);
    expect(pair.events.filter((e) => e.type === "tool" && e.name === "Read").map((e) => e.agent)).toEqual(["w1"]);
  });

  it("counts what it cannot read and never guesses", () => {
    const s = one("s-unknown");
    expect(s.notRead).toBe(2);
    expect(s.notReadTypes).toEqual(["hologram-state", "not JSON"]);
    expect(countOf(s, "skill-loaded")).toBe(1);
    expect(countOf(s, "command")).toBe(1);
    expect(one("s-followed").notRead).toBe(0);
  });

  it("says when a loaded skill is not scanned, or when two copies share its name", () => {
    const s = one("s-followed");
    expect(loadedSkills(s, [])[0].match).toBe("not-scanned");
    expect(loadedSkills(s, ["lint-copy", "lint-copy"])[0].match).toBe("which-copy-unknown");
  });

  it("gives the same events for the same log, byte for byte", () => {
    expect(JSON.stringify(all())).toBe(JSON.stringify(all()));
    const text = fs.readFileSync(path.join(dir, "-fixture-repo/followed.jsonl"), "utf8");
    expect(JSON.stringify(readLogText(text).events)).toBe(JSON.stringify(readLogText(text).events));
  });

  it("every test log carries the marked word, so later tests can prove it never leaks", () => {
    for (const f of ["followed", "skipped", "broken", "compaction", "unknown-type"]) {
      expect(fs.readFileSync(path.join(dir, `-fixture-repo/${f}.jsonl`), "utf8")).toContain(SECRET);
    }
    // Events keep what Claude did and wrote: commands, written text and replies. Never what the person typed.
    expect(JSON.stringify(all().map((s) => s.events))).not.toContain(SECRET);
    // A reply's text is kept in a reply event, and nowhere else.
    const events = all().flatMap((s) => s.events);
    expect(events.some((e) => e.type === "reply" && e.text.includes("OKAPI-REPLY-4402"))).toBe(true);
    expect(JSON.stringify(events.filter((e) => e.type !== "reply"))).not.toContain("OKAPI-REPLY-4402");
  });
});

describe("which sessions belong to a repo", () => {
  it("a session started in the repo or below it belongs, one started beside it does not", () => {
    expect(inside("/work/app", "/work/app", "linux")).toBe(true);
    expect(inside("/work/app/packages/ui", "/work/app", "linux")).toBe(true);
    expect(inside("/work/app-two", "/work/app", "linux")).toBe(false);
    expect(inside("", "/work/app", "linux")).toBe(false);
  });

  it("letter case in the path is ignored where the disk ignores it", () => {
    expect(inside("/Users/a/Projects/app", "/Users/a/projects/app", "darwin")).toBe(true);
    expect(inside("/Users/a/Projects/app", "/Users/a/projects/app", "linux")).toBe(false);
  });

  it("a link to the repo is the repo", () => {
    const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "rx-link-"));
    fs.mkdirSync(path.join(base, "real"));
    fs.symlinkSync(path.join(base, "real"), path.join(base, "link"));
    expect(inside(path.join(base, "real"), path.join(base, "link"), "linux")).toBe(true);
    fs.rmSync(base, { recursive: true, force: true });
  });
});

describe("which skill a load used", () => {
  const row = (o: object) => JSON.stringify({ sessionId: "s1", cwd: "/work/app", timestamp: "2026-12-01T10:00:00Z", ...o });
  const listing = (...names: string[]) => row({ type: "attachment", attachment: { type: "skill_listing", names } });
  const typed = (name: string) => row({ type: "user", message: { role: "user", content: `<command-name>/${name}</command-name>` } });
  const load = (name: string) => row({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Skill", input: { skill: name } }] } });
  const handed = (dir: string) => row({ type: "user", isMeta: true, message: { role: "user", content: [{ type: "text", text: `Base directory for this skill: ${dir}\n\n# Brief` }] } });
  const loads = (text: string) => readLogText(text).events.filter((e) => e.type === "skill-loaded");

  it("a typed command is a skill only when the session listed a skill of that name", () => {
    const events = loads([listing("build-brief", "pack:deck"), typed("model"), typed("compact"), typed("build-brief"), typed("deck")].join("\n"));
    expect(events.map((e) => (e.type === "skill-loaded" ? e.name : ""))).toEqual(["build-brief", "deck"]);
  });

  it("with no skill list in the log, a typed command is kept", () => {
    expect(loads(typed("build-brief"))).toHaveLength(1);
  });

  it("keeps the folder the log says a skill was loaded from", () => {
    expect(loads([load("build-brief"), handed("/work/app/.claude/skills/build-brief")].join("\n"))[0]).toMatchObject({ name: "build-brief", by: "claude", dir: "/work/app/.claude/skills/build-brief" });
  });

  it("two skills of one name: the folder picks the copy, the same text counts as one, else unknown", () => {
    const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "rx-copy-"));
    const copy = (folder: string, text: string) => {
      fs.mkdirSync(path.join(base, folder), { recursive: true });
      fs.writeFileSync(path.join(base, folder, "SKILL.md"), text);
      return { name: "build-brief", file: path.join(base, folder, "SKILL.md") };
    };
    const a = copy("a/build-brief", "one");
    const b = copy("b/build-brief", "two");
    const same = copy("c/build-brief", "one");
    expect(copyOf({ name: "build-brief", dir: path.join(base, "b/build-brief") }, [a, b])).toEqual(b);
    expect(copyOf({ name: "build-brief" }, [a, b])).toBe("which-copy-unknown");
    expect(copyOf({ name: "build-brief", dir: "/somewhere/else" }, [a, b])).toBe("which-copy-unknown");
    expect(copyOf({ name: "build-brief" }, [a, same])).toEqual(a);
    expect(copyOf({ name: "pack:build-brief" }, [a])).toEqual(a);
    expect(copyOf({ name: "other" }, [a, b])).toBe("not-scanned");
    fs.rmSync(base, { recursive: true, force: true });
  });
});

describe("sessions that did not run", () => {
  const row = (o: object) => JSON.stringify({ sessionId: "s-fail", cwd: "/work/app", timestamp: "2026-12-01T10:00:00Z", ...o });
  const prompt = row({ type: "user", message: { role: "user", content: "<command-name>/build-brief</command-name>" } });
  const failed = row({ type: "assistant", isApiErrorMessage: true, message: { role: "assistant", model: "<synthetic>", content: [{ type: "text", text: "Please run /login" }] } });
  const reply = row({ type: "assistant", message: { role: "assistant", model: "claude-sonnet-5-5", content: [{ type: "text", text: "Done." }] } });

  it("counts Claude's own replies, not an error line written in its name", () => {
    expect(readLogText([prompt, failed].join("\n")).replies).toBe(0);
    expect(readLogText([prompt, failed, reply].join("\n")).replies).toBe(1);
  });

  it("a session with no reply is left out, unless all are asked for", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-fail-"));
    fs.mkdirSync(path.join(dir, "p"));
    fs.writeFileSync(path.join(dir, "p", "s-fail.jsonl"), [prompt, failed].join("\n"));
    fs.writeFileSync(path.join(dir, "p", "s-ok.jsonl"), [prompt, reply].join("\n").replaceAll("s-fail", "s-ok"));
    expect(readSessions({ root: "/work/app", dir }).map((s) => s.id)).toEqual(["s-ok"]);
    expect(readSessions({ root: "/work/app", dir, all: true }).map((s) => [s.id, s.replies])).toEqual([["s-fail", 0], ["s-ok", 1]]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("what a skill load costs", () => {
  it("keeps the smallest rise in prompt tokens per loaded text, and reads only the load text Claude Code adds", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-cost-"));
    const load = "Base directory for this skill: /x/skills/brief\n\n# Brief\nWrite it.\n";
    const reply = (tokens: number) => JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 10, cache_read_input_tokens: tokens - 10 } } });
    const meta = (isMeta: boolean) => JSON.stringify({ type: "user", isMeta, message: { content: [{ type: "text", text: load }] } });
    const lines = [reply(1000), meta(true), reply(1600), reply(1700), meta(true), reply(2200), meta(false), reply(9000)];
    fs.writeFileSync(path.join(dir, "a.jsonl"), lines.join("\n"));
    const m = measuredLoads([path.join(dir, "a.jsonl")]);
    expect([...m.entries()]).toEqual([[`/x/skills/brief\n${load.length}`, { chars: load.length, tokens: 500, loads: 2 }]]);
  });
});
