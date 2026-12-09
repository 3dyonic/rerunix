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

  it("drops phrases that only name the skill", () => {
    expect(claimedJobs('Use for "run my-skill", "fix the build"', "", "my-skill").map((j) => j.title)).toEqual(["Fix build"]);
  });

  it("writes only .rerunix/scan.json and the .gitignore that keeps the folder out of git", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-"));
    fs.cpSync(fixture, tmp, { recursive: true, filter: (src) => !src.includes(".rerunix") });
    const before = new Set(fs.readdirSync(tmp));
    writeScan(scan(tmp), tmp);
    const after = fs.readdirSync(tmp).filter((f) => !before.has(f));
    expect(after).toEqual([".rerunix"]);
    expect(fs.readdirSync(path.join(tmp, ".rerunix"))).toEqual([".gitignore", "scan.json"]);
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
