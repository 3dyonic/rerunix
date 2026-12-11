/**
 * Folder shape gate: fixed rules on front matter and named files. Fails stop the check;
 * other findings are reported only.
 */
import { skillInputs, type SkillInputs } from "./inputs";
import { frontMatterFields, listingLength, type FrontMatterField } from "./front-matter";
import { partsOf, type Part, type PartName } from "./parts";
import { skillScriptPowers, type ScriptPowers } from "./script-powers";
import fs from "node:fs";
import path from "node:path";
import { frontMatter } from "./scan";
import { triggerPhrases } from "./job-phrases";
export { triggerPhrases } from "./job-phrases";
import { readAnatomy, skillFolderFiles, type AnatomyRecord } from "./anatomy";
import { skillRules, type Rule } from "./rules";
import { skillTemplates, type TemplateShape } from "./template";
import { doneCheck, type DoneCriterion } from "./done-check";
import { skillBundle, type BundledFile } from "./bundle";
import { toolFit, type ToolFit } from "./tool-fit";
import { descriptionTests, type DescriptionTest } from "./description-tests";
import { ownChecks, type OwnCheck } from "./own-checks";
import { makeTests, promiseCoverage, type PromiseCoverage } from "./line-tests";
import { bodyStart, estimateTokens, keptBodyChars, loadedChars } from "./skill-findings";

/** The house sections, each with the part that holds it. */
const HOUSE_SECTIONS: [string, PartName][] = [["why", "why"], ["when", "when"], ["input", "inputs"], ["run", "steps"], ["done", "done check"]];

export interface ShapeFail {
  kind: "yaml" | "name" | "missing-file";
  message: string;
  path?: string;
}

export interface ShapeReport {
  /** Set when the front matter does not parse: the name, description and tools were not read, so nothing is said about them. */
  frontMatterUnread?: string;
  useWhen?: string;
  /** Phrases the description quotes as what a person would say to load the skill. */
  triggers?: string[];
  /** Tests written from the description: each trigger phrase and job, as a "does Claude load it" test. */
  descriptionTests?: DescriptionTest[];
  /** Words in the front matter description. Reported, never failed. */
  descriptionWords?: number;
  /** A heading says why the skill exists. */
  saysWhy?: boolean;
  /** Where the skill says when it fires: its description, a heading, or nowhere. */
  saysWhen?: "description" | "section" | "no";
  /** Each tool the skill names, and whether it is a Claude Code tool, one seen in the user's sessions, or unknown. */
  toolFindings?: ToolFinding[];
  /** Numbered steps longer than LONG_STEP_WORDS words. */
  longSteps?: { line: number; words: number }[];
  /** Other skills the body mentions. */
  mentions?: SkillMention[];
  /** Paths under the skill's own folders (scripts/, references/…) written in backticks and not found there. */
  unfoundFiles?: { path: string; line: number }[];
  /** The body's size against what Claude Code keeps after a compaction, and the first file line it would lose. */
  size?: { bodyChars: number; keptChars: number; firstLostLine?: number };
  /** What each script in the skill folder can do, read from its text and never run. */
  scripts?: ScriptPowers[];
  /** What a load puts in the conversation, in characters, and about how many tokens that is. */
  loadCost?: { chars: number; tokens: number };
  /** Each front matter field and what Claude Code does with it. */
  frontMatter?: FrontMatterField[];
  /** Characters of description and when_to_use together, and how many fall past what Claude sees. */
  listing?: { chars: number; cut: number };
  /** The shape the result must have: each output template, in SKILL.md or a template file. */
  templates?: TemplateShape[];
  /** Whether the allowed-tools list fits the commands and MCP tools the skill uses. */
  toolFit?: ToolFit;
  /** The files the skill bundles, the SKILL.md lines that name each, and which ones nothing points to. */
  bundle?: BundledFile[];
  /** What must be true before the skill says it is done, each with what a fixed rule could check. */
  done?: DoneCriterion[];
  /** Examples written among the instructions, kept apart from them. */
  examples?: AnatomyRecord["examples"];
  /** Every "never", "always" and "must" line, with its line number and what holds it. */
  rules?: Rule[];
  /** What the skill needs before it can start. */
  inputs?: SkillInputs;
  /** The skill's parts, each found and named, with the lines it spans. */
  parts?: Part[];
  missingSections: string[];
  tools: string[];
  /** The checks the skill brings in its own folder: check scripts, eval cases, script tests, output shapes. Never run. */
  innerChecks: OwnCheck[];
  /** How many of the skill's promises have a proven test, with the total. */
  promises?: PromiseCoverage;
}

