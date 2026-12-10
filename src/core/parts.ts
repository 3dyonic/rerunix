/**
 * The parts of a skill, each found and named, with the lines it spans: front matter, description, why,
 * when, inputs, steps, rules, output, examples and done check. A part is found by the same fixed heading
 * rules the anatomy uses, with a stricter "when": a part is the skill's own, not a topic it teaches.
 * A part not found says so.
 */
import { frontMatterBlock, kindOfHeading } from "./anatomy";

export const PART_NAMES = ["front matter", "description", "why", "when", "inputs", "steps", "rules", "output", "examples", "done check"] as const;
export type PartName = (typeof PART_NAMES)[number];

export interface PartSpan {
  /** The heading that opens it, or "front matter" / "description". */
  heading: string;
  start: number;
  end: number;
  /** For output: the section holds a fixed shape to fill (a fenced block or a table). */
  template?: boolean;
}

export interface Part {
  name: PartName;
  found: boolean;
  spans: PartSpan[];
}

/** Headings that say why the skill exists. A topic heading ("Why forms fail") is about the subject. */
const WHY = /^(?:why|purpose|why (?:this|the|use this) skill(?: exists)?|why (?:this|it) exists|why use (?:this|it)|the problem|problem)$/;
const EXAMPLES = /\bexamples?\b|\bworked example\b|\bsample (?:output|run)s?\b/;
/**
 * When the skill itself applies. A heading about the subject ("When to recommend skills", "When to build a
 * design system") is not the skill's own when.
 */
const WHEN = /^(?:when|use when|use it when|triggers?|trigger (?:terms|phrases)|when (?:not )?to (?:use|apply|activate|invoke|run|call|load|trigger)(?: (?:it|this|this skill|the skill|me))?|when this skill (?:applies|triggers|fires|is used|runs)|when not to|when (?:to|not to) use)$/;
const HEAD_STEP = /^(?:the )?(?:[\w'-]+:? ){0,3}(?:workflow|process|procedure|steps|instructions|run)(?: \d+)?(?:$|\s*:)|^(?:workflow|process|procedure|steps)(?: \d+)?(?:$|\s*:)/;
const HEAD_DONE = /\b(?:checklist|criteria|quality (?:bar|standards?|checks?|gate)|done|definition of done|success|acceptance|verification)\b/;
const HOW_TO_USE = /^how to (?:use|run|request|invoke)(?: (?:it|this|this skill|the skill))?$/;
const DONE = /\bwhat done looks like\b|\bdone (?:when|criteria|check)\b|^done$/;

const KIND_PART: Record<string, PartName | undefined> = {
  when: "when",
  input: "inputs",
  step: "steps",
  rule: "rules",
  output: "output",
  promise: "done check",
};

const key = (t: string) => t.toLowerCase().replace(/[*_`]/g, "").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/** Which part a heading opens, if any. */
export function partOfHeading(title: string): PartName | undefined {
  const k = key(title);
  if (WHY.test(k)) return "why";
  if (EXAMPLES.test(k)) return "examples";
  if (HOW_TO_USE.test(k)) return "steps";
  if (DONE.test(k)) return "done check";
  const kind = kindOfHeading(title);
  if (kind === "when") return WHEN.test(k) ? "when" : undefined;
  // A step or done-check word has to head the title, not pass through it: "Audit Process" and "Quality Bar"
  // are parts; "Process Metrics" and "KB retrieval quality is poor" are topics.
  if (kind === "step" && !/^(?:(?:step|phase|stage|part)\s+\d|\d)/.test(k) && !HEAD_STEP.test(title.toLowerCase().replace(/[*_`]/g, "").replace(/\s+/g, " ").trim())) return undefined;
  if (kind === "promise" && !HEAD_DONE.test(k)) return undefined;
  return KIND_PART[kind];
}

/** The parts map of a SKILL.md. Line numbers are those of the file. */
export function partsOf(markdown: string): Part[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  const fm = frontMatterBlock(lines);
  const spans = new Map<PartName, PartSpan[]>(PART_NAMES.map((p) => [p, []]));

  if (fm.end) spans.get("front matter")!.push({ heading: "front matter", start: 1, end: fm.end });
  if (fm.descLine && typeof fm.data.description === "string" && fm.data.description.trim()) {
    // The description runs from its key to the next key of the front matter.
    let end = fm.descLine;
    while (end + 1 < fm.end && !/^[\w-]+\s*:/.test(lines[end]) && lines[end].trim() !== "---") end++;
    spans.get("description")!.push({ heading: "description", start: fm.descLine, end });
  }

  // Headings outside code fences, with their level.
  const heads: { n: number; level: number; title: string }[] = [];
  let fence = false;
  for (let i = fm.end; i < lines.length; i++) {
    if (/^\s*(?:```|~~~)/.test(lines[i])) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const m = lines[i].match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) heads.push({ n: i + 1, level: m[1].length, title: m[2] });
  }

  // A section runs to the line before the next heading of its level or higher. A heading inside a section
  // of the same part adds nothing: the outer span already holds it.
  const open: { level: number; part: PartName | undefined; end: number }[] = [];
  heads.forEach((h, idx) => {
    let end = lines.length;
    for (let j = idx + 1; j < heads.length; j++) {
      if (heads[j].level <= h.level) {
        end = heads[j].n - 1;
        break;
      }
    }
    while (end > h.n && !lines[end - 1].trim()) end--;
    while (open.length && open[open.length - 1].level >= h.level) open.pop();
    const part = partOfHeading(h.title);
    const inSame = part && open.some((o) => o.part === part && o.end >= h.n);
    open.push({ level: h.level, part, end });
    if (!part || inSame) return;
    const span: PartSpan = { heading: h.title.replace(/[*_`]/g, "").trim(), start: h.n, end };
    if (part === "output") {
      const body = lines.slice(h.n, end);
      span.template = body.some((l) => /^\s*(?:```|~~~)/.test(l)) || body.filter((l) => /^\s*\|.*\|\s*$/.test(l)).length >= 2;
    }
    spans.get(part)!.push(span);
  });

  return PART_NAMES.map((name) => ({ name, found: spans.get(name)!.length > 0, spans: spans.get(name)! }));
}
