/**
 * The person's ratings: each promise no script can judge (Met, Partly, Not met on both sides of a
 * pair), and the closing question "Did this get the job done?". Only the person writes them, they
 * stay in this repo, they never move the script column, and the score says how many pairs it rests on.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { JOB_DONE, readLoops, recordPair } from "../src/core/loops";
import { finishPair, ratePair, snapshot } from "../src/core/data";
import { callTool, MCP_TOOLS } from "../src/mcp/tools";
import { scan, writeScan } from "../src/core/scan";
import { GET as getRatings, POST as postRating } from "../app/api/jobs/[id]/ratings/route";
import type { RatingPair, RatingValue } from "../src/api/schema";

const MD = `---
name: ux-copy
description: Use when the user asks to fix error messages.
---
# UX copy

## Done when
- Every error message says what happened and what to do next
- The message is written in plain words a person would say
`;

// Two lines a script checks on both outputs, and one only a person can judge.
const BANS = `---
name: button-copy
description: Use when the user asks to fix button labels.
---
# Button copy

## Rules
- No button reads "Submit", "OK" or "Click here"
- A label names what happens next
`;

function repo(md = MD, name = "ux-copy") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-rate-"));
  fs.mkdirSync(path.join(root, ".claude/skills", name), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude/skills", name, "SKILL.md"), md);
  writeScan(scan(root), root);
  const s = snapshot("real", root);
  return { root, job: s.jobs[0], skill: s.skills[0] };
}

function record(r: ReturnType<typeof repo>, file = "src/a.tsx"): RatingPair {
  return recordPair(r.root, {
    jobId: r.job.id, jobTitle: r.job.title, skill: r.skill, file,
    withSkill: [{ key: "save", text: "Save changes" }, { key: "e1", text: "Enter an email like name@example.com." }],
    noSkill: [{ key: "save", text: "Submit" }, { key: "e1", text: "Invalid email." }],
    run: { withSkill: "fresh subagent, read SKILL.md", noSkill: "fresh subagent, no skill" },
  });
}

function rateAll(r: ReturnType<typeof repo>, pair: RatingPair, skill: RatingValue, none: RatingValue) {
  for (const c of pair.criteria) {
    expect(ratePair("real", r.job.id, pair.id, c.id, "skill", skill, r.root)).toEqual({ ok: true });
    expect(ratePair("real", r.job.id, pair.id, c.id, "none", none, r.root)).toEqual({ ok: true });
  }
}

const score = (root: string) => readLoops(root)[0].scores[0];

/** Every file under the repo with a hash of its bytes. */
function tree(root: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else out.set(path.relative(root, f), crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex"));
    }
  };
  walk(root);
  return out;
}

