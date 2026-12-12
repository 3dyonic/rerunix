/**
 * Skill anatomy: takes a SKILL.md apart, line by line. Every instruction line gets two tags:
 * what kind of line it is, and what makes Claude follow it. A script does the reading. No model, no runs.
 *
 * The rules are fixed and written here once:
 * - The file is read by source line, not as rendered Markdown.
 * - Headings map to kinds from one fixed list, then from a fixed list of words a heading may hold.
 *   Under any other heading a list item is read as a rule, and a plain paragraph is "unsorted".
 * - Inside a numbered item, the text up to the first full stop or colon is the Step; each sentence or
 *   semicolon part after it is a Rule.
 * - Every line keeps its line number, its exact text and a hash of that text.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { doingVerb } from "./job-phrases";
import { ensureRerunixDir, repoRoot, rerunixDir } from "./paths";

export const LineKind = z.enum(["when", "input", "step", "rule", "output", "promise", "unsorted"]);
export type LineKind = z.infer<typeof LineKind>;

export const Hold = z.enum(["script", "tool", "template", "words"]);
export type Hold = z.infer<typeof Hold>;

export const AnatomyEntry = z.object({
  /** "l56-1": source line 56, first instruction on it. */
  id: z.string(),
  /** Line number in SKILL.md, from 1. */
  n: z.number().int().positive(),
  /** The heading the line sits under, as written. */
  section: z.string(),
  kind: LineKind,
  heldBy: Hold,
  /** The exact words of this instruction. */
  text: z.string(),
  /** First 12 hex characters of the SHA-256 of the text. */
  hash: z.string(),
  /** Script files in the skill folder that the line names. */
  scripts: z.array(z.string()),
  /** Commands the line names, from inline code or a shell block. */
  commands: z.array(z.string()),
  /** Tools from the skill's front matter that the line names. */
  tools: z.array(z.string()),
  /** Files the line names that are not in the skill folder. */
  missingFiles: z.array(z.string()),
});
export type AnatomyEntry = z.infer<typeof AnatomyEntry>;

export const AnatomyRecord = z.object({
  format: z.literal(1),
  skillId: z.string(),
  /** First 12 hex characters of the SHA-256 of the SKILL.md. */
  skillHash: z.string(),
  totalLines: z.number().int(),
  instructionLines: z.number().int(),
  kinds: z.record(LineKind, z.number().int()),
  heldBy: z.record(Hold, z.number().int()),
  /** Headings whose lines tell Claude nothing to do, such as cited sources. Left out of every count. */
  notJudged: z.array(z.object({ section: z.string(), n: z.number().int(), lines: z.number().int() })),
  /**
   * Examples kept apart from the instructions: lines labelled "Example:", "e.g.", "Good:", "Bad:", "Before:",
   * "After:", and the lines a bare "Example:" introduces. "bad" is a counter-example: what not to produce.
   */
  examples: z.array(z.object({ n: z.number().int(), section: z.string(), kind: z.enum(["example", "good", "bad"]), text: z.string() })).default([]),
  lines: z.array(AnatomyEntry),
});
export type AnatomyRecord = z.infer<typeof AnatomyRecord>;

type SectionKind = LineKind | "not-judged";

/** The one fixed list of headings. Matched on the whole heading, lower case, without punctuation. */
const HEADINGS: Record<string, SectionKind> = {
  "when to use": "when",
  "when not to use": "when",
  "when to use this skill": "when",
  "when not to use this skill": "when",
  when: "when",
  "use when": "when",
  triggers: "when",
  inputs: "input",
  input: "input",
  "what you need": "input",
  prerequisites: "input",
  "before you start": "input",
  "before starting": "input",
  "what i need from you": "input",
  "what i need": "input",
  "what to provide": "input",
  "required inputs": "input",
  workflow: "step",
  steps: "step",
  process: "step",
  procedure: "step",
  run: "step",
  instructions: "step",
  "how to use": "step",
  rules: "rule",
  "critical rules": "rule",
  guidelines: "rule",
  principles: "rule",
  constraints: "rule",
  "output format": "output",
  output: "output",
  "done when": "promise",
  done: "promise",
  "quality bar": "promise",
  "definition of done": "promise",
  "success criteria": "promise",
  "acceptance criteria": "promise",
  checklist: "promise",
  approach: "not-judged",
  why: "not-judged",
  next: "not-judged",
  "about the makers": "not-judged",
  about: "not-judged",
  references: "not-judged",
  sources: "not-judged",
  credits: "not-judged",
  license: "not-judged",
  changelog: "not-judged",
};

