/**
 * The front matter of a skill: which fields are set, which Claude Code acts on, which it accepts and
 * ignores, and which it never reads. A fixed list, taken from Claude Code's skill reference. Claude Code
 * skips an unknown field without a word, so a misspelt field silently does nothing.
 */

/** Fields Claude Code acts on in a SKILL.md. */
export const ACTED_ON = [
  "name",
  "description",
  "when_to_use",
  "argument-hint",
  "arguments",
  "disable-model-invocation",
  "user-invocable",
  "allowed-tools",
  "disallowed-tools",
  "model",
  "effort",
  "context",
  "agent",
  "background",
  "hooks",
  "paths",
  "shell",
] as const;

/** Fields of the open skill format that Claude Code accepts and does not act on. */
export const ACCEPTED = ["license", "compatibility", "metadata"] as const;

/** Most of the text Claude sees to decide whether to load the skill: description and when_to_use together. */
export const LISTING_CAP = 1536;
const COMPATIBILITY_CAP = 500;

const BOOLEANS = ["disable-model-invocation", "user-invocable", "background"];
const ENUMS: Record<string, string[]> = {
  effort: ["low", "medium", "high", "xhigh", "max"],
  context: ["fork"],
  shell: ["bash", "powershell"],
};
/** Fields that only work with context: fork. */
const NEEDS_FORK = ["agent", "background"];

export type FieldStatus = "acted-on" | "accepted" | "ignored";

export interface FrontMatterField {
  key: string;
  status: FieldStatus;
  /** For an ignored field: the field Claude Code reads that it is most likely meant to be. */
  meant?: string;
  /** A value Claude Code will not use as written. */
  problem?: string;
}

const canon = (k: string) => k.toLowerCase().replace(/[_\s]+/g, "-");

/** The field Claude Code reads that an ignored key is most likely meant to be, by spelling or known alias. */
function meantFor(key: string): string | undefined {
  const c = canon(key);
  const all = [...ACTED_ON, ...ACCEPTED] as readonly string[];
  const hit = all.find((f) => canon(f) === c && f !== key);
  if (hit) return hit;
  if (c === "tools") return "allowed-tools";
  if (c === "triggers" || c === "trigger" || c === "when") return "when_to_use";
  return undefined;
}

function isBool(v: unknown): boolean {
  if (typeof v === "boolean") return true;
  if (typeof v === "number") return v === 0 || v === 1;
  return typeof v === "string" && /^(?:true|false|yes|no|on|off|1|0)$/i.test(v.trim());
}

/** Each front matter field, in the order written, with what Claude Code does with it. */
export function frontMatterFields(data: Record<string, unknown>): FrontMatterField[] {
  const acted = new Set<string>(ACTED_ON);
  const accepted = new Set<string>(ACCEPTED);
  const fork = String(data.context ?? "").trim().toLowerCase() === "fork";
  const out: FrontMatterField[] = [];
  for (const [key, v] of Object.entries(data)) {
    const f: FrontMatterField = { key, status: acted.has(key) ? "acted-on" : accepted.has(key) ? "accepted" : "ignored" };
    if (f.status === "ignored") {
      const m = meantFor(key);
      if (m) f.meant = m;
    } else if (BOOLEANS.includes(key) && !isBool(v)) {
      f.problem = `is not true or false`;
    } else if (ENUMS[key] && !ENUMS[key].includes(String(v).trim().toLowerCase())) {
      f.problem = `is "${String(v)}"; Claude Code takes ${ENUMS[key].join(", ")}`;
    } else if (NEEDS_FORK.includes(key) && !fork) {
      f.problem = "only works with context: fork, which is not set";
    } else if (key === "metadata" && (v === null || typeof v !== "object" || Array.isArray(v))) {
      f.problem = "is not a map, so Claude Code drops it";
    } else if (key === "compatibility" && typeof v === "string" && v.length > COMPATIBILITY_CAP) {
      f.problem = `has ${v.length} characters; the limit is ${COMPATIBILITY_CAP}`;
    } else if ((key === "description" || key === "when_to_use") && v != null && typeof v !== "string") {
      f.problem = "is not text";
    }
    out.push(f);
  }
  return out;
}

/** Characters of description and when_to_use together, and how many Claude never sees past the cap. */
export function listingLength(data: Record<string, unknown>): { chars: number; cut: number } {
  const text = [data.description, data.when_to_use].filter((v): v is string => typeof v === "string").join("\n");
  return { chars: text.length, cut: Math.max(0, text.length - LISTING_CAP) };
}
