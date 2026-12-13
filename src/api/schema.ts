/**
 * The local API contract. Screens, the CLI and the MCP server all read data shaped by these
 * schemas, so Phase 2 can swap sample data for real runs without touching a screen.
 */
import { z } from "zod";
import type { AfterLoad } from "../core/after-load";

export const DataMode = z.enum(["empty", "sample", "real"]);
export type DataMode = z.infer<typeof DataMode>;

/** Where skills come from. */
export const Source = z.object({
  id: z.string(),
  kind: z.enum(["repo", "folder", "git"]),
  label: z.string(),
  path: z.string(),
  /** Set by Rerunix for the repo itself; it cannot be removed. */
  builtIn: z.boolean(),
  skillCount: z.number().int().nonnegative(),
});
export type Source = z.infer<typeof Source>;

/** The state of a job or skill, in plain words. */
export const ProofState = z.enum(["not-run", "proven", "changed", "needs-rating", "cant-read"]);
export type ProofState = z.infer<typeof ProofState>;

export const Skill = z.object({
  id: z.string(),
  name: z.string(),
  maker: z.string(),
  sourceId: z.string(),
  path: z.string(),
  description: z.string(),
  /** A plain one-line purpose, for the card. */
  purpose: z.string(),
  /** Rough size Claude reads when it loads the skill. */
  tokens: z.number().int().nonnegative(),
  uses: z.number().int().nonnegative(),
  state: ProofState,
  version: z.string(),
  jobIds: z.array(z.string()),
  /** Set when the front matter could not be read. */
  problem: z.string().optional(),
  addedAt: z.string().optional(),
  /** Where the skill came from: a pack, plugin or repo. "how" says which rule found it. */
  origin: z
    .object({ label: z.string(), url: z.string().optional(), path: z.string().optional(), how: z.enum(["manifest", "plugin", "submodule", "front-matter", "parent", "folder", "author", "prefix", "none"]) })
    .optional(),
});
export type Skill = z.infer<typeof Skill>;

/** One skill saying it does a job, with the line that says so. */
export const Claim = z.object({
  skillId: z.string(),
  quote: z.string(),
  line: z.number().int().positive().optional(),
});
export type Claim = z.infer<typeof Claim>;

export const Check = z.object({
  id: z.string(),
  label: z.string(),
  /** script: a fixed script decides. rating: a person marks Met, Partly or Not met. */
  by: z.enum(["script", "rating"]),
  kind: z.string().optional(),
  /** The SKILL.md line the check comes from, quoted. */
  fromLine: z.string().optional(),
});
export type Check = z.infer<typeof Check>;

export const SideResult = z.object({
  /** null is the run with no skill: the baseline. */
  skillId: z.string().nullable(),
  passed: z.number().int().nonnegative(),
  total: z.number().int().positive(),
  runsAgree: z.number().int().nonnegative(),
  runs: z.number().int().positive(),
  tokensPerRun: z.number().int().nonnegative(),
  verdict: z.enum(["best", "helps", "no-benefit", "baseline"]),
  /** Run ids behind the numbers. */
  runIds: z.array(z.string()),
});
export type SideResult = z.infer<typeof SideResult>;

export const JobResult = z.object({
  ranAt: z.string(),
  runs: z.number().int().positive(),
  tokens: z.number().int().nonnegative(),
  title: z.string(),
  summary: z.string(),
  sides: z.array(SideResult),
  byCheck: z.array(
    z.object({
      checkId: z.string(),
      /** key: skill id, or "none" for no skill */
      results: z.record(z.string(), z.enum(["pass", "fail", "n/a"])),
    }),
  ),
  checkNote: z.string(),
});
export type JobResult = z.infer<typeof JobResult>;

export const Estimate = z.object({
  runs: z.number().int().positive(),
  runsPerSide: z.number().int().positive(),
  tokens: z.number().int().nonnegative(),
  minutes: z.number().int().positive(),
  model: z.string(),
  parallel: z.number().int().positive(),
  perSide: z.array(z.object({ skillId: z.string().nullable(), perRun: z.number().int(), total: z.number().int() })),
});
export type Estimate = z.infer<typeof Estimate>;