describe("8.01: the person's rating of each promise no script can judge", () => {
  it("keeps each rating in this repo's loop file and nowhere else, and reads it back", () => {
    const r = repo();
    const pair = record(r);
    const before = tree(r.root);
    rateAll(r, pair, "met", "partly");
    expect(finishPair("real", r.job.id, pair.id, r.root)).toEqual({ ok: true });
    const after = tree(r.root);
    const changed = [...after.keys()].filter((f) => before.get(f) !== after.get(f));
    expect(changed).toEqual([path.join(".rerunix", "loops", `${r.job.id}.json`)]);
    const back = readLoops(r.root)[0].pairs[0];
    expect(back.done).toBe(true);
    for (const c of pair.criteria) expect(back.answers[c.id]).toEqual({ skill: "met", none: "partly" });
  });

  it("counts Met as 1, Partly as a half and Not met as 0, averaged over the rated pairs", () => {
    const r = repo();
    const one = record(r, "src/a.tsx");
    const two = record(r, "src/b.tsx");
    expect(one.criteria).toHaveLength(3);
    rateAll(r, one, "met", "not-met");
    finishPair("real", r.job.id, one.id, r.root);
    rateAll(r, { ...two, criteria: two.criteria }, "partly", "partly");
    finishPair("real", r.job.id, two.id, r.root);
    const s = score(r.root);
    expect(s.rating.withSkill).toEqual({ points: 2.25, total: 3 });
    expect(s.rating.noSkill).toEqual({ points: 0.75, total: 3 });
    expect(s.status).toBe("rated");
  });

  it("says how many rated pairs the rating rests on", () => {
    const r = repo();
    const one = record(r, "src/a.tsx");
    const two = record(r, "src/b.tsx");
    expect(score(r.root).rating.pairs ?? 0).toBe(0);
    rateAll(r, one, "met", "met");
    finishPair("real", r.job.id, one.id, r.root);
    expect(score(r.root).rating.pairs).toBe(1);
    rateAll(r, two, "met", "met");
    finishPair("real", r.job.id, two.id, r.root);
    expect(score(r.root).rating.pairs).toBe(2);
  });

  it("will not finish a pair until both sides of every line are rated", () => {
    const r = repo();
    const pair = record(r);
    const [first, ...rest] = pair.criteria;
    ratePair("real", r.job.id, pair.id, first.id, "skill", "met", r.root);
    for (const c of rest) {
      ratePair("real", r.job.id, pair.id, c.id, "skill", "met", r.root);
      ratePair("real", r.job.id, pair.id, c.id, "none", "met", r.root);
    }
    expect(finishPair("real", r.job.id, pair.id, r.root)).toMatchObject({ ok: false, status: 400 });
    expect(readLoops(r.root)[0].pairs[0].done).toBe(false);
    expect(score(r.root).status).toBe("scripts-only");
  });

  it("refuses a line or a value that is not on the pair", () => {
    const r = repo();
    const pair = record(r);
    expect(ratePair("real", r.job.id, pair.id, "l99", "skill", "met", r.root)).toMatchObject({ ok: false, status: 400 });
    expect(ratePair("real", r.job.id, "pair-9", pair.criteria[0].id, "skill", "met", r.root)).toMatchObject({ ok: false, status: 404 });
    expect(readLoops(r.root)[0].pairs[0].answers).toEqual({});
  });

  it("changes the score when a finished pair's rating is corrected", () => {
    const r = repo();
    const pair = record(r);
    rateAll(r, pair, "met", "met");
    finishPair("real", r.job.id, pair.id, r.root);
    expect(score(r.root).rating.noSkill.points).toBe(3);
    for (const c of pair.criteria) ratePair("real", r.job.id, pair.id, c.id, "none", "not-met", r.root);
    expect(score(r.root).rating.noSkill.points).toBe(0);
  });

  it("keeps the rate between 0 and 1 when the skill's lines changed between two pairs", () => {
    const r = repo();
    const one = record(r, "src/a.tsx");
    fs.writeFileSync(path.join(r.root, ".claude/skills/ux-copy/SKILL.md"), `${MD}- Each message fits on one line of the screen\n- The message never blames the person who typed\n`);
    const two = record(r, "src/b.tsx");
    expect(two.criteria.length).toBe(one.criteria.length + 2);
    rateAll(r, one, "met", "met");
    finishPair("real", r.job.id, one.id, r.root);
    rateAll(r, two, "met", "met");
    finishPair("real", r.job.id, two.id, r.root);
    const w = score(r.root).rating.withSkill;
    expect(w.points / w.total).toBe(1);
  });

  it("never moves the script column: the same outputs score the same whatever you rate", () => {
    const bands = (["met", "not-met"] as const).map((v) => {
      const r = repo(BANS, "button-copy");
      const pair = record(r);
      expect(pair.lineChecks?.length).toBeGreaterThan(0);
      rateAll(r, pair, v, v);
      finishPair("real", r.job.id, pair.id, r.root);
      return score(r.root);
    });
    expect(bands[0].rating.withSkill.points).not.toBe(bands[1].rating.withSkill.points);
    expect(bands[0].script).toEqual(bands[1].script);
  });

  it("can only be written by the person: no MCP tool rates, and record_pair keeps no answers it is sent", () => {
    expect(MCP_TOOLS.map((t) => t.name).filter((n) => /rat(e|ing)|finish|answer|score/i.test(n))).toEqual([]);
    const r = repo();
    const s = snapshot("real", r.root);
    const before = process.env.RERUNIX_ROOT;
    process.env.RERUNIX_ROOT = r.root;
    try {
      const out = callTool("record_pair", {
        job: r.job.id, skill: r.skill.id, file: "src/a.tsx",
        withSkill: [{ key: "a", text: "x" }], noSkill: [{ key: "a", text: "y" }],
        withSkillRun: "with", noSkillRun: "without", noSkillLoaded: false,
        answers: { u_done: { skill: "met", none: "not-met" } }, done: true,
      }, s.mode, r.root) as { data: { saved: boolean } };
      expect(out.data.saved).toBe(true);
    } finally {
      process.env.RERUNIX_ROOT = before;
    }
    const pair = readLoops(r.root)[0].pairs[0];
    expect(pair.answers).toEqual({});
    expect(pair.done).toBe(false);
    expect(score(r.root).status).toBe("scripts-only");
  });

  it("the app's ratings route saves a rating, refuses a bad one, and finishes the pair", async () => {
    const r = repo();
    const pair = record(r);
    const before = process.env.RERUNIX_ROOT;
    process.env.RERUNIX_ROOT = r.root;
    const ctx = { params: Promise.resolve({ id: r.job.id }) };
    const post = (body: unknown) =>
      postRating(new NextRequest(`http://localhost/api/jobs/${r.job.id}/ratings`, { method: "POST", body: JSON.stringify(body), headers: { cookie: "rerunix-mode=real" } }), ctx);
    try {
      const badValue = await post({ action: "rate", pairId: pair.id, criterionId: pair.criteria[0].id, side: "skill", value: "great" }).catch(() => null);
      expect(badValue?.status).toBe(400);
      expect(readLoops(r.root)[0].pairs[0].answers).toEqual({});
      for (const c of pair.criteria) {
        expect((await post({ action: "rate", pairId: pair.id, criterionId: c.id, side: "skill", value: "met" })).status).toBe(200);
        expect((await post({ action: "rate", pairId: pair.id, criterionId: c.id, side: "none", value: "not-met" })).status).toBe(200);
      }
      const done = await post({ action: "finish", pairId: pair.id });
      expect(done.status).toBe(200);
      const got = (await (await getRatings(new NextRequest(`http://localhost/api/jobs/${r.job.id}/ratings`, { headers: { cookie: "rerunix-mode=real" } }), ctx)).json()) as {
        data: { scores: { rating: { pairs?: number; withSkill: { points: number } } }[] };
      };
      expect(got.data.scores[0].rating.withSkill.points).toBe(3);
      expect(got.data.scores[0].rating.pairs).toBe(1);
    } finally {
      process.env.RERUNIX_ROOT = before;
    }
  });
});

