import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { chipsOf, lineHeadline, sampleLine, tilesOf } from "../components/observe/parts";
import { answerSessionLogs } from "../src/core/config";
import { snapshot } from "../src/core/data";
import { observedUse, skillSide } from "../src/core/real-use";
import { scan, writeScan } from "../src/core/scan";
import { observed } from "../mock/sample";

const fixture = path.join(__dirname, "fixtures/observe-repo");

describe("Real use screens", () => {
  const o = observed[0];

  it("counts every checked line once, under the worst thing seen", () => {
    const tiles = Object.fromEntries(tilesOf(o).map((t) => [t.label, t.n]));
    expect(tiles).toEqual({ "Always followed": 2, "Broken at least once": 1, "Skipped at least once": 1, "Did not come up": 1, "Only says it": o.onlySaysIt.length });
  });

  it("puts the sample size on every chip, and says Not written for a banned text", () => {
    const by = Object.fromEntries(o.lines.map((l) => [l.lineId, chipsOf(l, o.judged).map((c) => c.label)]));
    expect(by.l56).toEqual(["Broken in 1 of 7", "Not written in 6 of 7"]);
    expect(by.o21).toEqual(["Skipped in 2 of 7", "Followed in 5 of 7"]);
    expect(by.o23).toEqual(["Did not come up in 7 of 7"]);
    expect(lineHeadline(o.lines[1], o.judged)).toBe("Skipped in 2 of 7 sessions. Followed in 5.");
    for (const l of o.lines) expect(l.sessions).toHaveLength(o.judged);
  });

  it("says which sessions are left out and why", () => {
    expect(sampleLine(o)).toBe(
      "Read from 7 sessions in this repo where Claude loaded the skill. 2 more are left out: in 1 the skill changed afterwards, in 1 it was loaded after the session was compacted.",
    );
  });

  it("reads no session until the person allows it, and still shows the skill's own side", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-use-"));
    fs.cpSync(fixture, root, { recursive: true });
    writeScan(scan(root), root);
    const snap = snapshot("real", root);
    const before = observedUse(snap, "lint-copy", root)!;
    expect(before.state).toBe("not-allowed");
    expect(before.lines).toEqual([]);
    // Read an empty logs folder, not this machine's own Claude Code sessions: the test stays fast and private.
    const logsBefore = process.env.RERUNIX_SESSIONS_DIR;
    process.env.RERUNIX_SESSIONS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rx-use-logs-"));
    try {
      answerSessionLogs(true, root);
      const after = observedUse(snap, "lint-copy", root)!;
      expect(after.state).toBe("never-loaded");
      expect(after.sessionsRead).toBe(0);
      expect(observedUse(snap, "no-such-skill", root)).toBeNull();
    } finally {
      if (logsBefore === undefined) delete process.env.RERUNIX_SESSIONS_DIR;
      else process.env.RERUNIX_SESSIONS_DIR = logsBefore;
    }
  });

  it("lists a claim the skill does not hold", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-side-"));
    const file = path.join(dir, "SKILL.md");
    fs.writeFileSync(file, "---\nname: strict\ndescription: Use for strict things.\n---\n## Rules\n- Every error must name the next step.\n- A hook blocks a commit with no test.\n");
    const rows = skillSide("strict", file);
    // "Must" asks firmly and claims nothing; the hook line claims something holds it, and nothing in the skill does.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ where: "Line 7", kind: "Claim" });
    expect(rows[0].text).toMatch(/says “a hook blocks”/);
  });
});