export const Job = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  uses: z.number().int().nonnegative(),
  state: ProofState,
  claims: z.array(Claim),
  checks: z.array(Check),
  sampleInput: z.string(),
  estimate: Estimate.nullable(),
  result: JobResult.nullable(),
  /** Pairs waiting for a person's rating after the last run. */
  pendingRatings: z.number().int().nonnegative(),
});
export type Job = z.infer<typeof Job>;

/* ---------- Rating loop (4.x) ---------- */

export const RatingValue = z.enum(["met", "partly", "not-met"]);
export type RatingValue = z.infer<typeof RatingValue>;

/** One "never write this" line of the skill, checked by a script on both outputs of a pair. */
const CheckedSide = z.object({
  items: z.number().int().nonnegative(),
  /** The keys of the items that break the line. */
  broken: z.array(z.string()),
  /** False when the side fails the check. Left out on older pairs: then the side passes when nothing is broken. */
  pass: z.boolean().optional(),
  /** One line on why the side fails, when no single item is to blame. */
  why: z.string().optional(),
});
export const PairLineCheck = z.object({
  lineId: z.string(),
  n: z.number().int().positive(),
  text: z.string(),
  /** The hash of the line's text when the check was made. */
  lineHash: z.string().optional(),
  /** The check kind. Left out on older pairs, which only had "never-written". */
  kind: z.string().optional(),
  /** What the script looks at, in plain words. */
  checks: z.string().optional(),
  /** "proxy": the check catches a clear break, but passing it does not show the line was fully kept. */
  strength: z.enum(["firm", "proxy"]).optional(),
  /** What the check was filled with, in the line's own words: the banned texts, the examples, the limit. */
  banned: z.array(z.string()),
  /** Per side: how many items it holds, and the keys of the items that hold a banned text. */
  withSkill: CheckedSide,
  noSkill: CheckedSide,
});
export type PairLineCheck = z.infer<typeof PairLineCheck>;

export const RatingPair = z.object({
  id: z.string(),
  jobId: z.string(),
  skillId: z.string(),
  file: z.string(),
  index: z.number().int().positive(),
  of: z.number().int().positive(),
  withSkill: z.array(z.object({ key: z.string(), text: z.string() })),
  noSkill: z.array(z.object({ key: z.string(), text: z.string() })),
  criteria: z.array(z.object({ id: z.string(), text: z.string() })),
  /** criterion id -> { skill, none } */
  answers: z.record(z.string(), z.object({ skill: RatingValue.optional(), none: RatingValue.optional() })),
  done: z.boolean(),
  /** One rating for the whole pair, from the chat card: which side did the job better, or about the same. */
  preference: z.object({ choice: z.enum(["skill", "none", "same"]), at: z.string() }).optional(),
  /** How each side ran, as Claude reported it to record_pair. The no-skill side must run without the skill. */
  run: z.object({ withSkill: z.string(), noSkill: z.string(), noSkillLoaded: z.literal(false) }).optional(),
  /** Lines a script checked on both outputs. They are left out of `criteria`. */
  lineChecks: z.array(PairLineCheck).optional(),
  /** The hash of the frozen test pack the script checks came from. */
  testPack: z.string().optional(),
  /** When the frozen pack could not be loaded (missing, hash mismatch, or parse error). */
  testPackNotChecked: z.string().optional(),
});
export type RatingPair = z.infer<typeof RatingPair>;

export const ScorePart = z.object({
  scriptPassed: z.number(),
  scriptTotal: z.number(),
  humanPoints: z.number(),
  humanTotal: z.number(),
});
export type ScorePart = z.infer<typeof ScorePart>;

export const ScriptBand = z.object({
  withSkill: z.object({ passed: z.number(), total: z.number() }),
  noSkill: z.object({ passed: z.number(), total: z.number() }),
  tests: z.number().int(),
  scriptsOnly: z.object({ withSkill: z.number(), noSkill: z.number() }),
  noSignal: z
    .array(z.object({ lineId: z.string(), n: z.number().int().positive(), text: z.string(), pairs: z.number().int().positive() }))
    .optional(),
});
export type ScriptBand = z.infer<typeof ScriptBand>;

