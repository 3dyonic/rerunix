/**
 * The read-only skill scan. Walks the repo and each folder source for SKILL.md files,
 * reads their front matter and lists the jobs each skill says it does. Reads only; the one file it
 * writes is .rerunix/scan.json. No network, no model.
 */
import { estimateTokens, loadedChars } from "./skill-findings";
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";

/** Splits a SKILL.md into its YAML front matter and body. Throws when the YAML is broken. */
export function frontMatter(raw: string): { data: Record<string, unknown>; content: string } {
  const m = raw.replace(/^\uFEFF/, "").match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/);
  if (!m) return { data: {}, content: raw };
  const data = parseYaml(m[1]);
  return { data: data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {}, content: m[2] };
}
import type { Claim, Job, Skill, Source } from "../api/schema";
import { readConfig } from "./config";
import { jobKey, jobsInList, jobsInSentence, sentences } from "./job-phrases";
import { anatomyOfFile } from "./anatomy";
import { makeTests, writeTests } from "./line-tests";
import { ensureRerunixDir, pretty, repoRoot, rerunixDir, resolveSkillPath, scanFile } from "./paths";

const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", ".rerunix", "coverage", ".turbo"]);
const MAX_DEPTH = 6;

export interface ScanResult {
  version: 1;
  root: string;
  scannedAt: string;
  sources: Source[];
  skills: Skill[];
  jobs: Job[];
  /** Files found but not read, with the reason in plain words. */
  problems: { path: string; problem: string }[];
  /** Folders the scan did not read, with the reason. Missing in scans saved before 0.1.31. */
  skipped?: Skipped[];
}

/** Dot folders that agents keep skills in. Every other dot folder is left alone. */
export const AGENT_FOLDERS = new Set([".claude", ".agents", ".codex", ".cursor", ".gemini", ".github", ".opencode"]);

export interface Skipped {
  path: string;
  /** Why, in plain words. */
  reason: string;
}

/**
 * Every SKILL.md under dir, nearest first, and the folders the walk did not read. Symlinked folders
 * are followed; a folder already walked under another path is not walked again. A folder is only
 * listed as skipped when it could hold skills: a dot folder with a "skills" folder inside, a folder
 * past the depth limit, a link that points nowhere, a folder that can't be opened.
 */
export function walkSkills(dir: string, maxDepth = MAX_DEPTH): { files: string[]; skipped: Skipped[] } {
  const files: string[] = [];
  const skipped: Skipped[] = [];
  const walked = new Set<string>();
  const walk = (d: string, depth: number, inSkill = false) => {
    let real: string;
    let entries: fs.Dirent[];
    try {
      real = fs.realpathSync(d);
      if (walked.has(real)) return;
      walked.add(real);
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      if (depth > 0) skipped.push({ path: d, reason: "The folder can't be opened." });
      return;
    }
    for (const e of entries) {
      if (e.name !== "SKILL.md" || !isFile(path.join(d, e.name))) continue;
      files.push(path.join(d, e.name));
      inSkill = true;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(d, e.name);
      if (SKIP.has(e.name)) continue;
      let isDir = e.isDirectory();
      if (e.isSymbolicLink()) {
        try {
          isDir = fs.statSync(full).isDirectory();
        } catch {
          skipped.push({ path: full, reason: "The link points to a folder that is not there." });
          continue;
        }
      }
      if (!isDir) continue;
      if (e.name.startsWith(".") && !AGENT_FOLDERS.has(e.name)) {
        if (fs.existsSync(path.join(full, "skills"))) skipped.push({ path: full, reason: "A hidden folder Rerunix does not know. Add it as a source to scan it." });
        continue;
      }
      if (depth + 1 > maxDepth) {
        // Deep folders inside a skill's own folder are its files, not a place skills hide.
        if (inSkill) continue;
        skipped.push({ path: full, reason: `More than ${maxDepth} folders deep. Add it as a source to scan it.` });
        continue;
      }
      walk(full, depth + 1, inSkill);
    }
  };
  if (fs.existsSync(dir)) walk(dir, 0);
  return { files, skipped };
}

