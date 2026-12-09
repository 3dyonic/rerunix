/**
 * Evidence store (RER-112): Rerunix's own copy of the proving lines, in .rerunix/evidence/.
 * Claude Code deletes session logs after about 30 days. A finding must still open its proof after that.
 *
 * It keeps the proving line only: the command, or the one line of written text, plus where it came
 * from (session date, turn, file). No prompts, no replies, no whole files.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ensureRerunixDir, repoRoot, rerunixDir } from "./paths";

/** The longest proving line kept. Longer ones are cut, and marked as cut. */
export const PROOF_MAX = 400;

export const EvidenceItem = z.object({
  /** Made from the fields below: the same proof saved twice is one item. */
  id: z.string().regex(/^[0-9a-f]{16}$/),
  skillId: z.string().min(1),
  /** The anatomy line this proves something about, and the hash of its words when it was checked. */
  lineId: z.string().min(1),
  lineHash: z.string(),
  /** What the proof is: a command that was run, or one line of text that was written. */
  kind: z.enum(["command", "written-line"]),
  proof: z.string().max(PROOF_MAX + 1),
  cut: z.boolean(),
  /** For a written line: the file, as a path from the repo. */
  file: z.string().optional(),
  session: z.object({
    id: z.string(),
    date: z.string(),
    turn: z.number().int().positive(),
    /** Line number in the session log, while the log still exists. */
    logLine: z.number().int().positive(),
    agent: z.string().optional(),
  }),
});
export type EvidenceItem = z.infer<typeof EvidenceItem>;
export type NewEvidence = Omit<EvidenceItem, "id" | "cut">;

export function evidenceDir(root = repoRoot()): string {
  return path.join(rerunixDir(root), "evidence");
}

const fileFor = (skillId: string, root: string) => path.join(evidenceDir(root), `${skillId.replace(/[^\w.-]+/g, "_")}.jsonl`);

/** One line, no line breaks, at most PROOF_MAX characters. */
export function proofLine(text: string): { proof: string; cut: boolean } {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const one = first.trim();
  const cut = one.length > PROOF_MAX || text.trim() !== one;
  return { proof: one.length > PROOF_MAX ? one.slice(0, PROOF_MAX) + "…" : one, cut };
}

export function makeEvidence(input: NewEvidence): EvidenceItem {
  const { proof, cut } = proofLine(input.proof);
  const key = [input.skillId, input.lineId, input.kind, proof, input.file ?? "", input.session.id, input.session.logLine, input.session.agent ?? ""].join("\n");
  const id = crypto.createHash("sha256").update(key).digest("hex").slice(0, 16);
  return EvidenceItem.parse({ ...input, id, proof, cut });
}

export interface EvidenceRead {
  items: EvidenceItem[];
  /** Stored lines that no longer have the fixed shape. Skipped, never repaired. */
  broken: number;
}

export function readEvidence(skillId: string, root = repoRoot()): EvidenceRead {
  let raw: string;
  try {
    raw = fs.readFileSync(fileFor(skillId, root), "utf8");
  } catch {
    return { items: [], broken: 0 };
  }
  const items: EvidenceItem[] = [];
  let broken = 0;
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      items.push(EvidenceItem.parse(JSON.parse(line)));
    } catch {
      broken += 1;
    }
  }
  return { items, broken };
}

/** Adds items to the store. The same proof is kept once. Returns the stored items for these skills. */
export function saveEvidence(inputs: NewEvidence[], root = repoRoot()): EvidenceItem[] {
  if (!inputs.length) return [];
  ensureRerunixDir(root);
  fs.mkdirSync(evidenceDir(root), { recursive: true });
  const bySkill = new Map<string, EvidenceItem[]>();
  for (const input of inputs) {
    const item = makeEvidence(input);
    bySkill.set(item.skillId, [...(bySkill.get(item.skillId) ?? []), item]);
  }
  const out: EvidenceItem[] = [];
  for (const [skillId, fresh] of [...bySkill].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const all = new Map(readEvidence(skillId, root).items.map((i) => [i.id, i]));
    for (const item of fresh) all.set(item.id, item);
    const sorted = [...all.values()].sort((a, b) => (a.session.date < b.session.date ? -1 : a.session.date > b.session.date ? 1 : a.id < b.id ? -1 : 1));
    fs.writeFileSync(fileFor(skillId, root), sorted.map((i) => JSON.stringify(i)).join("\n") + "\n");
    out.push(...fresh);
  }
  return out;
}

export function findEvidence(skillId: string, id: string, root = repoRoot()): EvidenceItem | null {
  return readEvidence(skillId, root).items.find((i) => i.id === id) ?? null;
}

/** Deletes the whole store. Returns how many files went. */
export function forgetEvidence(root = repoRoot()): number {
  let n = 0;
  try {
    n = fs.readdirSync(evidenceDir(root)).length;
  } catch {
    return 0;
  }
  fs.rmSync(evidenceDir(root), { recursive: true, force: true });
  return n;
}