export const RatingBand = z.object({
  withSkill: z.object({ points: z.number(), total: z.number() }),
  noSkill: z.object({ points: z.number(), total: z.number() }),
  criteria: z.number().int(),
  raters: z.number().int().nonnegative(),
  /** How many finished pairs the rating rests on. Left out on loops scored before it was kept. */
  pairs: z.number().int().nonnegative().optional(),
  /** The answers to "Did this get the job done?", counted per side over the finished pairs. */
  jobDone: z
    .object({
      withSkill: z.object({ met: z.number().int(), partly: z.number().int(), notMet: z.number().int() }),
      noSkill: z.object({ met: z.number().int(), partly: z.number().int(), notMet: z.number().int() }),
    })
    .optional(),
});
export type RatingBand = z.infer<typeof RatingBand>;

/** Script column and rating band stay apart; no blended helps / no-benefit verdict until Stage 3. */
export const SkillLoopScore = z.object({
  skillId: z.string(),
  promises: z.number().int(),
  script: ScriptBand,
  rating: RatingBand,
  tokens: z.object({ withSkill: z.number().int(), noSkill: z.number().int() }),
  status: z.enum(["scripts-only", "rated"]),
});
export type SkillLoopScore = z.infer<typeof SkillLoopScore>;

/** @deprecated Loaded loops may still store this shape; readLoops migrates to SkillLoopScore. */
export const GeneralScore = z.object({
  skillId: z.string(),
  promises: z.number().int(),
  scriptTests: z.number().int(),
  rated: z.number().int(),
  withSkill: ScorePart,
  noSkill: ScorePart,
  scriptsOnly: z.object({ withSkill: z.number(), noSkill: z.number() }),
  tokens: z.object({ withSkill: z.number().int(), noSkill: z.number().int() }),
  raters: z.number().int().nonnegative(),
  verdict: z.enum(["helps", "no-benefit", "scripts-only", "rated"]),
  noSignal: z
    .array(z.object({ lineId: z.string(), n: z.number().int().positive(), text: z.string(), pairs: z.number().int().positive() }))
    .optional(),
});
export type GeneralScore = z.infer<typeof GeneralScore>;

export const Disagreement = z.object({
  id: z.string(),
  jobId: z.string(),
  skillId: z.string(),
  text: z.string(),
  proposedTest: z.string(),
  accepted: z.boolean(),
  proof: z.object({ goodPass: z.string(), brokenFail: z.string(), twice: z.string() }),
});
export type Disagreement = z.infer<typeof Disagreement>;

export const RatingLoop = z.object({
  jobId: z.string(),
  ranAt: z.string(),
  runs: z.number().int(),
  pairs: z.array(RatingPair),
  scores: z.array(SkillLoopScore),
  disagreements: z.array(Disagreement),
  title: z.string(),
  summary: z.string(),
});
export type RatingLoop = z.infer<typeof RatingLoop>;

/* ---------- Promises, real use, test runs ---------- */

export const Promise_ = z.object({
  id: z.string(),
  text: z.string(),
  section: z.string(),
  by: z.enum(["script", "rating"]),
  kind: z.string().optional(),
  checks: z.string(),
  proof: z.string().optional(),
  whyNotScript: z.string().optional(),
  question: z.string().optional(),
});
export type Promise_ = z.infer<typeof Promise_>;

export const Promises = z.object({
  skillId: z.string(),
  items: z.array(Promise_),
  checksHash: z.string(),
  skillVersion: z.string(),
});
export type Promises = z.infer<typeof Promises>;

export const LineState = z.enum(["followed", "broken", "skipped", "did-not-come-up"]);
export type LineState = z.infer<typeof LineState>;