export interface ShapeResult {
  skillId: string;
  path: string;
  fails: ShapeFail[];
  report: ShapeReport;
}

/**
 * The part of a description that says when to use the skill: "use", up to six words in the
 * same sentence, then "when" ("Use when", "Use this skill when", "Use only when").
 * "used", "user" and "useful" do not count.
 */
export function findUseWhen(description: string): string | undefined {
  const m = description.match(/\buse\b(?:[ \t]+[^\s.!?]+){0,6}?[ \t]+when\b[^.!?]{0,200}/i);
  return m ? m[0].trim() : undefined;
}

/** Claude Code's own tools, by name. A name outside this list is checked against the user's own sessions. */
export const BUILT_IN_TOOLS = new Set([
  "Agent", "AskUserQuestion", "Bash", "BashOutput", "Edit", "EnterPlanMode", "EnterWorktree", "ExitPlanMode",
  "ExitWorktree", "Glob", "Grep", "KillShell", "LS", "ListMcpResourcesTool", "Monitor", "MultiEdit",
  "NotebookEdit", "NotebookRead", "Read", "ReadMcpResourceTool", "ScheduleWakeup", "SendMessage", "Skill",
  "SlashCommand", "Task", "TaskCreate", "TaskGet", "TaskList", "TaskStop", "TaskUpdate", "TodoWrite",
  "ToolSearch", "WebFetch", "WebSearch", "Write",
]);

