/**
 * Tests written from a skill's description, the only text Claude Code reads before it picks a skill.
 * Each trigger phrase the description quotes, and each job it names, becomes one test: when a person
 * sends those words, does Claude load this skill? The prompt is the description's own words, so no
 * model writes it, and the same fixed rules make the tests of every skill.
 *
 * A test is kept only after its reader is proven on made-up sessions: it passes one where Claude loaded
 * the skill, fails one where Claude loaded another skill or none, and is not fooled by a near miss.
 * Words that can't make a fair test (one keyword, a slash command, the skill's own name) are dropped
 * with the reason. Running the tests is a separate step that the person starts.
 *
 * Each case the description rules out ("Not for X", "Does not cover X", "For X, use Y") becomes a stay-out
 * test: when a person sends those words, does Claude leave this skill alone?
 */
import { z } from "zod";
import { claimedJobs, triggerPhrases } from "./job-phrases";
import type { SessionEvent } from "./sessions";

/** Goes up when the rules that write or read these tests change. Part of every pack hash. */
export const DESCRIPTION_RULES = 2;

export const DescriptionTest = z.object({
  /** "d1", "d2": in the order the description gives them. */
  id: z.string(),
  /** Where the words come from: a quoted trigger phrase, a job the description names, or both. */
  from: z.array(z.enum(["trigger", "job", "not-for"])).min(1),
  /** What the person sends, exactly as the description words it. */
  prompt: z.string(),
  /** skill-loads: Claude should load the skill. skill-stays-out: the description rules these words out. */
  kind: z.enum(["skill-loads", "skill-stays-out"]),
  /** For a stay-out test: the skill the description sends these words to instead, when it names one. */
  instead: z.string().optional(),
  /** What the test looks at, in plain words. */
  checks: z.string(),
  proof: z.object({ state: z.enum(["proven", "dropped"]), reason: z.string().optional() }),
});
export type DescriptionTest = z.infer<typeof DescriptionTest>;

export interface LoadResult {
  pass: boolean;
  /** The log line that shows Claude loaded the skill. */
  proof?: string;
  /** Why it fails, in plain words. */
  why?: string;
}

/** The skill's name as a load names it: a plugin skill is loaded as "plugin:name". */
const sameSkill = (loaded: string, name: string) => loaded === name || loaded.slice(loaded.lastIndexOf(":") + 1) === name;

/**
 * Reads one run of a test: the session the prompt started. It passes when Claude itself loaded the skill
 * in answer to that first prompt, in the main conversation. A skill the person loaded by name does not
 * count: it shows nothing about whether Claude picks the skill.
 */
export function loadResult(name: string, events: SessionEvent[]): LoadResult {
  const loads = events.filter((e): e is Extract<SessionEvent, { type: "skill-loaded" }> => e.type === "skill-loaded" && e.turn === 1 && !e.agent);
  const mine = loads.find((e) => e.by === "claude" && sameSkill(e.name, name));
  if (mine) return { pass: true, proof: `line ${mine.line}: Claude loaded ${mine.name}` };
  if (loads.some((e) => e.by === "person" && sameSkill(e.name, name))) return { pass: false, why: "The person loaded the skill by name. Claude did not pick it." };
  const others = [...new Set(loads.filter((e) => e.by === "claude").map((e) => e.name))];
  if (others.length) return { pass: false, why: `Claude loaded ${others.join(", ")} instead.` };
  return { pass: false, why: "Claude loaded no skill." };
}

const loaded = (name: string, by: "claude" | "person" = "claude"): SessionEvent => ({ type: "skill-loaded", name, by, line: 3, turn: 1, afterCompaction: false });

/** Runs the reader once on made-up sessions and returns every answer, so two runs can be compared. */
function proofRun(name: string) {
  return {
    loaded: loadResult(name, [loaded(name)]).pass,
    asPlugin: loadResult(name, [loaded(`some-plugin:${name}`)]).pass,
    other: !loadResult(name, [loaded("another-skill")]).pass,
    none: !loadResult(name, []).pass,
    longerName: !loadResult(name, [loaded(`${name}-extra`)]).pass,
    byPerson: !loadResult(name, [loaded(name, "person")]).pass,
    later: !loadResult(name, [{ ...loaded(name), turn: 2 }]).pass,
    helper: !loadResult(name, [{ ...loaded(name), agent: "helper" }]).pass,
  };
}