/**
 * For a heading that is not on the list: the first of these words it holds gives its kind.
 * Fixed order, whole words. "Form layout rules" is a Rule heading, "Worked examples" is not judged,
 * "Step 4: Score severity" is a Step heading, "Common mistakes" is a Rule heading.
 */
const HEADING_WORDS: [RegExp, SectionKind][] = [
  [/\b(?:examples?|overview|introduction|background|resources|references?|see also|related|troubleshooting|faq|installation|setup)\b/, "not-judged"],
  // A numbered heading ("4. The run", "Step 0 — Route", "Phase 2: Build") is a step of the skill's process.
  [/^(?:(?:step|phase|stage|part)\s+\d+[a-z]?\b|\d+[a-z]?[.)]?\s)/, "step"],
  [/\bwhen (?:not )?to\b|\btriggers?\b/, "when"],
  [/\b(?:checklist|criteria|quality)\b/, "promise"],
  [/\b(?:outputs?|deliverables?|templates?|formats?|reports?|responses?|what (?:to|you) return|returns?)\b/, "output"],
  // A warning heading is rules even when it names the process ("Red Flags - STOP and Follow Process").
  [/\b(?:never|mistakes|pitfalls|anti-patterns?|gotchas|red flags|guardrails?|boundaries|warnings)\b/, "rule"],
  [/\b(?:workflows?|steps|process(?:es)?|procedures?|start here)\b/, "step"],
  [/\b(?:rules?|guidelines?|principles?|constraints?|requirements?|best practices|dos and don'ts|do's and don'ts|never|mistakes|pitfalls|anti-patterns?|gotchas|red flags|guardrails?|edge cases|failure modes)\b/, "rule"],
];

export function kindOfHeading(title: string): SectionKind {
  const key = headingKey(title);
  return HEADINGS[key] ?? HEADING_WORDS.find(([words]) => words.test(key))?.[1] ?? "unsorted";
}

const SCRIPT_EXT = /\.(?:py|sh|bash|zsh|mjs|cjs|js|ts|rb|pl|php)$/;
/** Folders a skill keeps its own files in. A named path under one of these must exist in the skill folder. */
const OWN_FOLDERS = /^(?:\.\/)?(?:scripts|references|assets|templates|examples|bin|tools|resources)\//;
const RUNNERS = new Set([
  "npx", "npm", "pnpm", "yarn", "bun", "bunx", "deno", "node", "python", "python3", "uv", "uvx", "pip", "pipx",
  "bash", "sh", "zsh", "git", "gh", "make", "cargo", "go", "docker", "curl", "ruby", "php", "claude",
]);
const SHELL_LANGS = new Set(["", "bash", "sh", "shell", "zsh", "console", "terminal"]);
/** Claude Code's own tools. Named in code (`AskUserQuestion`), one holds the line even when the skill lists no tools. */
const CLAUDE_TOOLS = new Set([
  "Bash", "Read", "Write", "Edit", "MultiEdit", "Glob", "Grep", "WebFetch", "WebSearch", "Task", "Agent",
  "AskUserQuestion", "TodoWrite", "Skill", "NotebookEdit", "ExitPlanMode", "EnterPlanMode",
]);
const FILE_TOKEN = /(?:\.\/)?[\w@-]+(?:\/[\w@.-]+)+\.\w{1,5}|(?:\.\/)?[\w@-]+\.(?:py|sh|bash|zsh|mjs|cjs|js|ts|rb|pl|php)\b/g;

const sha12 = (s: string) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 12);

function headingKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[*_`]/g, "")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sentences and semicolon parts, in order. A full stop only ends a sentence when a space follows it. */
export function splitParts(text: string): string[] {
  return text
    .split(/(?<=[.!?])["')\]]?\s+(?=[A-Z"“(\[`])|;\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The Step is the text up to the first full stop or colon that a space follows. The rest holds the Rules. */
export function splitStep(text: string): { step: string; rest: string } {
  const m = text.match(/^(.*?)(?:[.:])(?:\s+|$)(.*)$/s);
  if (!m) return { step: text.trim(), rest: "" };
  return { step: m[1].trim(), rest: m[2].trim() };
}

export interface AnatomyInput {
  skillId: string;
  /** The whole SKILL.md, as on disk. */
  markdown: string;
  /** Files in the skill folder, as paths from that folder with forward slashes. */
  files?: string[];
}

interface Names {
  scripts: string[];
  commands: string[];
  tools: string[];
  missingFiles: string[];
}

export function frontMatterBlock(lines: string[]): { end: number; data: Record<string, unknown>; descLine: number } {
  if (lines[0]?.trim() !== "---") return { end: 0, data: {}, descLine: 0 };
  const close = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (close === -1) return { end: 0, data: {}, descLine: 0 };
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = parseYaml(lines.slice(1, close).join("\n"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch {
    /* Unreadable front matter: the body is still read. */
  }
  const descLine = lines.findIndex((l, i) => i > 0 && i < close && /^description\s*:/.test(l));
  return { end: close + 1, data, descLine: descLine === -1 ? 0 : descLine + 1 };
}

function toolList(data: Record<string, unknown>): string[] {
  const raw = data.tools ?? data["allowed-tools"] ?? data.allowed_tools;
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,\s]+/) : [];
  return list
    .map((t) => String(t).replace(/\(.*$/, "").trim())
    .filter((t) => t.length > 1)
    .sort();
}

/** Verbs that open an instruction, beyond the verbs of doing a job: "Use", "Keep", "Avoid", "Ask". */
const INSTRUCT = new Set(
  `use keep avoid prefer consider maintain ensure include exclude ask start stop put give show tell say follow load call pass return flag mark
  note list state match link label limit place pick lead open close save send stay wait skip drop remove delete hold leave let try treat
  name cite quote count compare confirm record log reply respond answer offer suggest warn end begin group sort align`.split(/\s+/),
);
/** Words that make a line an instruction wherever they sit. */
const MODAL = /\b(?:must|never|always|should|shall|do not|don't|avoid|only|required?)\b/i;

/** Whether a list item reads as an instruction: it opens with a verb, or holds a word like "must" or "never". */
export function isInstruction(text: string): boolean {
  const first = text.replace(/^[^A-Za-z]+/, "").split(/[\s:,]/)[0] ?? "";
  // "Skills: Scans …" and "Column drop: reduce …" describe a thing: a label and a colon open them.
  if (/^[^:]{1,40}:\s/.test(text) && !doingVerb(first) && !INSTRUCT.has(first.toLowerCase())) return MODAL.test(text);
  return Boolean(doingVerb(first)) || INSTRUCT.has(first.toLowerCase()) || MODAL.test(text);
}

/** A line that carries on the one before it: text that starts no new block. */
/** A label that opens an example. Marks such as ✅ and ❌ in front of the label are read past. */
const EXAMPLE_LABEL: [RegExp, "example" | "good" | "bad"][] = [
  [/^(?:for )?examples?(?:\s+\d+)?\s*[:.)—–]|^e\.g\.|^for instance\b|^sample (?:output|input|reply|request)\s*:/i, "example"],
  [/^(?:good|right|correct|better|after)(?: (?:example|version|output|copy))?\s*[:—–]/i, "good"],
  [/^(?:bad|wrong|incorrect|worse|before)(?: (?:example|version|output|copy))?\s*[:—–]/i, "bad"],
];
const MARKS = /^(?:✅|❌|✓|✗|✔|✘|👍|👎|🚫|⛔)\s*/u;

/** Whether a line is an example, and which: an example, a good one, or a bad one. */
export function exampleKind(text: string): "example" | "good" | "bad" | undefined {
  const t = text.replace(MARKS, "").trim();
  return EXAMPLE_LABEL.find(([re]) => re.test(t))?.[1];
}

function isWrapped(line: string | undefined): boolean {
  if (line === undefined || !line.trim()) return false;
  const s = line.trim();
  return !/^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\||```|~~~|<!--|>|[-*_]{3,}$)/.test(s);
}

export function readAnatomy(input: AnatomyInput): AnatomyRecord {
  const src = input.markdown.replace(/\r\n?/g, "\n").split("\n");
  if (src[src.length - 1] === "") src.pop();
  const files = new Set((input.files ?? []).map((f) => f.replace(/^\.\//, "")));
  // A bare file name points at a file of the skill only when exactly one file has that name.
  const byName = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const f of files) seen.set(path.basename(f), (seen.get(path.basename(f)) ?? 0) + 1);
  for (const f of files) if (seen.get(path.basename(f)) === 1) byName.set(path.basename(f), f);
  const fm = frontMatterBlock(src);
  const tools = toolList(fm.data);
  const out: AnatomyEntry[] = [];
  const notJudged: AnatomyRecord["notJudged"] = [];
  const examples: AnatomyRecord["examples"] = [];
  // After a bare "Example:" line, the lines up to the next blank line or heading show; they do not instruct.
  let exampleBlock: "example" | "good" | "bad" | null = null;
  // For a label that is a list item ("- Examples:"), the block holds only the lines indented under it.
  let exampleIndent = -1;
  const perLine = new Map<number, number>();

  const names = (text: string): Names => {
    const found: Names = { scripts: [], commands: [], tools: [], missingFiles: [] };
    for (const m of text.matchAll(FILE_TOKEN)) {
      const f = m[0].replace(/^\.\//, "");
      if (/^https?:|^www\./.test(f) || text.slice(Math.max(0, (m.index ?? 0) - 3), m.index).includes("//")) continue;
      if (files.has(f)) {
        if (SCRIPT_EXT.test(f)) found.scripts.push(f);
      } else if (OWN_FOLDERS.test(f)) found.missingFiles.push(f);
    }
    for (const m of text.matchAll(/`([^`]+)`/g)) {
      // A file of the skill named in code: by its path after a folder variable ("$SKILL_DIR/scripts/parse.py"),
      // by its path with no extension ("scripts/task-start"), or by its bare name when one file has that name.
      for (const word of m[1].trim().split(/\s+/)) {
        const f = word.replace(/^(?:\$\{?\w+\}?\/)+/, "").replace(/^\.\//, "");
        const own = files.has(f) ? f : f.includes("/") ? "" : (byName.get(f) ?? "");
        if (own && (SCRIPT_EXT.test(own) || /^scripts\//.test(own))) found.scripts.push(own);
      }
      const first = m[1].trim().replace(/^\$\s+/, "").split(/\s+/)[0];
      if (RUNNERS.has(first) && m[1].trim().includes(" ")) found.commands.push(m[1].trim().replace(/^\$\s+/, ""));
      else if (/^mcp__\w+$/.test(m[1].trim()) || CLAUDE_TOOLS.has(m[1].trim())) found.tools.push(m[1].trim());
    }
    for (const t of tools) {
      if (new RegExp(`(?<![\\w-])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(text)) found.tools.push(t);
    }
    const uniq = (a: string[]) => [...new Set(a)].sort();
    return { scripts: uniq(found.scripts), commands: uniq(found.commands), tools: uniq(found.tools), missingFiles: uniq(found.missingFiles) };
  };

  const push = (n: number, section: string, kind: LineKind, raw: string, hold?: Hold, extra?: Partial<Names>) => {
    const text = raw.trim();
    if (!text) return;
    const found = { ...names(text), ...extra };
    const heldBy: Hold = hold ?? (found.scripts.length ? "script" : found.commands.length || found.tools.length ? "tool" : "words");
    const i = (perLine.get(n) ?? 0) + 1;
    perLine.set(n, i);
    out.push({ id: `l${n}-${i}`, n, section, kind, heldBy, text, hash: sha12(text), ...found });
  };

  if (fm.descLine && typeof fm.data.description === "string" && fm.data.description.trim()) {
    push(fm.descLine, "description", "when", fm.data.description.replace(/\s+/g, " "));
  }

  let section = "";
  let kind: SectionKind = "unsorted";
  let skipped: AnatomyRecord["notJudged"][number] | null = null;
  let inItem = false;

  for (let i = fm.end; i < src.length; i++) {
    const raw = src[i];
    const n = i + 1;

    const fence = raw.match(/^\s*(```+|~~~+)\s*([\w-]*)/);
    if (fence) {
      let j = i + 1;
      while (j < src.length && !src[j].trim().startsWith(fence[1])) j++;
      const body = src.slice(i + 1, j);
      const lang = fence[2].toLowerCase();
      if (kind === "not-judged") {
        if (skipped) skipped.lines += 1;
      } else if (kind === "output") {
        push(n, section, "output", src.slice(i, j + 1).join("\n"), "template");
      } else if (SHELL_LANGS.has(lang)) {
        const cmds = body
          .map((l) => l.trim().replace(/^\$\s+/, ""))
          .filter((l) => l && !l.startsWith("#") && RUNNERS.has(l.split(/\s+/)[0]));
        if (cmds.length) {
          push(n, section, kind === "step" ? "rule" : kind, body.join("\n"), undefined, { commands: [...new Set(cmds)].sort() });
        }
      }
      // Any other block is an example: it shows, it does not instruct.
      i = j;
      continue;
    }

    const h = raw.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (h) {
      inItem = false;
      exampleBlock = null;
      if (/^#\s/.test(raw)) {
        section = "";
        kind = "unsorted";
        skipped = null;
        continue;
      }
      section = h[1].trim();
      kind = kindOfHeading(section);
      skipped = null;
      if (kind === "not-judged") {
        skipped = { section, n, lines: 0 };
        notJudged.push(skipped);
      }
      continue;
    }

    if (!raw.trim()) {
      exampleBlock = null;
      continue;
    }
    // A line that is only a comment or a divider carries no instruction.
    // A comment may close with --> or --!>, as browsers accept both.
    const bare = raw.trim();
    if (bare.startsWith("<!--") && (bare.endsWith("-->") || bare.endsWith("--!>"))) continue;
    if (/^[-*_]{3,}$/.test(bare)) continue;
    if (/^\s*\|/.test(raw) && kind !== "output") {
      // Table rows: the divider row carries nothing.
      if (/^\s*\|[\s:|-]+\|?\s*$/.test(raw)) continue;
    }
    if (kind === "not-judged") {
      if (skipped) skipped.lines += 1;
      continue;
    }

    // A paragraph or list item wrapped over several lines of the file is one instruction: its next lines
    // (not blank, not a heading, list item, table row, code fence or comment) join it.
    let whole = raw;
    if (!/^\s*\|/.test(raw)) {
      let j = i + 1;
      // A list item takes only the lines indented under it; a plain paragraph takes every wrapped line.
      const item = /^\s*(?:[-*+]|\d+[.)])\s/.test(raw);
      while (j < src.length && isWrapped(src[j]) && (!item || /^\s+\S/.test(src[j]))) whole += " " + src[j++].trim();
      i = j - 1;
    }
    const numbered = whole.match(/^\s{0,3}\d+[.)]\s+(.*)$/);
    const bullet = whole.match(/^\s*[-*+]\s+(?:\[[ xX]\]\s+)?(.*)$/);
    const clean = (s: string) => s.replace(/\*\*|__/g, "").trim();

    const shown = clean(bullet ? bullet[1] : numbered ? numbered[1] : whole);
    const ex = exampleKind(shown);
    const indent = raw.match(/^\s*/)![0].length;
    if (exampleBlock && exampleIndent >= 0 && indent <= exampleIndent) exampleBlock = null;
    if (ex || exampleBlock) {
      examples.push({ n, section, kind: ex ?? exampleBlock!, text: shown });
      // A label with nothing after it ("Example:", "Bad:") opens a block that runs to the next blank line.
      if (ex && /[:—–]\s*$/.test(shown.replace(MARKS, ""))) {
        exampleBlock = ex;
        exampleIndent = bullet || numbered ? indent : -1;
      }
      continue;
    }

    // A table under a step or a "when" heading is reference data the step reads, not an instruction.
    if (/^\s*\|/.test(raw) && (kind === "step" || kind === "when")) {
      push(n, section, "unsorted", whole);
      continue;
    }

    if (kind === "step") {
      if (numbered) {
        inItem = true;
        const { step, rest } = splitStep(clean(numbered[1]));
        push(n, section, "step", step);
        for (const part of splitParts(rest)) push(n, section, "rule", part);
      } else {
        // Sub-bullets and the lines around the numbered items are do's and don'ts.
        const text = clean(bullet ? bullet[1] : whole);
        for (const part of inItem || bullet ? splitParts(text) : [text]) push(n, section, "rule", part);
      }
      continue;
    }

    // Under a heading Rerunix does not know, a list item is a rule only when it reads as an instruction.
    // A description ("Column drop: reduce columns") stays unsorted.
    const itemText = clean(bullet ? bullet[1] : numbered ? numbered[1] : whole);
    // A plain paragraph there is a rule too when it reads as one: a whole sentence of at least four words,
    // not a table row and not a label that ends in a colon.
    const sentence = !/^\s*\|/.test(raw) && !/:\s*$/.test(itemText) && itemText.split(/\s+/).length >= 4;
    const asks = kind === "unsorted" && (bullet || numbered || sentence);
    const read: LineKind = asks && /^use (?:this(?: skill)? |it )?when\b/i.test(itemText) ? "when" : asks && isInstruction(itemText) ? "rule" : kind;
    push(n, section, read, itemText);
  }

  const kinds = Object.fromEntries(LineKind.options.map((k) => [k, out.filter((l) => l.kind === k).length])) as Record<LineKind, number>;
  const heldBy = Object.fromEntries(Hold.options.map((k) => [k, out.filter((l) => l.kind !== "unsorted" && l.heldBy === k).length])) as Record<Hold, number>;
  return AnatomyRecord.parse({
    format: 1,
    skillId: input.skillId,
    skillHash: sha12(input.markdown),
    totalLines: src.length,
    instructionLines: out.length - kinds.unsorted,
    kinds,
    heldBy,
    notJudged,
    examples,
    lines: out,
  });
}

/** Every file in the skill folder, as paths from it. Skips dependency and VCS folders. */
export function skillFolderFiles(dir: string, depth = 0, prefix = ""): string[] {
  if (depth > 6) return [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (e.name === "node_modules" || e.name === ".git" || e.name === "__pycache__") continue;
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...skillFolderFiles(path.join(dir, e.name), depth + 1, rel));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

/** Reads the anatomy of the SKILL.md at this path, with the files next to it. */
export function anatomyOfFile(skillId: string, skillMdPath: string): AnatomyRecord {
  const markdown = fs.readFileSync(skillMdPath, "utf8");
  return readAnatomy({ skillId, markdown, files: skillFolderFiles(path.dirname(skillMdPath)) });
}

/**
 * How many lines Rerunix could sort, over many skills: the measure for "fewer unsorted lines". Counts only;
 * the same skills give the same text. Skills with the same lines are counted once.
 */
export function anatomyCensus(records: AnatomyRecord[]): string {
  const seen = new Set<string>();
  const kept = records.filter((r) => {
    const key = r.lines.map((l) => l.hash).join(",");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const lines = kept.reduce((n, r) => n + r.lines.length, 0);
  const count = (k: LineKind) => kept.reduce((n, r) => n + (r.kinds[k] ?? 0), 0);
  const pct = (n: number) => (lines ? `${Math.round((n / lines) * 1000) / 10}%` : "0%");
  const heads = new Map<string, number>();
  for (const r of kept) for (const l of r.lines) if (l.kind === "unsorted") heads.set(l.section || "(before the first heading)", (heads.get(l.section || "(before the first heading)") ?? 0) + 1);
  const top = [...heads].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
  return [
    `${kept.length} ${kept.length === 1 ? "skill" : "skills"}, ${lines} lines read`,
    ...LineKind.options.map((k) => `  ${KIND_LABEL[k].padEnd(9)} ${String(count(k)).padStart(6)}  ${pct(count(k))}`),
    "",
    "Most unsorted lines sit under:",
    ...top.map(([h, n]) => `  ${String(n).padStart(5)}  ${h}`),
    "",
    "By skill, most unsorted first:",
    ...kept
      .map((r) => ({ id: r.skillId, n: r.lines.length, u: r.kinds.unsorted ?? 0 }))
      .sort((a, b) => b.u / Math.max(1, b.n) - a.u / Math.max(1, a.n) || a.id.localeCompare(b.id))
      .map((r) => `  ${String(r.n ? Math.round((r.u / r.n) * 100) : 0).padStart(3)}% of ${String(r.n).padStart(4)}  ${r.id}`),
  ].join("\n");
}

export function anatomyDir(root = repoRoot()): string {
  return path.join(rerunixDir(root), "anatomy");
}

const safeName = (id: string) => id.replace(/[^\w.-]+/g, "_");

/** Stored per SKILL.md hash: a changed SKILL.md gets a new file, the old one stays. Same input, same bytes. */
export function writeAnatomy(record: AnatomyRecord, root = repoRoot()): string {
  ensureRerunixDir(root);
  fs.mkdirSync(anatomyDir(root), { recursive: true });
  const file = path.join(anatomyDir(root), `${safeName(record.skillId)}@${record.skillHash}.json`);
  fs.writeFileSync(file, JSON.stringify(record, null, 2) + "\n");
  return file;
}

export function readStoredAnatomy(skillId: string, skillHash: string, root = repoRoot()): AnatomyRecord | null {
  try {
    const raw = fs.readFileSync(path.join(anatomyDir(root), `${safeName(skillId)}@${skillHash}.json`), "utf8");
    return AnatomyRecord.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

const KIND_LABEL: Record<LineKind, string> = { when: "When", input: "Input", step: "Step", rule: "Rule", output: "Output", promise: "Promise", unsorted: "Unsorted" };
const HOLD_LABEL: Record<Hold, string> = { script: "Script", tool: "Tool", template: "Template", words: "Words only" };

/** The four-line summary the command prints. */
export function anatomySummary(a: AnatomyRecord): string {
  const kinds = LineKind.options.filter((k) => k !== "unsorted").map((k) => `${KIND_LABEL[k]} ${a.kinds[k]}`).join(" · ");
  const held = Hold.options.map((k) => `${HOLD_LABEL[k]} ${a.heldBy[k]}`).join(" · ");
  const head = a.kinds.unsorted ? `${a.skillId}   ${a.lines.length} lines read: ${a.instructionLines} instruction lines, ${a.kinds.unsorted} unsorted` : `${a.skillId}   ${a.instructionLines} instruction lines`;
  const out = [head, `Kind      ${kinds}`, `Held by   ${held}`];
  if (a.kinds.unsorted) out.push(`Unsorted: ${a.kinds.unsorted} lines Rerunix can’t tell what they ask`);
  const missing = a.lines.filter((l) => l.missingFiles.length);
  if (missing.length) out.push(`Names a missing file: ${missing.map((l) => `line ${l.n} (${l.missingFiles.join(", ")})`).join("; ")}`);
  if (a.notJudged.length) out.push(`Not judged: ${a.notJudged.map((s) => s.section).join(", ")}`);
  return out.join("\n");
}