/** Split a tools list at commas, or at spaces when it has no commas, never inside brackets: "Bash(git add:*), Read". */
export function splitToolList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.flatMap((t) => splitToolList(String(t)));
  if (typeof raw !== "string") return [];
  const commas = /,/.test(raw.replace(/\([^)]*\)/g, ""));
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of raw) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth = Math.max(0, depth - 1);
    const cut = depth === 0 && (commas ? ch === "," : /\s/.test(ch));
    if (cut) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.map((t) => t.replace(/^["']|["']$/g, "")).filter(Boolean);
}

/** The tool an entry names: "Bash(git add:*)" names Bash. */
export const toolOf = (entry: string) => entry.replace(/\(.*$/s, "").trim();

const toolList = (data: Record<string, unknown>): string[] => splitToolList(data.tools ?? data["allowed-tools"] ?? data.allowed_tools);

export interface ToolFinding {
  name: string;
  where: "front matter" | "body";
  /** The SKILL.md line where it is first named. */
  line?: number;
  /**
   * built-in: a Claude Code tool. seen: used in this machine's sessions. short-name: an MCP tool written without
   * its server, which Claude Code names in full (fullName). unknown: none of these, which does not mean it is not real.
   * not-checked: not a Claude Code tool, and the sessions it would be looked up in were not read.
   */
  status: "built-in" | "seen" | "short-name" | "unknown" | "not-checked";
  fullName?: string;
  /** For a short name that several tools in the user's sessions end with: how many. None is named, since any one would be a guess. */
  sameEnd?: number;
}

const globToRe = (g: string) => new RegExp(`^${g.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);

/** The first line, from line `from` to line `to` (1-based), that names `name` as a whole word, outside code blocks. */
export function firstLine(raw: string, name: string, from: number, to = Number.POSITIVE_INFINITY): number | undefined {
  const re = new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`);
  let fence = false;
  const lines = raw.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```/.test(lines[i])) fence = !fence;
    const n = i + 1;
    if (n < from || n > to || fence) continue;
    if (re.test(lines[i])) return n;
  }
  return undefined;
}

/** seen: tool names from the sessions Rerunix may read. Undefined when it may not read them: then only built-in tools are known. */
export function judgeTools(names: { name: string; where: ToolFinding["where"]; line?: number }[], seen: Set<string> | undefined): ToolFinding[] {
  const out = new Map<string, ToolFinding>();
  for (const { name, where, line } of names) {
    if (out.has(name)) continue;
    let status: ToolFinding["status"] = seen ? "unknown" : "not-checked";
    if (BUILT_IN_TOOLS.has(name)) status = "built-in";
    else if (seen && (seen.has(name) || (name.includes("*") && [...seen].some((s) => globToRe(name).test(s))))) status = "seen";
    const finding: ToolFinding = { name, where, status, ...(line ? { line } : {}) };
    if (seen && status === "unknown" && !name.startsWith("mcp__")) {
      const full = [...seen].filter((s) => s.startsWith("mcp__") && s.endsWith(`__${name}`)).sort();
      if (full.length) finding.status = "short-name";
      if (full.length === 1) finding.fullName = full[0];
      if (full.length > 1) finding.sameEnd = full.length;
    }
    out.set(name, finding);
  }
  return [...out.values()];
}

/** MCP tool names written in the body, such as mcp__server__tool, outside code blocks. */
export function bodyToolNames(body: string): string[] {
  const text = body.replace(/```[\s\S]*?```/g, "");
  return [...new Set([...text.matchAll(/\bmcp__[A-Za-z0-9_-]+__[A-Za-z0-9_*-]+/g)].map((m) => m[0]))];
}

export interface SkillMention {
  name: string;
  /** Line in the body where it is first mentioned. */
  line: number;
  /** The skill is among the scanned skills, or its linked SKILL.md exists. */
  here: boolean;
  /** Some mention links to its SKILL.md. */
  linked: boolean;
}

const SKILL_NAME = "[a-z0-9]+(?:-[a-z0-9]+)+|[a-z0-9]{3,}";

/**
 * Other skills the body mentions, outside code blocks: a link to a SKILL.md, a scanned skill's name in
 * backticks, or a name next to the word "skill" ("the `tdd` skill"). A plain word that happens to be a skill
 * name, or an example ("a `pdf-editor` skill"), is not a mention of a skill that should be here.
 */
export function skillMentions(body: string, names: Set<string>, self: string, dir?: string): SkillMention[] {
  const out = new Map<string, SkillMention>();
  const add = (name: string, line: number, here: boolean, linked: boolean) => {
    if (name === self) return;
    const had = out.get(name);
    if (had) {
      had.linked ||= linked;
      had.here ||= here;
    } else out.set(name, { name, line, here, linked });
  };
  let fence = false;
  body.split("\n").forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) {
      fence = !fence;
      return;
    }
    if (fence) return;
    for (const m of l.matchAll(/\]\(([^)\s]*?)([a-z0-9][a-z0-9_-]*)\/SKILL\.md\)/gi)) {
      const target = `${m[1]}${m[2]}/SKILL.md`;
      const exists = !!dir && fs.existsSync(path.resolve(dir, target));
      add(m[2], i + 1, names.has(m[2]) || exists, true);
    }
    for (const m of l.matchAll(new RegExp("`(" + SKILL_NAME + ")`", "g"))) if (names.has(m[1])) add(m[1], i + 1, true, false);
    // A name next to the word "skill". A plain word counts only for a scanned skill, since "a self-contained
    // skill" is no mention. A name in backticks after "a" or "an" is an example ("building a `pdf-editor` skill").
    const near = new RegExp("(?:`(" + SKILL_NAME + ")`|\\b([a-z0-9]+(?:-[a-z0-9]+)+))\\s+skill\\b|\\bskill\\s+`(" + SKILL_NAME + ")`", "gi");
    for (const m of l.matchAll(near)) {
      const name = (m[1] ?? m[2] ?? m[3]).toLowerCase();
      if (names.has(name)) add(name, i + 1, true, false);
      else if (m[2] === undefined && !/\ban?\s*$/i.test(l.slice(0, m.index))) add(name, i + 1, false, false);
    }
  });
  return [...out.values()];
}

/** Steps longer than this many words are reported. */
export const LONG_STEP_WORDS = 20;

/** Numbered steps outside code blocks with more than LONG_STEP_WORDS words. Line numbers count from the top of the text given. */
export function longSteps(body: string): { line: number; words: number }[] {
  const out: { line: number; words: number }[] = [];
  let fence = false;
  body.split("\n").forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) {
      fence = !fence;
      return;
    }
    if (fence) return;
    const m = l.match(/^\s*\d+[.)]\s+(.*)$/);
    if (!m) return;
    const words = m[1].replace(/[*_`]/g, "").split(/\s+/).filter(Boolean).length;
    if (words > LONG_STEP_WORDS) out.push({ line: i + 1, words });
  });
  return out;
}


export interface SharedClaim {
  /** The other skill. */
  skill: string;
  /** Jobs both skills claim, matched on the same key the scan uses. */
  jobs: string[];
  /** Trigger phrases both descriptions quote, ignoring case. */
  triggers: string[];
}

/**
 * For each skill, the other skills that claim one of its jobs or quote one of its trigger phrases. Two
 * skills that answer the same words compete to be loaded when a person says them.
 */
