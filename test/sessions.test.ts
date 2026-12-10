import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { describe, expect, it } from "vitest";
import { countOf, inside, loadedSkills, readLogText, readSessions, type SessionRead } from "../src/core/sessions";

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
    expect(s.events[0]).toMatchObject({ type: "skill-loaded", name: "pdes-ux-writing", by: "person", args: "signup flow" });
    expect(loadedSkills(s, ["pdes-ux-writing", "ux-copy"])).toEqual([{ name: "pdes-ux-writing", by: "person", loads: 1, match: "known" }]);
  });

  it("marks everything after a compaction", () => {
    const s = one("s-compaction");
    expect(s.compactions).toBe(1);
    expect(s.prompts).toBe(2);
    const kinds = s.events.map((e) => `${e.type}${e.afterCompaction ? "*" : ""}`);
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
    // Events keep commands and written text only: no prompt, no reply.
    expect(JSON.stringify(all().map((s) => s.events))).not.toContain(SECRET);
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
