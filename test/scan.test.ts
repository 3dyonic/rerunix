import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addSource, readConfig, removeSource } from "../src/core/config";
import { claimedJobs, scan, writeScan, readScan } from "../src/core/scan";

const fixture = path.join(__dirname, "fixtures", "repo");

describe("read-only skill scan", () => {
  const r = scan(fixture, new Date("2026-12-08T10:00:00Z"));

  it("finds the 5 skills and skips node_modules", () => {
    expect(r.skills.map((s) => s.name).sort()).toEqual(["broken-skill", "no-jobs", "pdes-ux-writing", "release-notes", "ux-copy"]);
  });

  it("shows broken front matter as can't read, with the reason", () => {
    const b = r.skills.find((s) => s.name === "broken-skill")!;
    expect(b.state).toBe("cant-read");
    expect(b.problem).toMatch(/front matter can't be read/);
    expect(r.problems).toHaveLength(1);
  });

  it("merges a job two skills claim into one", () => {
    const j = r.jobs.find((x) => x.id === "fix-error-messages")!;
    expect(j.claims.map((c) => c.skillId).sort()).toEqual(["pdes-ux-writing", "ux-copy"]);
    expect(r.jobs[0].id).toBe("fix-error-messages");
  });

  it("reads jobs from a Use for heading and makers from metadata", () => {
    const rn = r.skills.find((s) => s.name === "release-notes")!;
    expect(rn.maker).toBe("Acme");
    expect(rn.version).toBe("1.2.0");
    expect(rn.jobIds).toEqual(["write-release-notes", "summarise-sprint"]);
  });

  it("ignores quoted trigger lists in the description", () => {
    expect(claimedJobs('Use for "run my-skill", "fix the build"', "", "my-skill").map((j) => j.title)).toEqual([]);
  });

  it("writes only .rerunix/scan.json and the .gitignore that keeps the folder out of git", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-"));
    fs.cpSync(fixture, tmp, { recursive: true, filter: (src) => !src.includes(".rerunix") });
    const before = new Set(fs.readdirSync(tmp));
    writeScan(scan(tmp), tmp);
    const after = fs.readdirSync(tmp).filter((f) => !before.has(f));
    expect(after).toEqual([".rerunix"]);
    const stored = fs.readdirSync(path.join(tmp, ".rerunix")).sort();
    expect(stored).toEqual([".gitignore", "scan.json", "tests"].sort());
    expect(fs.readdirSync(path.join(tmp, ".rerunix", "tests")).length).toBeGreaterThan(0);
    expect(readScan(tmp)?.skills).toHaveLength(5);
  });

  it("adds and removes folder sources, never the repo itself", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-"));
    expect(addSource({ path: "https://github.com/x/y" }, tmp)).toMatchObject({ ok: false });
    expect(addSource({ path: "nope" }, tmp)).toMatchObject({ ok: false });
    const added = addSource({ path: fixture, label: "Fixture" }, tmp);
    expect(added).toMatchObject({ ok: true });
    expect(scan(tmp).sources.find((s) => s.id === "fixture")?.skillCount).toBe(5);
    expect(removeSource("repo", tmp)).toBe(false);
    expect(removeSource("fixture", tmp)).toBe(true);
    expect(readConfig(tmp).sources).toEqual([]);
  });
});