export function sharedClaims(
  skills: { id: string; description: string }[],
  jobs: { title: string; claims: { skillId: string }[] }[],
): Map<string, SharedClaim[]> {
  const pairs = new Map<string, Map<string, SharedClaim>>();
  const add = (a: string, b: string, kind: "jobs" | "triggers", what: string) => {
    const mine = pairs.get(a) ?? pairs.set(a, new Map()).get(a)!;
    const c = mine.get(b) ?? mine.set(b, { skill: b, jobs: [], triggers: [] }).get(b)!;
    if (!c[kind].includes(what)) c[kind].push(what);
  };
  const share = (kind: "jobs" | "triggers", what: string, ids: string[]) => {
    const one = [...new Set(ids)].sort();
    for (const a of one) for (const b of one) if (a !== b) add(a, b, kind, what);
  };
  for (const j of jobs) share("jobs", j.title, j.claims.map((c) => c.skillId));
  const byPhrase = new Map<string, { text: string; ids: string[] }>();
  for (const s of skills) {
    for (const p of triggerPhrases(s.description)) {
      const e = byPhrase.get(p.toLowerCase()) ?? byPhrase.set(p.toLowerCase(), { text: p, ids: [] }).get(p.toLowerCase())!;
      e.ids.push(s.id);
    }
  }
  for (const e of byPhrase.values()) share("triggers", e.text, e.ids);
  const out = new Map<string, SharedClaim[]>();
  for (const [id, m] of pairs) out.set(id, [...m.values()].sort((x, y) => y.jobs.length + y.triggers.length - (x.jobs.length + x.triggers.length) || x.skill.localeCompare(y.skill)));
  return out;
}

/** Folders a skill bundles its own files in. A path under one of them points into the skill's folder. */
const BUNDLE_DIRS = /^(?:scripts|references|reference|assets|templates|template|examples|resources|schemas?)\//;
/** A path that is a pattern, a placeholder or a command, not one file: <file>, {id}, *.md, a space, a regex. */
const NOT_ONE_FILE = /[<>{}*?^$|\s~]|\\|\.\.\.|…/;

/**
 * Files the skill says are in its own folder, outside code blocks: a relative link ("[x](references/a.md)"),
 * a path under a bundle folder ("scripts/run.py"), or a path from ${CLAUDE_SKILL_DIR}. A file in the user's
 * repo ("package.json", "CLAUDE.md"), a pattern or a placeholder is not a file the folder must hold.
 */
/** Words that mark a line as an example or as being about the user's own project, not the skill's folder. */
const EXAMPLE_LINE = /\b(?:examples?|e\.g\.|such as|for instance|repo root|would be)\b/i;

