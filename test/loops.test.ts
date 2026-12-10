import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { criteriaFor, JOB_DONE, readLoops, recordPair } from "../src/core/loops";
import { finishPair, ratePair, snapshot } from "../src/core/data";
import { migrateScore } from "../src/core/loops";
import { scan, writeScan } from "../src/core/scan";

const MD = `---
name: ux-copy
description: Use when the user asks to fix error messages.
---
# UX copy

Some intro.
- not a promise, it sits under the intro

## Done when
- Every error message says what happened and what to do next
- No error codes like ERR_402 are shown to people

\`\`\`
- inside a code block, ignored
\`\`\`
`;

describe("rating on a real repo", () => {
  it("rates the lines under promise headings, then 'Did this get the job done?'", () => {
    expect(criteriaFor(MD).map((c) => c.text)).toEqual([
      "Every error message says what happened and what to do next",
      "No error codes like ERR_402 are shown to people",
      JOB_DONE.text,
    ]);
    expect(criteriaFor("")).toEqual([JOB_DONE]);
  });

  it("records a pair, puts the job in needs-rating, and saves each tap", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-loop-"));
    fs.mkdirSync(path.join(root, ".claude/skills/ux-copy"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude/skills/ux-copy/SKILL.md"), MD);
    const result = scan(root);
    fs.mkdirSync(path.join(root, ".rerunix"), { recursive: true });
    writeScan(result, root);
    const s0 = snapshot("real", root);
    const job = s0.jobs[0];
    const pair = recordPair(root, {
      jobId: job.id, jobTitle: job.title, skill: s0.skills[0], file: "src/a.tsx",
      withSkill: [{ key: "a", text: "Enter an email like name@example.com." }],
      noSkill: [{ key: "a", text: "Invalid email." }],
      run: { withSkill: "fresh subagent, read SKILL.md", noSkill: "fresh subagent, no skill" },
    });
    expect(pair.run?.noSkillLoaded).toBe(false);
    const s1 = snapshot("real", root);
    expect(s1.jobs[0].state).toBe("needs-rating");
    expect(s1.jobs[0].pendingRatings).toBe(1);
    for (const c of pair.criteria) {
      expect(ratePair("real", job.id, pair.id, c.id, "skill", "met", root).ok).toBe(true);
      expect(ratePair("real", job.id, pair.id, c.id, "none", "not-met", root).ok).toBe(true);
    }
    expect(finishPair("real", job.id, pair.id, root).ok).toBe(true);
    const s2 = snapshot("real", root);
    expect(s2.jobs[0].pendingRatings).toBe(0);
    expect(s2.ratingLoops[0].scores[0].status).toBe("rated");
    expect(readLoops(root)[0].pairs[0].done).toBe(true);
  });

  it("checks a line that bans a text on both outputs, and takes it off the rating list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-loop-"));
    const md = `---
name: button-copy
description: Use when the user asks to fix button labels.
---
# Button copy

## Rules
- No button reads "Submit", "OK" or "Click here"
- A label names what happens next
`;
    fs.mkdirSync(path.join(root, ".claude/skills/button-copy"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude/skills/button-copy/SKILL.md"), md);
    writeScan(scan(root), root);
    const s0 = snapshot("real", root);
    const job = s0.jobs[0];
    const input = {
      jobId: job.id, jobTitle: job.title, skill: s0.skills[0], file: "src/form.tsx",
      withSkill: [{ key: "save", text: "Save changes" }, { key: "send", text: "Send invite" }, { key: "next", text: "Submit your review" }],
      noSkill: [{ key: "save", text: "Submit" }, { key: "send", text: "ok" }, { key: "next", text: "Continue" }],
      run: { withSkill: "fresh subagent, read SKILL.md", noSkill: "fresh subagent, no skill" },
    };
    const pair = recordPair(root, input);
    expect(pair.lineChecks).toHaveLength(1);
    expect(pair.testPack).toMatch(/^[0-9a-f]{12}$/);
    expect(pair.lineChecks![0].lineHash).toMatch(/^[0-9a-f]{12}$/);
    const check = pair.lineChecks![0];
    expect(check.banned).toEqual(["Submit", "OK", "Click here"]);
    // "Submit your review" is not the banned label: only a whole item or a whole quoted piece counts.
    expect(check.withSkill).toEqual({ items: 3, broken: [], pass: true });
    expect(check.noSkill).toEqual({ items: 3, broken: ["save", "send"], pass: false });
    expect(pair.criteria.map((c) => c.text)).toEqual(["A label names what happens next", JOB_DONE.text]);

    const score = snapshot("real", root).ratingLoops[0].scores[0];
    expect(score.script.tests).toBe(1);
    expect(score.script.withSkill).toMatchObject({ passed: 1, total: 1 });
    expect(score.script.noSkill).toMatchObject({ passed: 0, total: 1 });
    // Same pair, same result.
    expect(recordPair(root, input).lineChecks).toEqual(pair.lineChecks);
  });

  it("leaves a script check out of the score while no side has broken it, and lists it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-loop-"));
    const md = ["---", "name: button-copy", 'description: Use when the user asks to fix button labels.', "---", "# Button copy", "", "## Rules", '- No button reads "Submit", "OK" or "Click here"', "- A label names what happens next", ""].join("\n");
    fs.mkdirSync(path.join(root, ".claude/skills/button-copy"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude/skills/button-copy/SKILL.md"), md);
    writeScan(scan(root), root);
    const s0 = snapshot("real", root);
    const base = { jobId: s0.jobs[0].id, jobTitle: s0.jobs[0].title, skill: s0.skills[0], file: "src/form.tsx", run: { withSkill: "a", noSkill: "b" } };

    // Both sides keep to the line: the check can't tell them apart yet.
    recordPair(root, { ...base, withSkill: [{ key: "save", text: "Save changes" }], noSkill: [{ key: "save", text: "Save" }] });
    const quiet = snapshot("real", root).ratingLoops[0].scores[0];
    expect(quiet.script.tests).toBe(0);
    expect(quiet.script.withSkill.total).toBe(0);
    expect(quiet.script.noSignal).toEqual([{ lineId: expect.any(String), n: 8, text: 'No button reads "Submit", "OK" or "Click here"', pairs: 1 }]);

    // One side breaks it in a later pair: the check counts again, over both pairs.
    recordPair(root, { ...base, withSkill: [{ key: "save", text: "Save changes" }], noSkill: [{ key: "save", text: "Submit" }] });
    const loud = snapshot("real", root).ratingLoops[0].scores[0];
    expect(loud.script.noSignal).toBeUndefined();
    expect(loud.script.tests).toBe(1);
    expect(loud.script.withSkill).toMatchObject({ passed: 1, total: 1 });
    expect(loud.script.noSkill).toMatchObject({ passed: 0.5, total: 1 });
  });

  it("a pair for a skill with no line a script can read has no script part", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-loop-"));
    fs.mkdirSync(path.join(root, ".claude/skills/ux-copy"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude/skills/ux-copy/SKILL.md"), MD.replace("- No error codes like ERR_402 are shown to people", "- Plain words a person would say"));
    fs.mkdirSync(path.join(root, ".rerunix"), { recursive: true });
    fs.writeFileSync(path.join(root, ".rerunix/scan.json"), JSON.stringify(scan(root)));
    const s0 = snapshot("real", root);
    const pair = recordPair(root, {
      jobId: s0.jobs[0].id, jobTitle: s0.jobs[0].title, skill: s0.skills[0], file: "src/a.tsx",
      withSkill: [{ key: "a", text: "x" }], noSkill: [{ key: "a", text: "y" }],
      run: { withSkill: "a", noSkill: "b" },
    });
    expect(pair.lineChecks).toBeUndefined();
    expect(snapshot("real", root).ratingLoops[0].scores[0].script.withSkill.total).toBe(0);
  });

  it("loads old GeneralScore loops into SkillLoopScore", () => {
    const legacy = migrateScore({
      skillId: "x",
      promises: 1,
      scriptTests: 0,
      rated: 1,
      withSkill: { scriptPassed: 0, scriptTotal: 0, humanPoints: 1, humanTotal: 1 },
      noSkill: { scriptPassed: 0, scriptTotal: 0, humanPoints: 0, humanTotal: 1 },
      scriptsOnly: { withSkill: 0, noSkill: 0 },
      tokens: { withSkill: 0, noSkill: 0 },
      raters: 1,
      verdict: "helps",
    });
    expect(legacy.status).toBe("rated");
    expect(legacy.rating.withSkill.points).toBe(1);
  });
});