describe("8.02: the person's answer to \"Did this get the job done?\"", () => {
  it("closes every pair, also when scripts check every other line or the SKILL.md cannot be read", () => {
    const plain = repo();
    expect(record(plain).criteria.at(-1)).toEqual(JOB_DONE);
    const bans = repo(BANS, "button-copy");
    const p = record(bans);
    expect(p.criteria.at(-1)).toEqual(JOB_DONE);
    expect(p.criteria.filter((c) => c.id === JOB_DONE.id)).toHaveLength(1);
    const gone = repo();
    fs.rmSync(path.join(gone.root, ".claude/skills/ux-copy/SKILL.md"));
    expect(record(gone).criteria).toEqual([JOB_DONE]);
  });

  it("is kept apart from the promises, per side, with how many pairs answered it", () => {
    const r = repo();
    const pairs = ["src/a.tsx", "src/b.tsx", "src/c.tsx"].map((f) => record(r, f));
    const answer = (pair: RatingPair, skill: RatingValue, none: RatingValue) => {
      for (const c of pair.criteria) {
        const isDone = c.id === JOB_DONE.id;
        ratePair("real", r.job.id, pair.id, c.id, "skill", isDone ? skill : "met", r.root);
        ratePair("real", r.job.id, pair.id, c.id, "none", isDone ? none : "met", r.root);
      }
      finishPair("real", r.job.id, pair.id, r.root);
    };
    answer(pairs[0], "met", "not-met");
    answer(pairs[1], "met", "partly");
    answer(pairs[2], "partly", "not-met");
    const s = score(r.root);
    expect(s.rating.jobDone).toEqual({
      withSkill: { met: 2, partly: 1, notMet: 0 },
      noSkill: { met: 0, partly: 1, notMet: 2 },
    });
    // The promise lines were all Met on both sides: only the job-done answer tells the sides apart.
    expect(s.rating.pairs).toBe(3);
  });
});
