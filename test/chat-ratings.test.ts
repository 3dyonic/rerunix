/**
 * The job page shows the ratings given on the chat card. Both read the same records and say the counts in the
 * same sentence, so the two places cannot disagree.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readLoops, recordPair } from "../src/core/loops";
import { snapshot } from "../src/core/data";
import { scan, writeScan } from "../src/core/scan";
import { chatRatings, preferPair, sideA } from "../src/core/pair-preference";
import { rateAnswer } from "../src/mcp/answer";

const MD = `---
name: ux-copy
description: Use when the user asks to fix error messages.
---
# UX copy

## Done when
- Every error message says what happened and what to do next
`;

function repo(pairs: number) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-chat-ratings-"));
  fs.mkdirSync(path.join(root, ".claude/skills/ux-copy"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude/skills/ux-copy/SKILL.md"), MD);
  writeScan(scan(root), root);
  const s = snapshot("real", root);
  const job = s.jobs[0];
  for (let i = 0; i < pairs; i++)
    recordPair(root, {
      jobId: job.id, jobTitle: job.title, skill: s.skills[0], file: `src/form-${i}.tsx`,
      withSkill: [{ key: "e1", text: `Enter an email like name@example.com. (${i})` }],
      noSkill: [{ key: "e1", text: `Invalid email. (${i})` }],
      run: { withSkill: "fresh subagent, read SKILL.md", noSkill: "fresh subagent, no skill" },
    });
  const skillSide = (p: string) => (sideA(job.id, p) === "skill" ? "A" : "B");
  const noneSide = (p: string) => (sideA(job.id, p) === "skill" ? "B" : "A");
  return { root, job, skillSide, noneSide };
}

type Card = { sections: { rows: { title: string; sub: string }[] }[] };

describe("the job page's ratings from chat", () => {
  it("has nothing to show before a pair is rated on the card", () => {
    const r = repo(2);
    expect(chatRatings(readLoops(r.root)[0])).toEqual({ rated: 0, total: 2, rows: [] });
  });

  it("counts only the rated pairs, per skill", () => {
    const r = repo(3);
    preferPair(r.job.id, "pair-2", r.noneSide("pair-2"), r.root);
    expect(chatRatings(readLoops(r.root)[0])).toEqual({
      rated: 1,
      total: 3,
      rows: [{ skillId: "ux-copy", sentence: "With the skill better in 0 of 1, without it in 1, about the same in 0." }],
    });
  });

  it("says exactly what the chat card says once every pair is rated", () => {
    const r = repo(3);
    preferPair(r.job.id, "pair-1", r.skillSide("pair-1"), r.root);
    preferPair(r.job.id, "pair-2", "same", r.root);
    const last = (rateAnswer(r.job.id, "pair-3", r.skillSide("pair-3"), "real", r.root) as { structuredContent: { card: Card } }).structuredContent.card;
    const page = chatRatings(readLoops(r.root)[0]);
    expect(page.rated).toBe(3);
    expect(page.rows.map((x) => x.sentence)).toEqual(last.sections[0].rows.map((x) => x.sub));
    expect(page.rows[0].sentence).toBe("With the skill better in 2 of 3, without it in 0, about the same in 1.");
  });

  it("the job page shows the block from this job's records", () => {
    const page = fs.readFileSync(path.join(process.cwd(), "app/jobs/[id]/page.tsx"), "utf8");
    expect(page).toMatch(/<ChatRatings loop=\{findLoop\(snap, job\.id\)\}/);
    const block = fs.readFileSync(path.join(process.cwd(), "components/rating/ChatRatings.tsx"), "utf8");
    expect(block).toMatch(/chatRatings\(loop\)/);
    expect(block).toMatch(/if \(rated === 0\) return null/);
  });
});