export function namedPaths(body: string): { path: string; line: number; link: boolean }[] {
  const out = new Map<string, { line: number; link: boolean }>();
  let fence = false;
  body.split("\n").forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) {
      fence = !fence;
      return;
    }
    if (fence) return;
    const take = (raw: string, link: boolean) => {
      let p = raw.trim().replace(/^\$\{CLAUDE_SKILL_DIR\}\//, "").replace(/#.*$/, "").replace(/^\.\//, "");
      if (!p || NOT_ONE_FILE.test(p) || p.endsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith("/")) return;
      try {
        p = decodeURI(p);
      } catch {
        return;
      }
      const had = out.get(p);
      if (!had || (link && !had.link)) out.set(p, { line: had?.line ?? i + 1, link: link || !!had?.link });
    };
    for (const m of l.matchAll(/\]\(([^)\s]+)\)/g)) if (!m[1].startsWith("#")) take(m[1], true);
    if (EXAMPLE_LINE.test(l)) return;
    for (const m of l.matchAll(/`([^`\n]+)`/g)) {
      const p = m[1].trim();
      if (p.startsWith("${CLAUDE_SKILL_DIR}/") || BUNDLE_DIRS.test(p.replace(/^\.\//, ""))) take(p, false);
    }
  });
  return [...out].map(([p, v]) => ({ path: p, ...v }));
}

export function checkSkill(skillId: string, skillMdPath: string, opts: { seenTools?: Set<string>; skillNames?: Set<string> } = {}): ShapeResult {
  const fails: ShapeFail[] = [];
  const report: ShapeReport = { missingSections: [], tools: [], innerChecks: [] };
  let raw = "";
  try {
    raw = fs.readFileSync(skillMdPath, "utf8");
  } catch {
    return { skillId, path: skillMdPath, fails: [{ kind: "missing-file", message: "SKILL.md could not be read.", path: skillMdPath }], report };
  }
  const folder = path.basename(path.dirname(skillMdPath));
  let parsed: { data: Record<string, unknown>; content: string };
  try {
    parsed = frontMatter(raw);
  } catch (e) {
    const why = e instanceof Error ? e.message.split("\n")[0] : "invalid YAML";
    fails.push({ kind: "yaml", message: `Front matter does not parse: ${why}.` });
    report.frontMatterUnread = why;
    parsed = { data: {}, content: raw };
  }
  const data = parsed.data;
  report.frontMatter = frontMatterFields(data);
  report.listing = listingLength(data);
  const name = typeof data.name === "string" ? data.name.trim() : "";
  if (name && name !== folder) fails.push({ kind: "name", message: `Front matter name "${name}" does not match folder "${folder}".` });
  // Front matter that does not parse was not read: whether it has a name is unknown, not missing.
  if (!name && !report.frontMatterUnread) fails.push({ kind: "name", message: "Front matter has no name." });

  const description = typeof data.description === "string" ? data.description.trim() : "";
  const useWhen = findUseWhen(description);
  if (useWhen) report.useWhen = useWhen;
  report.descriptionWords = description ? description.split(/\s+/).length : 0;
  report.triggers = triggerPhrases(description ?? "");
  report.descriptionTests = descriptionTests(description, name || folder);

  report.tools = toolList(data);
  // The last line of the front matter: tools listed there are looked for up to it, tools in the body after it.
  const frontEnd = Math.max(0, raw.split("\n").length - parsed.content.split("\n").length);
  report.toolFindings = judgeTools(
    [
      ...report.tools.map((t) => ({ name: toolOf(t), where: "front matter" as const, line: firstLine(raw, toolOf(t), 1, frontEnd) })),
      ...bodyToolNames(parsed.content).map((name) => ({ name, where: "body" as const, line: firstLine(raw, name, frontEnd + 1) })),
    ],
    opts.seenTools,
  );
  // Lines before the body (the front matter), so line numbers point into the SKILL.md file itself.
  const shift = Math.max(0, raw.split("\n").length - parsed.content.split("\n").length);
  report.longSteps = longSteps(parsed.content).map((s) => ({ ...s, line: s.line + shift }));
  const start = bodyStart(raw);
  const keptChars = keptBodyChars(path.dirname(path.resolve(skillMdPath)));
  const bodyChars = Math.max(0, raw.trimEnd().length - start);
  report.size = { bodyChars, keptChars };
  const chars = loadedChars(raw, path.dirname(path.resolve(skillMdPath)));
  report.loadCost = { chars, tokens: estimateTokens(chars) };
  if (bodyChars > keptChars) report.size.firstLostLine = raw.slice(0, start + keptChars).split("\n").length;
  report.mentions = skillMentions(parsed.content, opts.skillNames ?? new Set(), folder, path.dirname(skillMdPath)).map((m) => ({ ...m, line: m.line + shift }));
  // One reader for the parts: the house sections are read from the same map the check prints.
  report.parts = partsOf(raw);
  report.inputs = skillInputs(raw);
  const has = (name: PartName) => report.parts!.some((p) => p.name === name && p.found);
  for (const [s, part] of HOUSE_SECTIONS) if (!has(part)) report.missingSections.push(s);
  report.saysWhy = has("why");
  report.saysWhen = useWhen ? "description" : has("when") ? "section" : "no";

  const dir = path.dirname(skillMdPath);
  const files = new Set(skillFolderFiles(dir).map((f) => f.replace(/^\.\//, "")));
  // A link that leads nowhere is a fail. A path only written in backticks may be a file of the user's
  // project, so it is reported, never failed.
  report.unfoundFiles = [];
  for (const { path: rel, line, link } of namedPaths(parsed.content)) {
    if (files.has(rel) || fs.existsSync(path.resolve(dir, rel))) continue;
    if (link) fails.push({ kind: "missing-file", message: `Line ${line + shift}: links to ${rel}, which is not there.`, path: rel });
    else report.unfoundFiles.push({ path: rel, line: line + shift });
  }

  report.scripts = skillScriptPowers(dir, [...files], raw);
  report.templates = skillTemplates(raw, dir, [...files]);
  const anatomy = readAnatomy({ skillId, markdown: raw, files: [...files] });
  report.rules = skillRules(anatomy, raw);
  report.examples = anatomy.examples;
  report.done = doneCheck(anatomy, raw, report.templates);
  report.bundle = skillBundle(raw, dir, [...files]);
  report.toolFit = toolFit(anatomy, raw, data);
  report.innerChecks = ownChecks(dir, raw);
  report.promises = promiseCoverage(anatomy, makeTests(anatomy, name || skillId));
  return { skillId, path: skillMdPath, fails, report };
}