function textOf(file: string): string {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/**
 * Claude Code's own folder in the home folder. Skills there, and in the plugins installed there, load in
 * every repo, so the scan reads them too. RERUNIX_CLAUDE_HOME points somewhere else, or says "off".
 */
export function claudeHome(): string | null {
  const set = process.env.RERUNIX_CLAUDE_HOME;
  if (set === "off") return null;
  if (set) return path.resolve(set);
  const home = process.env.HOME;
  return home ? path.join(home, ".claude") : null;
}

/** Plugins sit deeper than a repo's skills: marketplace, plugin, version, skills, skill. */
const PLUGIN_DEPTH = 10;

/** Every SKILL.md under dir, nearest first. */
export function findSkillFiles(dir: string): string[] {
  return walkSkills(dir).files;
}

const QUOTED = /["“]([^"”]{3,80})["”]/g;

/** Turns a quoted "Use for" phrase into a job title, or null when it only names the skill. */
export function jobTitle(phrase: string, skillName: string): string | null {
  let t = phrase.trim().replace(/[.!?]+$/, "");
  if (/^run\s/i.test(t) || t.toLowerCase() === skillName.toLowerCase()) return null;
  t = t.replace(/\b(my|this|the|our)\s+/gi, "").replace(/\s+/g, " ").trim();
  if (t.length < 3) return null;
  // Template slots and code ("<scene> - bad", "{name}", "a|b") are examples in the skill, not jobs.
  if (/[<>{}[\]|`\\=]/.test(t)) return null;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** A job id no other job has: two titles can give the same id while their keys differ. */
function uniqueJobId(title: string, taken: Set<string>): string {
  const base = jobId(title) || "job";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

export function jobId(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * The jobs a skill claims, by fixed rules only:
 * 1. plain "Use when the user asks to …" lists in its description (quoted trigger lists are not jobs);
 * 2. bullets under a "Use for" or "When to use" heading in its body.
 * "Done when" attaches a check to a job; it does not name one.
 */
export function claimedJobs(description: string, body: string, name: string): { title: string; quote: string; line?: number }[] {
  const out: { title: string; quote: string; line?: number }[] = [];
  const plain = description.replace(QUOTED, " ");
  for (const s of sentences(plain)) {
    for (const j of jobsInSentence(s)) {
      const titled = jobTitle(j.title, name);
      if (titled) out.push({ ...j, title: titled });
    }
  }
  const lines = body.split("\n");
  let under: "use-for" | "when" | null = null;
  lines.forEach((line, i) => {
    if (/^#{1,4}\s/.test(line)) under = /^#{1,4}\s+use (for|it for)\b/i.test(line) ? "use-for" : /^#{1,4}\s+(when to use|use (this skill |it |this )?when)\b/i.test(line) ? "when" : null;
    else if (under) {
      const m = line.match(/^\s*[-*]\s+(.+)$/);
      if (!m) return;
      if (under === "use-for") {
        const title = jobTitle(m[1].replace(/["“”]/g, ""), name);
        if (title) out.push({ title, quote: m[1], line: i + 1 });
      } else for (const j of jobsInList(m[1].replace(QUOTED, "$1"))) out.push({ ...j, quote: m[1], line: i + 1 });
    }
  });
  const seen = new Set<string>();
  return out
    .filter((j) => {
      const id = jobKey(j.title);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, MAX_JOBS);
}

/** A skill that lists twenty things is describing itself, not naming jobs. The first ones are kept. */
export const MAX_JOBS = 6;

function firstSentence(text: string): string {
  const s = text.split(/(?<=[.!?])\s/)[0] ?? text;
  return s.length > 140 ? s.slice(0, 137) + "…" : s;
}

export function readSkill(
  file: string,
  sourceId: string,
): { skill: Skill; jobs: { title: string; quote: string; line?: number }[]; author?: string; source?: string } {
  const raw = fs.readFileSync(file, "utf8");
  const folder = path.basename(path.dirname(file));
  const base: Skill = {
    id: folder,
    name: folder,
    maker: "Unknown",
    sourceId,
    path: pretty(file),
    description: "",
    purpose: "",
    tokens: estimateTokens(loadedChars(raw, path.dirname(path.resolve(file)))),
    uses: 0,
    state: "not-run",
    version: "",
    jobIds: [],
  };
  let parsed: { data: Record<string, unknown>; content: string };
  try {
    parsed = frontMatter(raw);
  } catch (e) {
    const why = e instanceof Error ? e.message.split("\n")[0].replace(/[\s:.]+$/, "") : "it is not valid YAML";
    return { skill: { ...base, state: "cant-read", problem: `The front matter can't be read: ${why}.` }, jobs: [] };
  }
  const data = parsed.data as Record<string, unknown>;
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const description = typeof data.description === "string" ? data.description.trim() : "";
  if (!name || !description) {
    const missing = [!name && "name", !description && "description"].filter(Boolean).join(" and ");
    return {
      skill: { ...base, state: "cant-read", problem: `The front matter has no ${missing}.` },
      jobs: [],
    };
  }
  const metadata = (data.metadata ?? {}) as Record<string, unknown>;
  const author =
    (typeof data.author === "string" && data.author.trim()) || (typeof metadata.author === "string" && metadata.author.trim()) || undefined;
  const maker = author ?? "Unknown";
  const version =
    (typeof data.version === "string" && data.version) ||
    (typeof metadata.version === "string" && metadata.version) ||
    "";
  const jobs = claimedJobs(description, parsed.content, name);
  return {
    skill: {
      ...base,
      id: name,
      name,
      maker,
      description,
      purpose: firstSentence(description),
      version,
      jobIds: jobs.map((j) => jobId(j.title)),
    },
    jobs,
    author,
    source: frontMatterSource(data),
  };
}

type Origin = NonNullable<Skill["origin"]>;

/**
 * Reads SKILLS-SOURCES.md at the repo root when there is one: a markdown table with a Folder column
 * and a Resource (or Pack) column, and optionally a Source column with a URL. Returns folder → origin.
 */
export function readSourcesManifest(root: string): Map<string, Origin> {
  const out = new Map<string, Origin>();
  const file = path.join(root, "SKILLS-SOURCES.md");
  if (!fs.existsSync(file)) return out;
  const rows = fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim().startsWith("|"))
    .map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
  const head = rows[0]?.map((c) => c.toLowerCase()) ?? [];
  const fi = head.indexOf("folder");
  const ri = head.findIndex((c) => c === "resource" || c === "pack" || c === "origin");
  const si = head.findIndex((c) => c === "source" || c === "url" || c === "repo");
  const pi = head.indexOf("path");
  if (fi < 0 || ri < 0) return out;
  for (const r of rows.slice(1)) {
    if (/^:?-+:?$/.test(r[fi] ?? "")) continue;
    const folder = r[fi];
    const label = r[ri];
    if (!folder || !label) continue;
    const url = si >= 0 && /^https?:\/\//.test(r[si] ?? "") ? r[si] : undefined;
    const pack = packFolder(r[pi] ?? "");
    out.set(folder, { label, ...(url ? { url } : {}), ...(pack ? { path: pack } : {}), how: "manifest" });
  }
  return out;
}

/** The pack folder in the source repo: "packs/ux-research-pack/skills/x" gives "packs/ux-research-pack". */
export function packFolder(p: string): string | undefined {
  const clean = p.replace(/^\.?\/+|\/+$/g, "");
  const i = clean.indexOf("/skills/");
  if (i > 0) return clean.slice(0, i);
  const parent = clean.split("/").slice(0, -1).join("/");
  return parent && parent !== "skills" && parent !== "." ? parent : undefined;
}

/** "owner/repo" from a GitHub or other git URL, or undefined. */
export function repoFromUrl(u: string): string | undefined {
  const m = u.match(/(?:github\.com|gitlab\.com|bitbucket\.org)[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/#?]|$)/);
  return m ? `${m[1]}/${m[2]}` : undefined;
}

/** path (relative to root) → url, from the repo's .gitmodules. */
export function readSubmodules(root: string): { path: string; url: string }[] {
  const file = path.join(root, ".gitmodules");
  if (!fs.existsSync(file)) return [];
  const out: { path: string; url: string }[] = [];
  let cur: { path?: string; url?: string } = {};
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (line.trim().startsWith("[")) {
      if (cur.path && cur.url) out.push({ path: cur.path, url: cur.url });
      cur = {};
    }
    const m = line.match(/^\s*(path|url)\s*=\s*(.+?)\s*$/);
    if (m) cur[m[1] as "path" | "url"] = m[2];
  }
  if (cur.path && cur.url) out.push({ path: cur.path, url: cur.url });
  return out;
}

const SOURCE_KEYS = ["source", "repository", "repo", "homepage", "url"];

/** A source URL named in the front matter (source, repository, repo, homepage, url; also under metadata). */
export function frontMatterSource(data: Record<string, unknown>): string | undefined {
  const meta = (data.metadata ?? {}) as Record<string, unknown>;
  for (const obj of [data, meta]) {
    for (const k of SOURCE_KEYS) {
      const v = obj[k];
      const u = typeof v === "string" ? v : typeof v === "object" && v && typeof (v as { url?: unknown }).url === "string" ? (v as { url: string }).url : undefined;
      const r = u && repoFromUrl(u);
      if (r) return r;
    }
  }
  return undefined;
}

/** owner/repo of the "origin" remote of a git clone at dir (a folder of skills cloned into the repo). */
export function gitRemote(dir: string): string | undefined {
  const cfg = path.join(dir, ".git", "config");
  if (!fs.existsSync(cfg)) return undefined;
  const m = fs.readFileSync(cfg, "utf8").match(/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/);
  return m ? repoFromUrl(m[1]) : undefined;
}

export interface OriginContext {
  root: string;
  manifest: Map<string, Origin>;
  submodules: { path: string; url: string }[];
}

/**
 * Where a skill came from, from what is in the files, by fixed rules in this order:
 * 1. the repo's SKILLS-SOURCES.md; 2. a Claude Code plugin above it (.claude-plugin/plugin.json);
 * 3. a git submodule that holds it; 4. a source URL in its front matter; 5. the pack folder it sits in
 * (…/<pack>/skills/<skill>); 6. the author in its front matter. Two more rules need every skill and
 * run in the scan: a skill inside another skill's folder takes that skill's origin, and names that
 * share a prefix ("uxr-…") group together. What is left shows as "Other".
 */
export function originOf(file: string, ctx: OriginContext, author: string | undefined, source: string | undefined): Origin | undefined {
  const { root, manifest, submodules } = ctx;
  const folder = path.basename(path.dirname(file));
  const listed = manifest.get(folder);
  if (listed) return listed;
  let dir = path.dirname(path.dirname(file));
  while (dir.startsWith(root) && dir !== root) {
    // A plugin names itself in .claude-plugin/plugin.json, or in a plugin.json at its top.
    for (const plugin of [path.join(dir, ".claude-plugin", "plugin.json"), path.join(dir, "plugin.json")]) {
      if (!fs.existsSync(plugin)) continue;
      try {
        const name = (JSON.parse(fs.readFileSync(plugin, "utf8")) as { name?: unknown }).name;
        if (typeof name === "string" && name) return { label: name, how: "plugin" };
      } catch {
        /* an unreadable plugin.json is skipped */
      }
    }
    const remote = gitRemote(dir);
    if (remote) return { label: remote, url: `https://github.com/${remote}`, how: "submodule" };
    dir = path.dirname(dir);
  }
  const rel = path.relative(root, file).split(path.sep).join("/");
  const sub = submodules.find((m) => rel.startsWith(m.path.replace(/\/$/, "") + "/"));
  if (sub) {
    const r = repoFromUrl(sub.url);
    return { label: r ?? sub.path, ...(r ? { url: `https://github.com/${r}` } : {}), how: "submodule" };
  }
  if (source) return { label: source, url: `https://github.com/${source}`, how: "front-matter" };
  const parts = rel.split("/");
  const at = parts.lastIndexOf("skills");
  // A version folder ("1.2.0") is not a pack name: the folder above it is.
  const isVersion = (p: string | undefined) => !!p && /^v?\d+(?:\.\d+)+$/.test(p);
  const pack = at > 0 ? (isVersion(parts[at - 1]) && at > 1 ? parts[at - 2] : parts[at - 1]) : undefined;
  if (pack && pack !== ".claude") return { label: pack, how: "folder" };
  if (author) return { label: author, how: "author" };
  return undefined;
}

/** The author a Claude Code plugin above the skill names in its plugin.json ("author": {"name": …} or a string). */
export function pluginMaker(file: string, root: string): string | undefined {
  let dir = path.dirname(path.dirname(file));
  while (dir.startsWith(root) && dir !== root) {
    for (const plugin of [path.join(dir, ".claude-plugin", "plugin.json"), path.join(dir, "plugin.json")]) {
      if (!fs.existsSync(plugin)) continue;
      try {
        const a = (JSON.parse(fs.readFileSync(plugin, "utf8")) as { author?: unknown }).author;
        const name = typeof a === "string" ? a : a && typeof a === "object" && typeof (a as { name?: unknown }).name === "string" ? (a as { name: string }).name : "";
        return name.trim() || undefined;
      } catch {
        return undefined;
      }
    }
    dir = path.dirname(dir);
  }
  return undefined;
}

/** The smallest group a shared name prefix makes before it counts as a source. */
export const PREFIX_MIN = 5;

/**
 * The scan-wide rules: a skill nested inside another skill's folder takes that skill's origin; then
 * skills still without one that share a name prefix (the part before the first "-") with at least
 * PREFIX_MIN others group under the prefix; the rest get "Other".
 */
export function finishOrigins(skills: { skill: Skill; file: string }[]): void {
  const byDir = new Map(skills.map((s) => [path.dirname(s.file), s]));
  const parentOf = (s: { file: string }) => {
    let dir = path.dirname(path.dirname(s.file));
    for (let i = 0; i < 4 && dir !== path.dirname(dir); i++, dir = path.dirname(dir)) {
      const p = byDir.get(dir);
      if (p) return p;
    }
    return undefined;
  };
  const nested = new Map<{ skill: Skill; file: string }, { skill: Skill; file: string }>();
  for (const s of skills) {
    const p = !s.skill.origin ? parentOf(s) : undefined;
    if (p) nested.set(s, p);
  }
  const prefix = (n: string) => (n.includes("-") ? n.split("-")[0] : "");
  const open = skills.filter((s) => !s.skill.origin && !nested.has(s));
  const counts = new Map<string, number>();
  for (const s of open) if (prefix(s.skill.name)) counts.set(prefix(s.skill.name), (counts.get(prefix(s.skill.name)) ?? 0) + 1);
  for (const s of open) {
    const p = prefix(s.skill.name);
    s.skill.origin = p && (counts.get(p) ?? 0) >= PREFIX_MIN ? { label: p, how: "prefix" } : { label: "Other", how: "none" };
  }
  // Nested skills last, so they take the parent's final origin (walking up chains of nesting).
  const resolve = (s: { skill: Skill; file: string }, depth = 0): Origin => {
    if (s.skill.origin) return s.skill.origin;
    const p = nested.get(s)!;
    let po = depth < 5 ? resolve(p, depth + 1) : { label: "Other", how: "none" as const };
    // A skill with sub-skills but no source of its own is a pack: it and its sub-skills group under its name.
    if (po.how === "none") po = p.skill.origin = { label: p.skill.name, how: "folder" };
    s.skill.origin = { ...po, how: "parent" };
    return s.skill.origin;
  };
  for (const s of nested.keys()) resolve(s);
}

/** One step of a scan, for showing progress while it runs. */
export type ScanEvent =
  | { type: "start"; total: number; folders: string[] }
  | { type: "skill"; read: number; total: number; name: string; origin: string | null; jobs: number; jobsSoFar: number; problem: boolean };

/** Scans the repo and the configured folders. Pure: returns the result and writes nothing. */
export function scan(root = repoRoot(), now = new Date()): ScanResult {
  const steps = scanSteps(root, now);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** The scan as steps: a start event with how many SKILL.md files there are, then one event per file. */
export function* scanSteps(root = repoRoot(), now = new Date()): Generator<ScanEvent, ScanResult> {
  const config = readConfig(root);
  const home = claudeHome();
  const own = (id: string, label: string, dir: string, depth?: number) =>
    fs.existsSync(dir) ? [{ source: { id, kind: "folder" as const, label, path: pretty(dir), builtIn: true }, dir, depth }] : [];
  const roots: { source: Omit<Source, "skillCount">; dir: string; depth?: number }[] = [
    { source: { id: "repo", kind: "repo", label: "This repo", path: pretty(root), builtIn: true }, dir: root },
    ...config.sources.map((s) => ({
      source: { id: s.id, kind: "folder" as const, label: s.label, path: pretty(s.path), builtIn: false },
      dir: path.resolve(root, s.path),
    })),
    // The skills that load in every repo: the home folder's own, and those of installed plugins.
    ...(home ? own("home", "Your home folder", path.join(home, "skills")) : []),
    ...(home ? own("plugins", "Installed plugins", path.join(home, "plugins"), PLUGIN_DEPTH) : []),
  ];
  const skills: Skill[] = [];
  const problems: ScanResult["problems"] = [];
  const jobMap = new Map<string, Job>();
  const jobIds = new Set<string>();
  const sources: Source[] = [];
  const seenFiles = new Set<string>();
  const manifest = readSourcesManifest(root);
  const found: { skill: Skill; file: string }[] = [];
  const ids = new Set<string>();
  const plan = roots.map((r) => ({ ...r, ...walkSkills(r.dir, r.depth) }));
  const skipped = plan.flatMap((r) => r.skipped.map((k) => ({ path: pretty(k.path), reason: k.reason })));
  const total = plan.reduce((n, r) => n + r.files.length, 0);
  yield { type: "start", total, folders: plan.map((r) => r.source.path) };
  let read = 0;
  for (const { source, dir, files } of plan) {
    const ctx: OriginContext = { root: dir, manifest, submodules: readSubmodules(dir) };
    let count = 0;
    // A plugin folder often holds one skill several times: a copy per version, and the marketplace's own.
    const sameCopy = new Set<string>();
    for (const file of files) {
      read++;
      const real = fs.realpathSync(file);
      if (seenFiles.has(real)) continue;
      seenFiles.add(real);
      const { skill, jobs, author, source: from } = readSkill(file, source.id);
      if (source.id === "plugins") {
        const key = `${skill.name}\n${textOf(file)}`;
        if (sameCopy.has(key)) continue;
        sameCopy.add(key);
      }
      const origin = originOf(file, ctx, author, from);
      if (origin) skill.origin = origin;
      // A plugin's maker is the author its plugin.json names, not the plugin's own name.
      const madeBy = !author && origin?.how === "plugin" ? pluginMaker(file, ctx.root) : undefined;
      if (madeBy) skill.maker = madeBy;
      found.push({ skill, file });
      count++;
      if (skill.problem) problems.push({ path: skill.path, problem: skill.problem });
      // Two skills can share a name (two packs both ship "ux-writing"). The first keeps the name as
      // its id; the others take their folder path, so every skill page shows the right skill.
      if (ids.has(skill.id)) {
        const rel = path.relative(dir, path.dirname(file)).split(path.sep).join("/");
        // Where the skill's origin is known, the id says it ("figma-figma-use"); otherwise its folder path does.
        // Only for the home folder and plugins: a repo skill keeps the id its saved ratings use.
        const named = source.builtIn && source.id !== "repo" && origin && origin.how !== "none" ? jobId(`${origin.label}-${skill.name}`) : "";
        let id = (named && !ids.has(named) ? named : jobId(`${source.id === "repo" ? "" : source.id + "-"}${rel}`)) || skill.id;
        for (let n = 2; ids.has(id); n++) id = `${jobId(rel)}-${n}`;
        skill.id = id;
      }
      ids.add(skill.id);
      skills.push(skill);
      // Two skills meet on one job when their phrases match on the key ("writing release notes" and
      // "write the release notes"), not only on the exact words. The first phrase seen names the job.
      skill.jobIds = [];
      for (const j of jobs) {
        const key = jobKey(j.title);
        const claim: Claim = { skillId: skill.id, quote: j.quote, ...(j.line ? { line: j.line } : {}) };
        const job = jobMap.get(key);
        const id = job?.id ?? uniqueJobId(j.title, jobIds);
        if (!skill.jobIds.includes(id)) skill.jobIds.push(id);
        if (job) job.claims.push(claim);
        else
          jobMap.set(key, {
            id,
            title: j.title,
            category: "",
            uses: 0,
            state: "not-run",
            claims: [claim],
            checks: [],
            sampleInput: "",
            estimate: null,
            result: null,
            pendingRatings: 0,
          });
      }
      yield { type: "skill", read, total, name: skill.name, origin: skill.origin?.label ?? null, jobs: jobs.length, jobsSoFar: jobMap.size, problem: Boolean(skill.problem) };
    }
    sources.push({ ...source, skillCount: count });
  }
  finishOrigins(found);
  for (const { skill } of found) if (skill.maker === "Unknown" && skill.origin && skill.origin.how !== "none" && skill.origin.how !== "prefix") skill.maker = skill.origin.label;
  // A job's category is where its skills came from: one source by name, or how many sources share it.
  const originBy = new Map(found.map(({ skill }) => [skill.id, skill.origin?.label ?? "Other"]));
  for (const job of jobMap.values()) {
    const from = [...new Set(job.claims.map((c) => originBy.get(c.skillId) ?? "Other"))];
    job.category = from.length === 1 ? from[0] : `${from.length} sources`;
  }
  const jobs = [...jobMap.values()].sort((a, b) => b.claims.length - a.claims.length || a.title.localeCompare(b.title));
  return { version: 1, root: pretty(root), scannedAt: now.toISOString(), sources, skills, jobs, problems, skipped };
}

export function writeScan(result: ScanResult, root = repoRoot()): string {
  ensureRerunixDir(root);
  fs.mkdirSync(rerunixDir(root), { recursive: true });
  const file = scanFile(root);
  fs.writeFileSync(file, JSON.stringify(result, null, 2) + "\n");
  for (const skill of result.skills) {
    if (skill.state === "cant-read" || skill.problem) continue;
    try {
      const anatomy = anatomyOfFile(skill.id, resolveSkillPath(skill.path, root));
      writeTests(makeTests(anatomy), root);
    } catch {
      /* unreadable or empty: no pack written */
    }
  }
  return file;
}

export function readScan(root = repoRoot()): ScanResult | null {
  const file = scanFile(root);
  if (!fs.existsSync(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8")) as ScanResult;
    return data.version === 1 ? data : null;
  } catch {
    return null;
  }
}
