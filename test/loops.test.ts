import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { criteriaFor, JOB_DONE, readLoops, recordPair } from "../src/core/loops";
import { finishPair, ratePair, snapshot } from "../src/core/data";
import { scan } from "../src/core/scan";

const MD = `---
name: ux-copy
description: Use for "fix my error messages".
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
    fs.writeFileSync(path.join(root, ".rerunix/scan.json"), JSON.stringify(result));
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
    expect(s2.ratingLoops[0].scores[0].verdict).toBe("helps");
    expect(readLoops(root)[0].pairs[0].done).toBe(true);
  });
});
