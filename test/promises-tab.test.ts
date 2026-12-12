import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { snapshot } from "../src/core/data";
import { coverageLine } from "../src/core/line-tests";
import { absolute } from "../src/core/paths";
import { promisesFor } from "../src/core/promises-view";
import { scan, writeScan } from "../src/core/scan";
import { checkSkill } from "../src/core/skill-check";

const repo = path.join(__dirname, "fixtures", "repo");

function realSnapshot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-promises-"));
  fs.cpSync(path.join(repo, ".claude"), path.join(root, ".claude"), { recursive: true });
  writeScan(scan(root), root);
  return snapshot("real", root);
}

describe("the Promises tab in a real repo", () => {
  it("says what rerunix check says, and lists a script test for every tested line", () => {
    const snap = realSnapshot();
    const read = snap.skills.filter((s) => !s.problem);
    expect(read.length).toBeGreaterThan(2);
    for (const s of read) {
      const view = promisesFor(snap, s.id);
      if ("notChecked" in view) throw new Error(`${s.id}: ${view.notChecked}`);
      const cli = checkSkill(s.id, absolute(s.path), { skillNames: new Set(snap.skills.map((k) => k.name)) }).report.promises!;
      expect(view.coverage).toBe(coverageLine(cli));
      expect(view.promises.items.filter((i) => i.by === "script")).toHaveLength(cli.lines.tested);
      for (const i of view.promises.items.filter((x) => x.by === "rating")) expect(i.whyNotScript).toBeTruthy();
    }
  });

  it("is filled for pdes-ux-writing, not empty", () => {
    const view = promisesFor(realSnapshot(), "pdes-ux-writing");
    expect("promises" in view && view.promises.items.length).toBeGreaterThan(0);
  });

  it("shows not checked, and why, for a skill it can't read", () => {
    const snap = realSnapshot();
    const view = promisesFor(snap, "broken-skill");
    expect(view).toEqual({ notChecked: `Not checked: ${snap.skills.find((s) => s.id === "broken-skill")!.problem}` });
    expect(promisesFor(snap, "nope")).toEqual({ notChecked: "Not checked: this skill is not in the last scan." });
  });
});