/** Proven, or dropped with the reason in plain words. */
export function proveLoad(name: string): DescriptionTest["proof"] {
  const first = proofRun(name);
  if (JSON.stringify(first) !== JSON.stringify(proofRun(name))) return { state: "dropped", reason: "Two runs on the same sample disagreed." };
  if (!first.loaded || !first.asPlugin) return { state: "dropped", reason: `A sample where Claude loaded ${name} was not seen as a pass.` };
  if (!first.other || !first.none) return { state: "dropped", reason: `A sample where Claude did not load ${name} was seen as a pass.` };
  if (!first.longerName || !first.byPerson || !first.later || !first.helper) return { state: "dropped", reason: `Something that only looks like Claude picking ${name} was counted as it.` };
  return { state: "proven" };
}

/**
 * Reads one run of a stay-out test. It passes unless Claude itself loaded the skill in answer to the first
 * prompt, in the main conversation: the same load the load test looks for, the other way round.
 */
export function stayOutResult(name: string, events: SessionEvent[]): LoadResult {
  const loads = events.filter((e): e is Extract<SessionEvent, { type: "skill-loaded" }> => e.type === "skill-loaded" && e.turn === 1 && !e.agent && e.by === "claude");
  const mine = loads.find((e) => sameSkill(e.name, name));
  if (mine) return { pass: false, why: `Claude loaded ${mine.name} although the description rules these words out (line ${mine.line}).` };
  const others = [...new Set(loads.map((e) => e.name))];
  return { pass: true, proof: others.length ? `Claude loaded ${others.join(", ")}.` : "Claude loaded no skill." };
}

function stayOutRun(name: string) {
  return {
    none: stayOutResult(name, []).pass,
    other: stayOutResult(name, [loaded("another-skill")]).pass,
    longerName: stayOutResult(name, [loaded(`${name}-extra`)]).pass,
    byPerson: stayOutResult(name, [loaded(name, "person")]).pass,
    later: stayOutResult(name, [{ ...loaded(name), turn: 2 }]).pass,
    helper: stayOutResult(name, [{ ...loaded(name), agent: "helper" }]).pass,
    loaded: !stayOutResult(name, [loaded(name)]).pass,
    asPlugin: !stayOutResult(name, [loaded(`some-plugin:${name}`)]).pass,
  };
}

/** Proven, or dropped with the reason in plain words. */
export function proveStayOut(name: string): DescriptionTest["proof"] {
  const first = stayOutRun(name);
  if (JSON.stringify(first) !== JSON.stringify(stayOutRun(name))) return { state: "dropped", reason: "Two runs on the same sample disagreed." };
  if (!first.loaded || !first.asPlugin) return { state: "dropped", reason: `A sample where Claude loaded ${name} was not caught.` };
  if (!first.none || !first.other) return { state: "dropped", reason: `A sample where Claude left ${name} alone was seen as a load.` };
  if (!first.longerName || !first.byPerson || !first.later || !first.helper) return { state: "dropped", reason: `Something that only looks like Claude loading ${name} was counted as it.` };
  return { state: "proven" };
}

/** A sentence that rules a case out, and the words after its opening. */
const RULED_OUT = /^(?:but\s+)?(?:not\s+for|do\s+not\s+use(?:\s+(?:it|this(?:\s+skill)?))?\s+(?:for|to|when)|don't\s+use(?:\s+(?:it|this(?:\s+skill)?))?\s+(?:for|to|when)|does\s+not\s+cover|doesn't\s+cover)\s*:?\s+(.+)$/i;
/** "For X, use Y" or "For X use the Y skill instead": X goes to another skill. */
const SEND_ON = /^for\s+(.+?),?\s+use\s+(?:the\s+)?`?([\w:-]+)`?(?:\s+skill)?(?:\s+instead)?[.;]?$/i;
/** A skill named as where to go instead: "(use X)", "— use `X`", "(→ X)". */
const USE = /(?:\buse|→)\s+(?:the\s+)?`?([\w:-]+)`?/i;

/** Splits on commas outside brackets, with an "or", "nor" or "and" after them, and on "and not for". */
function splitItems(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && ch === ",") {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out
    .flatMap((x) => x.split(/\s+and\s+not\s+for\s+/i))
    .map((x) => x.replace(/^\s*(?:or|nor|and)\s+/i, "").replace(/^\s*for\s+/i, "").trim())
    // "such as …" is an example of the item before it, and "prefer …" is advice: neither is a case of its own.
    .filter((x) => x && !/^(?:such\s+as|like|e\.g\.|including|for\s+example|prefer|use|see|try)\b/i.test(x));
}

