/**
 * One rating for a whole pair, from the chat card: the sides show blind as Side A and Side B in a fixed order, a tap
 * saves the side chosen and the time on the pair, and the card moves to the next pair. Claude cannot call the tool,
 * and record_pair keeps no rating it is sent. Sample pairs show but cannot be rated.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readLoops, recordPair } from "../src/core/loops";
import { snapshot } from "../src/core/data";
import { scan, writeScan } from "../src/core/scan";
import { choiceOf, preferPair, sideA, sideOf } from "../src/core/pair-preference";
import { cardView, rateAnswer, toolAnswer } from "../src/mcp/answer";
import { buildMcp } from "../src/mcp/server";
import { MCP_TOOLS } from "../src/mcp/tools";

const MD = `---
name: ux-copy
description: Use when the user asks to fix error messages.
---
# UX copy

## Done when
- Every error message says what happened and what to do next
`;

function repo(pairs = 3) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-prefer-"));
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
  return { root, job };
}

type Card = { view: string; title: string; meta: string; footer?: string; text: string; pair?: { pair: string; a: string[]; b: string[]; chosen: string | null; canRate: boolean }; sections: { title: string | null; rows: { title: string; sub: string; open?: { view: string } }[] }[] };
const card = (a: unknown) => (a as { structuredContent?: { card: Card } }).structuredContent?.card;

describe("the blind order", () => {
  it("is fixed by the ids, and a tap maps back to the side that was shown", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `pair-${i + 1}`);
    expect(ids.map((p) => sideA("fix-errors", p))).toEqual(ids.map((p) => sideA("fix-errors", p)));
    // Both orders occur, so Side A is not always the skill.
    expect(new Set(ids.map((p) => sideA("fix-errors", p)))).toEqual(new Set(["skill", "none"]));
    for (const p of ids) {
      expect(choiceOf("fix-errors", p, "A")).toBe(sideA("fix-errors", p));
      expect(choiceOf("fix-errors", p, "B")).not.toBe(sideA("fix-errors", p));
      expect(choiceOf("fix-errors", p, "same")).toBe("same");
      for (const side of ["A", "B", "same"] as const) expect(sideOf("fix-errors", p, choiceOf("fix-errors", p, side))).toBe(side);
    }
  });
});

describe("rating a pair from the card on a real repo", () => {
  it("record_pair shows the first pair to rate, blind, with the sides in the shown order", () => {
    const r = repo(1);
    const s = snapshot("real", r.root);
    const before = process.env.RERUNIX_ROOT;
    process.env.RERUNIX_ROOT = r.root;
    const a = toolAnswer("record_pair", {
      job: r.job.id, skill: s.skills[0].id, file: "src/b.tsx",
      withSkill: [{ key: "e1", text: "With: say what to do next." }], noSkill: [{ key: "e1", text: "Without: error." }],
      withSkillRun: "with", noSkillRun: "without", noSkillLoaded: false, preference: { choice: "skill", at: "2030-01-01" },
    }, "real", r.root);
    process.env.RERUNIX_ROOT = before;
    const c = card(a)!;
    expect(c.view).toBe("rate");
    expect(c.title).toBe("Rate pair 1 of 2");
    expect(c.meta).toBe(`${r.job.title} · src/form-0.tsx · blind`);
    const shownFirst = sideA(r.job.id, "pair-1") === "skill" ? "Enter an email like name@example.com. (0)" : "Invalid email. (0)";
    expect(c.pair).toMatchObject({ pair: "pair-1", chosen: null, canRate: true });
    expect(c.pair!.a).toEqual([shownFirst]);
    expect(c.footer).toBe("Each tap is saved on your computer. 0 of 2 rated.");
    expect(c.text).toBe(`Pair 1 of 2 for ${r.job.title}, blind. 0 of 2 rated. Rate it on the card or in the app. Rerunix does not read your rating from this chat.`);
    // record_pair keeps no rating it is sent: only the card's button writes one.
    expect(readLoops(r.root)[0].pairs.every((p) => p.preference === undefined)).toBe(true);
  });

  it("a refused recording shows no card", () => {
    const r = repo(1);
    const a = toolAnswer("record_pair", { job: r.job.id, skill: "nope", file: "x", withSkill: [], noSkill: [], noSkillLoaded: false }, "real", r.root);
    expect(card(a)).toBeUndefined();
  });

  it("a tap saves the side and the time, moves to the next pair, and keeps the first rating", () => {
    const r = repo(2);
    const before = card(rateAnswer(r.job.id, "pair-1", "A", "real", r.root))!;
    const saved = readLoops(r.root)[0].pairs[0].preference!;
    expect(saved.choice).toBe(sideA(r.job.id, "pair-1"));
    expect(saved.at).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(Object.keys(saved).sort()).toEqual(["at", "choice"]);
    expect(before.title).toBe("Rate pair 2 of 2");
    expect(before.footer).toBe("Each tap is saved on your computer. 1 of 2 rated.");
    // A second tap on the same pair changes nothing.
    rateAnswer(r.job.id, "pair-1", "B", "real", r.root);
    expect(readLoops(r.root)[0].pairs[0].preference).toEqual(saved);
  });

  it("when every pair is rated, says what the ratings show per skill, with the counts", () => {
    const r = repo(3);
    const skillSide = (p: string) => (sideA(r.job.id, p) === "skill" ? "A" : "B");
    const noneSide = (p: string) => (sideA(r.job.id, p) === "skill" ? "B" : "A");
    preferPair(r.job.id, "pair-1", skillSide("pair-1"), r.root);
    preferPair(r.job.id, "pair-2", skillSide("pair-2"), r.root);
    const last = card(rateAnswer(r.job.id, "pair-3", noneSide("pair-3"), "real", r.root))!;
    expect(last.title).toBe("Every pair is rated");
    expect(last.pair).toBeUndefined();
    expect(last.sections[0].rows).toEqual([{ title: "ux-copy", sub: "With the skill better in 2 of 3, without it in 1, about the same in 0." }]);
    expect(last.text).toBe(`${r.job.title}: all 3 pairs rated by the person.\nux-copy: with the skill better in 2 of 3, without it in 1, about the same in 0.`);
  });

  it("the job card offers the pairs to rate, with how many are rated", () => {
    const r = repo(2);
    preferPair(r.job.id, "pair-1", "same", r.root);
    const j = cardView("job", r.job.id, "real", r.root) as unknown as Card;
    const sec = j.sections.find((x) => x.title === "Your rating")!;
    expect(sec.rows[0]).toMatchObject({ sub: "1 of 2 pairs rated, blind", open: { view: "rate", id: r.job.id } });
    expect(j.text).toContain("Your rating: 1 of 2 pairs rated, blind.");
  });

  it("refuses a pair that is not there, and writes nothing", () => {
    const r = repo(1);
    expect(rateAnswer(r.job.id, "pair-9", "A", "real", r.root).isError).toBe(true);
    expect(readLoops(r.root)[0].pairs[0].preference).toBeUndefined();
  });
});

describe("who can rate", () => {
  it("sample pairs show, but have no buttons, and the tool refuses them", () => {
    const s = snapshot("sample");
    const loop = s.ratingLoops.find((l) => l.pairs.length)!;
    const c = cardView("rate", loop.jobId, "sample") as unknown as Card;
    expect(c.pair?.canRate).toBe(false);
    expect(c.footer).toBe("Sample data: rate pairs of your own skills.");
    expect(rateAnswer(loop.jobId, loop.pairs[0].id, "A", "sample", fs.mkdtempSync(path.join(os.tmpdir(), "rx-prefer-s-"))).isError).toBe(true);
  });

  it("only the card can call rate_pair: the host keeps it from Claude", () => {
    expect(MCP_TOOLS.map((t) => t.name)).not.toContain("rate_pair");
    const tools = (buildMcp("real", "0.0.0") as unknown as { _registeredTools: Record<string, { _meta?: { ui?: { visibility?: string[] } } }> })._registeredTools;
    expect(tools.rate_pair._meta?.ui?.visibility).toEqual(["app"]);
  });
});