/** One instruction line of a skill, set against the sessions where Claude loaded the skill. */
export const ObservedLine = z.object({
  lineId: z.string(),
  n: z.number().int(),
  kind: z.string(),
  text: z.string(),
  /** "never-written": the line bans a text. A session where it held counts as followed, shown as "Not written". */
  check: z.enum(["step-happened", "never-written"]),
  conditional: z.boolean(),
  counts: z.object({ followed: z.number().int(), broken: z.number().int(), skipped: z.number().int(), "did-not-come-up": z.number().int() }),
  sessions: z.array(
    z.object({
      date: z.string(),
      state: LineState,
      /** The one command or written line that proves the state. Never a prompt or a reply. */
      proof: z.string().optional(),
      turn: z.number().int().optional(),
      file: z.string().optional(),
    }),
  ),
});
export type ObservedLine = z.infer<typeof ObservedLine>;

/** What Claude did with a skill in the person's own sessions (4.7 Real use, 5.3 one line). Counts, never a score. */
export const ObservedUse = z.object({
  skillId: z.string(),
  /** not-allowed: the person has not let Rerunix read session logs. never-loaded: read, and the skill was not loaded. */
  state: z.enum(["not-allowed", "never-loaded", "seen"]),
  sessionsRead: z.number().int(),
  /** Sessions where Claude was offered the skill. */
  listedIn: z.number().int(),
  loadedIn: z.number().int(),
  /** The sample size of every count below. */
  judged: z.number().int(),
  notJudged: z.array(z.object({ reason: z.enum(["skill changed since", "loaded after a compaction"]), sessions: z.number().int() })),
  instructionLines: z.number().int(),
  lines: z.array(ObservedLine),
  onlySaysIt: z.array(z.object({ lineId: z.string(), n: z.number().int(), text: z.string() })),
  /** Where the skill itself promises more than it holds. */
  skillSide: z.array(z.object({ where: z.string(), kind: z.string(), text: z.string() })),
  /** What happened around the load: who, when, read in full, files opened, step order, tools, edits, failed commands, the output, claims. */
  afterLoad: z.custom<AfterLoad>((v) => typeof v === "object" && v !== null && "loads" in v && "notChecked" in v).optional(),
});
export type ObservedUse = z.infer<typeof ObservedUse>;

export const TestRunSummary = z.object({
  skillId: z.string(),
  benefit: z.object({ withSkill: z.number(), noSkill: z.number() }),
  clearUse: z.object({ loaded: z.number().int(), of: z.number().int() }),
  consistency: z.object({ agree: z.number().int(), of: z.number().int() }),
  cleanOutput: z.object({ invented: z.number().int() }),
  coverage: z.object({ checked: z.number().int(), of: z.number().int() }),
  lastRun: z.string().nullable(),
  state: z.enum(["done", "running", "not-run"]),
  progress: z.string().optional(),
  tasks: z.array(
    z.object({
      id: z.string(),
      jobId: z.string(),
      input: z.string(),
      withSkill: z.array(z.boolean()),
      noSkill: z.array(z.boolean()),
      triggered: z.object({ yes: z.number().int(), of: z.number().int(), nearMissLoaded: z.number().int() }),
      invented: z.array(z.object({ text: z.string(), why: z.string() })),
    }),
  ),
});
export type TestRunSummary = z.infer<typeof TestRunSummary>;

/* ---------- Impact ---------- */

export const ImpactRow = z.object({
  skillId: z.string(),
  grade: z.enum(["high", "medium", "low", "not-enough-data"]),
  prs: z.number().int(),
  blocks: z.number().int(),
  merged: z.number().int(),
  reverted: z.number().int(),
  weekly: z.array(z.number().int()),
  sources: z.object({ prs: z.string(), blocks: z.string(), merged: z.string(), reverted: z.string() }),
});
export type ImpactRow = z.infer<typeof ImpactRow>;

export const Impact = z.object({
  window: z.string(),
  rule: z.string(),
  minPrs: z.number().int(),
  rows: z.array(ImpactRow),
});
export type Impact = z.infer<typeof Impact>;

/* ---------- Skill anatomy (5.x) ---------- */

export const HeldBy = z.enum(["script", "tool", "template", "words"]);
export type HeldBy = z.infer<typeof HeldBy>;

