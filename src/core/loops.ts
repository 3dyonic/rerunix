/**
 * Rating on a real repo. Your Claude runs a job twice on one file, once following the skill and
 * once with no skill, and records both outputs with the MCP tool record_pair. Each recording is
 * one pair to rate on the designed screens. Stored in .rerunix/loops/<job>.json, nowhere else.
 */
import fs from "node:fs";
import path from "node:path";
import { GeneralScore, RatingLoop, SkillLoopScore, type RatingPair, type Skill } from "../api/schema";
import { ensureRerunixDir, rerunixDir, resolveSkillPath } from "./paths";
import { readAnatomy, skillFolderFiles } from "./anatomy";
import { loadTestPack, pairChecks } from "./line-tests";
import { checkedByScript } from "./pair-checks";

const loopsDir = (root: string) => path.join(rerunixDir(root), "loops");
const loopFile = (root: string, jobId: string) => path.join(loopsDir(root), `${jobId.replace(/[^a-z0-9-]/gi, "-")}.json`);

export function migrateScore(raw: unknown): SkillLoopScore {
  if (raw && typeof raw === "object" && "script" in raw && "rating" in raw) return SkillLoopScore.parse(raw);
  const g = GeneralScore.parse(raw);
  return {
    skillId: g.skillId,
    promises: g.promises,
    script: {
      withSkill: { passed: g.withSkill.scriptPassed, total: g.withSkill.scriptTotal },
      noSkill: { passed: g.noSkill.scriptPassed, total: g.noSkill.scriptTotal },
      tests: g.scriptTests,
      scriptsOnly: g.scriptsOnly,
      ...(g.noSignal ? { noSignal: g.noSignal } : {}),
    },
    rating: {
      withSkill: { points: g.withSkill.humanPoints, total: g.withSkill.humanTotal },
      noSkill: { points: g.noSkill.humanPoints, total: g.noSkill.humanTotal },
      criteria: g.rated,
      raters: g.raters,
    },
    tokens: g.tokens,
    status: g.verdict === "scripts-only" ? "scripts-only" : "rated",
  };
}

export function readLoops(root: string): RatingLoop[] {
  const dir = loopsDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as { scores?: unknown[] };
        if (Array.isArray(data.scores)) data.scores = data.scores.map(migrateScore);
        return [RatingLoop.parse(data)];
      } catch {
        return [];
      }
    });
}

export function writeLoop(root: string, loop: RatingLoop): void {
  ensureRerunixDir(root);
  fs.mkdirSync(loopsDir(root), { recursive: true });
  fs.writeFileSync(loopFile(root, loop.jobId), JSON.stringify(RatingLoop.parse(loop), null, 2) + "\n");
}

/** The closing line on every pair, from the design: the question a person can always answer. */
export const JOB_DONE = { id: "u-done", text: "Did this get the job done?" };

/** Headings whose bullet lines are promises a person can judge: Done when, Quality bar, Rules… */
const PROMISE_HEADING = /done|quality|rule|must|criteria|checklist|standard|principle|guideline|output/i;
const MAX_LINES = 6;

/**
 * The lines to rate for a skill: bullet lines under its promise headings, as written, up to six,
 * then "Did this get the job done?". Fixed rules, no model picks them.
 */
export function criteriaFor(skillMd: string): RatingPair["criteria"] {
  const lines: string[] = [];
  let inPromise = false;
  let fence = false;
  for (const raw of skillMd.split("\n")) {
    if (/^\s*```/.test(raw)) fence = !fence;
    if (fence) continue;
    const h = raw.match(/^#{1,6}\s+(.*)/);
    if (h) {
      inPromise = PROMISE_HEADING.test(h[1]);
      continue;
    }
    const b = raw.match(/^\s*(?:[-*]|\d+\.)\s+(?:\[[ x]\]\s+)?(.{12,200})$/);
    if (inPromise && b && lines.length < MAX_LINES) lines.push(b[1].replace(/\*\*/g, "").trim());
  }
  return [...lines.map((text, i) => ({ id: `l${i + 1}`, text })), JOB_DONE];
}

export interface PairInput {
  jobId: string;
  jobTitle: string;
  skill: Skill;
  /** The repo file the job ran on, such as src/forms/signup.tsx. */
  file: string;
  withSkill: { key: string; text: string }[];
  noSkill: { key: string; text: string }[];
  /** How each side ran, such as "fresh subagent, read SKILL.md first" and "fresh subagent, no skill". */
  run: { withSkill: string; noSkill: string };
}

/** Adds one pair to the job's loop and returns it. */
export function recordPair(root: string, input: PairInput): RatingPair {
  const existing = readLoops(root).find((l) => l.jobId === input.jobId);
  const loop: RatingLoop = existing ?? {
    jobId: input.jobId,
    ranAt: new Date().toISOString(),
    runs: 0,
    title: input.jobTitle,
    summary: "Scripts check the lines they can read. You rate the rest.",
    pairs: [],
    scores: [],
    disagreements: [],
  };
  let md = "";
  try {
    md = fs.readFileSync(resolveSkillPath(input.skill.path, root), "utf8");
  } catch {
    /* unreadable: rate only "Did this get the job done?" */
  }
  // Lines that ban a text are checked by a script on both outputs, and leave the rating list.
  // The tests come from the skill's frozen test pack on disk, not rebuilt on the fly.
  const anatomy = md
    ? readAnatomy({ skillId: input.skill.id, markdown: md, files: skillFolderFiles(path.dirname(resolveSkillPath(input.skill.path, root))) })
    : null;
  const loaded = anatomy ? loadTestPack(input.skill.id, anatomy.skillHash, root) : { ok: false as const, reason: "No SKILL.md to read." };
  const pack = loaded.ok ? loaded.pack : null;
  const lineChecks = pack ? pairChecks(pack, input.withSkill, input.noSkill) : [];
  const criteria = criteriaFor(md).filter((c) => !checkedByScript(c.text, lineChecks));
  const n = loop.pairs.length + 1;
  const pair: RatingPair = {
    id: `pair-${n}`,
    jobId: input.jobId,
    skillId: input.skill.id,
    file: input.file,
    index: n,
    of: n,
    withSkill: input.withSkill,
    noSkill: input.noSkill,
    criteria,
    answers: {},
    done: false,
    run: { ...input.run, noSkillLoaded: false },
    ...(lineChecks.length && pack ? { lineChecks, testPack: pack.hash } : {}),
    ...(!loaded.ok && anatomy ? { testPackNotChecked: loaded.reason } : {}),
  };
  const pairs = [...loop.pairs, pair].map((p, i, all) => ({ ...p, index: i + 1, of: all.length }));
  const scores: SkillLoopScore[] = loop.scores.some((s) => s.skillId === input.skill.id)
    ? loop.scores
    : [
        ...loop.scores,
        {
          skillId: input.skill.id,
          promises: criteria.length + lineChecks.length,
          script: { withSkill: { passed: 0, total: 0 }, noSkill: { passed: 0, total: 0 }, tests: 0, scriptsOnly: { withSkill: 0, noSkill: 0 } },
          rating: {
            withSkill: { points: 0, total: criteria.length },
            noSkill: { points: 0, total: criteria.length },
            criteria: criteria.length,
            raters: 0,
          },
          tokens: { withSkill: 0, noSkill: 0 },
          status: "scripts-only",
        },
      ];
  writeLoop(root, { ...loop, pairs, scores, runs: loop.runs + 2, ranAt: new Date().toISOString() });
  return pair;
}