describe("what the scan follows and what it skips", () => {
  const skill = (dir: string, name: string) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Use for "${name} job".\n---\n# ${name}\n`);
  };

  it("reads linked folders and agent folders, once each", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-walk-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-linked-"));
    skill(path.join(tmp, ".claude", "skills", "one"), "one");
    skill(path.join(tmp, ".claude", "skills", "two"), "two");
    skill(path.join(tmp, ".agents", "skills", "three"), "three");
    skill(path.join(outside, "four"), "four");
    fs.symlinkSync(path.join(outside, "four"), path.join(tmp, ".claude", "skills", "four"), "dir");
    // The same folder linked twice, and a link back to the repo, must not double or loop.
    fs.symlinkSync(path.join(outside, "four"), path.join(tmp, ".claude", "skills", "four-again"), "dir");
    fs.symlinkSync(tmp, path.join(tmp, ".claude", "skills", "loop"), "dir");
    const r = scan(tmp);
    expect(r.skills.map((s) => s.name).sort()).toEqual(["four", "one", "three", "two"]);
    expect(r.skipped).toEqual([]);
  });

  it("names a skipped folder and why", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-skip-"));
    skill(path.join(tmp, ".claude", "skills", "one"), "one");
    skill(path.join(tmp, ".secret-tool", "skills", "hidden"), "hidden");
    skill(path.join(tmp, "a", "b", "c", "d", "e", "f", "g", "deep"), "deep");
    fs.mkdirSync(path.join(tmp, ".vscode"));
    fs.symlinkSync(path.join(tmp, "gone"), path.join(tmp, "dangling"), "dir");
    const r = scan(tmp);
    expect(r.skills.map((s) => s.name)).toEqual(["one"]);
    const by = Object.fromEntries((r.skipped ?? []).map((k) => [path.basename(k.path), k.reason]));
    expect(Object.keys(by).sort()).toEqual([".secret-tool", "dangling", "g"]);
    expect(by[".secret-tool"]).toMatch(/hidden folder/);
    expect(by.g).toMatch(/6 folders deep/);
    expect(by.dangling).toMatch(/not there/);
  });
});

describe("skills that load in every repo", () => {
  const make = () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "rx-home-"));
    const skill = (dir: string, name: string, body = "Do it.") => {
      fs.mkdirSync(path.join(base, dir), { recursive: true });
      fs.writeFileSync(path.join(base, dir, "SKILL.md"), `---\nname: ${name}\ndescription: Use when "making ${name}".\n---\n## Run\n1. ${body}\n`);
    };
    skill("repo/.claude/skills/mine", "mine");
    skill("home/skills/notes", "notes");
    fs.mkdirSync(path.join(base, "home/plugins/cache/market/figma/1.0.0/.claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(base, "home/plugins/cache/market/figma/1.0.0/.claude-plugin/plugin.json"), JSON.stringify({ name: "figma" }));
    skill("home/plugins/cache/market/figma/1.0.0/skills/figma-use", "figma-use");
    // The same skill again, as the marketplace's own copy, and an older version with other text.
    skill("home/plugins/marketplaces/market/figma/skills/figma-use", "figma-use");
    skill("home/plugins/cache/market/figma/0.9.0/skills/figma-use", "figma-use", "Do it the old way.");
    return base;
  };
  const withHome = <T>(home: string, run: () => T): T => {
    const before = process.env.RERUNIX_CLAUDE_HOME;
    process.env.RERUNIX_CLAUDE_HOME = home;
    try {
      return run();
    } finally {
      process.env.RERUNIX_CLAUDE_HOME = before;
    }
  };

  it("scans the home folder and installed plugins as their own sources", () => {
    const base = make();
    const r = withHome(path.join(base, "home"), () => scan(path.join(base, "repo")));
    expect(r.sources.map((s) => [s.id, s.skillCount, s.builtIn])).toEqual([["repo", 1, true], ["home", 1, true], ["plugins", 2, true]]);
    expect(r.skills.filter((s) => s.name === "figma-use").map((s) => [s.origin?.label, s.origin?.how])).toEqual([["figma", "folder"], ["figma", "plugin"]]);
    fs.rmSync(base, { recursive: true, force: true });
  });

  it("a plugin skill kept twice with the same text counts once, and another version stays", () => {
    const base = make();
    const r = withHome(path.join(base, "home"), () => scan(path.join(base, "repo")));
    expect(r.skills.filter((s) => s.name === "figma-use")).toHaveLength(2);
    fs.rmSync(base, { recursive: true, force: true });
  });

  it("reads only the repo when the home folder is switched off", () => {
    const base = make();
    const r = withHome("off", () => scan(path.join(base, "repo")));
    expect(r.sources.map((s) => s.id)).toEqual(["repo"]);
    fs.rmSync(base, { recursive: true, force: true });
  });
});
