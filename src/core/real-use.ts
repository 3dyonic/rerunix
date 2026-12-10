/**
 * What the Real use screens show: one skill's lines set against the person's own sessions.
 * Reads only when the person has allowed it, and never writes: `rerunix observe` saves the proof lines.
 */
import { afterLoadOfFile } from "./after-load";
import type { ObservedUse } from "../api/schema";
import { sessionLogsAllowed } from "./config";
import type { Snapshot } from "./data";
import { observeSkill } from "./observe";
import { absolute, repoRoot } from "./paths";
import { readSessions, type SessionRead } from "./sessions";
import { skillFindingsOfFile } from "./skill-findings";

const KIND: Record<string, string> = { when: "When", input: "Input", step: "Step", rule: "Rule", output: "Output", promise: "Promise" };

/** Sessions are read once and kept for a short while, so the skill tabs don't each read every log. */
const KEEP_MS = 20_000;
const g = globalThis as unknown as { __rerunixSessions?: { root: string; at: number; sessions: SessionRead[] } };

function sessionsOf(root: string): SessionRead[] {
  const kept = g.__rerunixSessions;
  if (kept && kept.root === root && Date.now() - kept.at < KEEP_MS) return kept.sessions;
  const sessions = readSessions({ root });
  g.__rerunixSessions = { root, at: Date.now(), sessions };
  return sessions;
}

const nothing = (skillId: string, state: ObservedUse["state"]): ObservedUse => ({
  skillId,
  state,
  sessionsRead: 0,
  listedIn: 0,
  loadedIn: 0,
  judged: 0,
  notJudged: [],
  instructionLines: 0,
  lines: [],
  onlySaysIt: [],
  skillSide: [],
});

/** Where the skill promises more than it holds, as rows for the screen. Needs no session. */
export function skillSide(skillId: string, file: string): ObservedUse["skillSide"] {
  let f;
  try {
    f = skillFindingsOfFile(skillId, file);
  } catch {
    return [];
  }
  const rows: ObservedUse["skillSide"] = [];
  for (const l of f.claimsControl) rows.push({ where: `Line ${l.n}`, kind: "Claim", text: `“${l.text}” The line says “${l.word}”, but no script or tool in the skill checks it.` });
  for (const l of f.missingFiles) rows.push({ where: `Line ${l.n}`, kind: "Missing file", text: `“${l.text}” names ${l.files.join(", ")}, which is not in the skill folder.` });
  if (f.pastKeptPart.length)
    rows.push({
      where: `From line ${f.pastKeptPart[0].n}`,
      kind: "Size",
      text: `The body has ${f.bodyChars.toLocaleString("en-US")} characters. After a session is compacted Claude Code keeps only the first ${f.keptChars.toLocaleString("en-US")}, so ${f.pastKeptPart.length === 1 ? "1 instruction line" : `${f.pastKeptPart.length} instruction lines`} can be lost.`,
    });
  return rows;
}

/** One skill against the sessions of this repo. Null when the skill is not in the snapshot. */
export function observedUse(snap: Snapshot, skillId: string, root = repoRoot()): ObservedUse | null {
  const skill = snap.skills.find((s) => s.id === skillId);
  if (!skill) return null;
  if (snap.mode !== "real") return snap.observed.find((o) => o.skillId === skillId) ?? null;
  const file = absolute(skill.path);
  const side = skillSide(skill.id, file);
  if (sessionLogsAllowed(root) !== true) return { ...nothing(skill.id, "not-allowed"), skillSide: side };
  const sessions = sessionsOf(root);
  const copies = snap.skills.filter((s) => s.name === skill.name).map((s) => ({ name: s.name, file: absolute(s.path) }));
  const r = observeSkill({ id: skill.id, name: skill.name, file }, { root, sessions, copies, save: false });
  const why = new Map<ObservedUse["notJudged"][number]["reason"], number>();
  for (const n of r.notJudged) why.set(n.reason, (why.get(n.reason) ?? 0) + 1);
  return {
    skillId: skill.id,
    state: r.loadedIn ? "seen" : "never-loaded",
    sessionsRead: sessions.length,
    listedIn: sessions.filter((s) => s.skillsListed.includes(skill.name)).length,
    loadedIn: r.loadedIn,
    judged: r.judged,
    notJudged: [...why].map(([reason, n]) => ({ reason, sessions: n })),
    instructionLines: r.instructionLines,
    lines: r.lines.map((l) => ({
      lineId: l.lineId,
      n: l.n,
      kind: KIND[l.kind] ?? "Line",
      text: l.text,
      check: l.check,
      conditional: l.conditional,
      counts: l.counts,
      sessions: l.sessions.map((s) => ({ date: s.date, state: s.state, ...(s.proof ? { proof: s.proof } : {}), ...(s.turn !== undefined ? { turn: s.turn } : {}), ...(s.file ? { file: s.file } : {}) })),
    })),
    onlySaysIt: r.onlySaysIt,
    skillSide: side,
    afterLoad: afterLoadOfFile({ id: skill.id, name: skill.name, file }, sessions, copies, root),
  };
}