/** The cases a description rules out, each with the skill it sends them to when it names one. Same text, same cases. */
export function ruledOut(description: string): { prompt: string; instead?: string }[] {
  const out: { prompt: string; instead?: string }[] = [];
  for (const raw of description.replace(/\s+/g, " ").split(/(?<=[.;!?])\s+/)) {
    const s = raw.trim();
    // "For X use A, for Y use B": one case per clause.
    if (/^for\s/i.test(s)) {
      const clauses = s.split(/,\s*(?:and\s+)?(?=for\s)/i).map((c) => c.trim().match(SEND_ON));
      if (clauses.every(Boolean)) {
        for (const c of clauses) out.push({ prompt: c![1].replace(/\s*\([^)]*\)/g, "").trim(), instead: c![2] });
        continue;
      }
    }
    const m = s.match(RULED_OUT);
    if (!m) continue;
    // What follows "though", "but" or a dash is about something else, unless the dash names where to go.
    const [body, after] = m[1].split(/\s+[—–]\s+|,\s+(?:though|but)\s+/);
    const sentenceInstead = after?.match(USE)?.[1];
    for (const item of splitItems(body.replace(/[.;!?]+$/, ""))) {
      const instead = item.match(/\(([^)]*)\)/g)?.map((p) => p.match(USE)?.[1]).find(Boolean) ?? sentenceInstead;
      const prompt = item.replace(/\s*\([^)]*\)/g, "").replace(/[.;:,]+$/, "").trim();
      if (prompt) out.push(instead ? { prompt, instead } : { prompt });
    }
  }
  return out;
}

/**
 * A phrase cut short: it ends on a word that never ends a request ("the", "and", "our"), or on "for"
 * outside a question ("write tests for"). "What is this prototype for" is a whole question and stays.
 */
const cutShort = (p: string) => /\s(?:the|a|an|and|or|my|our|your|their)$/i.test(p) || (/\sfor$/i.test(p) && !/^(?:what|what's|why|how|where|which|who|when)\b/i.test(p));

/** Why these words can't make a fair test, or null. */
export function unfit(prompt: string, name: string): string | null {
  const p = prompt.trim();
  if (p.startsWith("/")) return "A slash command: the person loads the skill by name, so it does not test whether Claude picks it.";
  if (p.toLowerCase() === name.toLowerCase()) return "The skill's own name: it does not test whether Claude picks it from a request.";
  // "run copy-audit": a request that names the skill is a person loading it by name.
  if (name.includes("-") && new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, "i").test(p)) return "It names the skill itself, so it does not test whether Claude picks it from a request.";
  if (cutShort(p)) return "An unfinished phrase: it stops on a word that needs more after it.";
  if (p.split(/\s+/).length < 2) return "One word is a keyword, not a request a person would send alone.";
  return null;
}

/** The tests one description gives. Same description, same tests. */
export function descriptionTests(description: string, name: string): DescriptionTest[] {
  const byWords = new Map<string, { prompt: string; from: Set<"trigger" | "job"> }>();
  const add = (prompt: string, from: "trigger" | "job") => {
    const key = prompt.toLowerCase().replace(/[.!?]+$/, "").trim();
    const cur = byWords.get(key) ?? byWords.set(key, { prompt, from: new Set() }).get(key)!;
    cur.from.add(from);
  };
  for (const p of triggerPhrases(description)) add(p, "trigger");
  for (const j of claimedJobs(description, "", name)) add(j.title, "job");
  const proof = proveLoad(name);
  const loads: DescriptionTest[] = [...byWords.values()].map((w, i) => {
    const reason = unfit(w.prompt, name);
    return {
      id: `d${i + 1}`,
      from: (["trigger", "job"] as const).filter((f) => w.from.has(f)),
      prompt: w.prompt,
      kind: "skill-loads" as const,
      checks: `A person sends "${w.prompt}". Claude loads ${name} in answer to it.`,
      proof: reason ? { state: "dropped" as const, reason } : proof,
    };
  });
  const stayProof = proveStayOut(name);
  const seen = new Set(byWords.keys());
  const stays: DescriptionTest[] = [];
  for (const r of ruledOut(description)) {
    const key = r.prompt.toLowerCase().replace(/[.!?]+$/, "").trim();
    if (seen.has(key)) continue;
    seen.add(key);
    const reason = unfit(r.prompt, name);
    stays.push({
      id: `d${loads.length + stays.length + 1}`,
      from: ["not-for"],
      prompt: r.prompt,
      kind: "skill-stays-out",
      ...(r.instead ? { instead: r.instead } : {}),
      checks: `A person sends "${r.prompt}". Claude leaves ${name} alone${r.instead ? `; the description sends it to ${r.instead}` : ""}.`,
      proof: reason ? { state: "dropped", reason } : stayProof,
    });
  }
  return [...loads, ...stays];
}