export const AnatomyLine = z.object({
  /** One instruction. A SKILL.md line with two instructions gives two ids on the same n. */
  id: z.string(),
  n: z.number().int().positive(),
  section: z.string(),
  text: z.string(),
  kind: z.enum(["when", "input", "step", "rule", "output", "promise", "unsorted"]),
  heldBy: HeldBy,
  asks: z.string().optional(),
  holdsToday: z.string().optional(),
  canCheck: z.string().optional(),
});
export type AnatomyLine = z.infer<typeof AnatomyLine>;

export const LineCheck = z.object({
  lineId: z.string(),
  n: z.number().int(),
  text: z.string(),
  withSkill: z.string(),
  noSkill: z.string(),
  meaning: z.enum(["makes-difference", "kept-anyway", "does-not-apply", "no-script"]),
});
export type LineCheck = z.infer<typeof LineCheck>;

export const Anatomy = z.object({
  skillId: z.string(),
  totalLines: z.number().int(),
  instructionLines: z.number().int(),
  headline: z.string(),
  summary: z.string(),
  ladder: z.record(HeldBy, z.number().int()),
  /** Example lines written among the instructions, kept out of every count: they show, they do not instruct. */
  examples: z.array(z.object({ n: z.number().int(), section: z.string(), kind: z.enum(["example", "good", "bad"]), text: z.string() })).optional(),
  parts: z.array(
    z.object({ part: z.string(), lines: z.number().int(), tells: z.string(), heldBy: z.string() }),
  ),
  notInstructions: z.string(),
  comparison: z.string(),
  lines: z.array(AnatomyLine),
  focusLine: z.string(),
  /** The two fields below need judged runs with and without the skill. Missing until there are some. */
  runs: z.object({
    job: z.string(),
    withSkill: z.array(z.object({ run: z.number().int(), kept: z.boolean(), note: z.string() })),
    noSkill: z.array(z.object({ run: z.number().int(), kept: z.boolean(), note: z.string() })),
    sampleWith: z.array(z.array(z.string())),
    sampleWithout: z.array(z.array(z.string())),
  }).optional(),
  lineChecks: z.array(LineCheck),
  heldByScript: z.object({
    file: z.string(),
    before: z.string(),
    after: z.string(),
    versionFrom: z.string(),
    versionTo: z.string(),
  }).optional(),

});
export type Anatomy = z.infer<typeof Anatomy>;

/* ---------- Create ---------- */

export const Draft = z.object({
  id: z.string(),
  name: z.string(),
  scheme: z.string(),
  questions: z.array(
    z.object({
      id: z.string(),
      group: z.enum(["reasons", "scopes"]),
      text: z.string(),
      options: z.array(z.object({ id: z.string(), label: z.string(), creates: z.string() })),
      answer: z.string().nullable(),
      why: z.string(),
      preloaded: z.boolean(),
      check: z.object({ ok: z.boolean(), says: z.string() }).nullable(),
    }),
  ),
  trace: z.array(z.object({ field: z.string(), value: z.string(), from: z.array(z.string()) })),
  duplicates: z.array(z.object({ skill: z.string(), maker: z.string(), overlap: z.string(), shared: z.array(z.string()) })),
  board: z.array(
    z.object({
      row: z.string(),
      kind: z.enum(["gate", "script", "oracle", "human"]),
      strength: z.enum(["strong", "advisory", "n/a"]),
      state: z.enum(["green", "red", "running", "waiting"]),
      note: z.string(),
    }),
  ),
});
export type Draft = z.infer<typeof Draft>;

/* ---------- Shell ---------- */

export const Overview = z.object({
  mode: DataMode,
  repo: z.string(),
  lastScan: z.string().nullable(),
  counts: z.object({ jobs: z.number().int(), skills: z.number().int(), shared: z.number().int(), proven: z.number().int() }),
  tokens: z.number().int(),
  sources: z.array(z.object({ label: z.string(), count: z.number().int() })),
});
export type Overview = z.infer<typeof Overview>;

export const NotYet = z.object({ error: z.literal("not-yet"), message: z.string() });
