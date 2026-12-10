/**
 * Folder shape gate: fixed rules on front matter and named files. Fails stop the check;
 * other findings are reported only.
 */
import fs from "node:fs";
import path from "node:path";
import { frontMatter } from "./scan";
import { skillFolderFiles } from "./anatomy";

const HOUSE_SECTIONS = ["why", "when", "input", "run", "done"] as const;

export interface ShapeFail {
  kind: "yaml" | "name" | "missing-file";
  message: string;
  path?: string;
}

export interface ShapeReport {
  useWhen?: string;
  /** Words in the front matter description. Reported, never failed. */
  descriptionWords?: number;
  /** A heading says why the skill exists. */
  saysWhy?: boolean;
  /** Where the skill says when it fires: its description, a heading, or nowhere. */
  saysWhen?: "description" | "section" | "no";
  missingSections: string[];
  tools: string[];
  innerChecks: { kind: string; path: string }[];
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

const toolList =(data: Record<string, unknown>): string[] => {
  const raw = data.tools ?? data["allowed-tools"] ?? data.allowed_tools;
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
  if (typeof raw === "string") return raw.split(/[,;\s]+/).map((t) => t.trim()).filter(Boolean);
  return [];
};

/**
 * Headings that say why the skill exists or when it fires, as a fixed list. A topic heading
 * such as "Why repositories fail" or "When to use surveys" is about the subject, not the skill.
 */
const WHY_HEADINGS = /^(why|purpose|why (this|the|use this) skill( exists)?|why (this|it) exists|why use (this|it))$/;
const WHEN_HEADINGS = /^(when|use when|when to use|when to use (it|this|this skill)|when to (apply|activate)( (it|this skill))?|when this skill (applies|triggers|fires)|triggers)$/;

const sectionIds = (body: string): Set<string> => {
  const out = new Set<string>();
  for (const line of body.split("\n")) {
    const m = line.match(/^#{1,6}\s+(.+)/);
    if (!m) continue;
    const h = m[1].trim().toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, " ");
    if (WHY_HEADINGS.test(h)) out.add("why");
    if (WHEN_HEADINGS.test(h)) out.add("when");
    if (h.includes("input") || h.includes("what you need") || h.includes("prerequisite")) out.add("input");
    if (/^(run|steps|workflow|process|instructions|how to use)$/.test(h) || h.includes("how to")) out.add("run");
    if (h.includes("done") || h.includes("quality bar") || h.includes("success criteria") || h.includes("acceptance")) out.add("done");
  }
  return out;
};

const namedPaths = (body: string): string[] => {
  const out: string[] = [];
  const re = /`([^`\n]+)`|\(([^)\n]+\.(?:md|mdx|json|ya?ml|mjs|cjs|js|ts|py|sh))\)/gi;
  for (const m of body.matchAll(re)) {
    const p = (m[1] ?? m[2] ?? "").trim();
    if (p.includes("/") || /\.[a-z0-9]+$/i.test(p)) out.push(p.replace(/^\.\//, ""));
  }
  return [...new Set(out)];
};

const innerShipped = (dir: string): { kind: string; path: string }[] => {
  const out: { kind: string; path: string }[] = [];
  const walk = (d: string, rel: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name === "node_modules" || e.name === ".git") continue;
        walk(full, r);
        continue;
      }
      const low = e.name.toLowerCase();
      if (low.includes("eval") && low.endsWith(".json")) out.push({ kind: "evals file", path: r });
      else if (low.endsWith(".schema.json")) out.push({ kind: "json schema", path: r });
      else if (low === "fixtures.json" || low.startsWith("fixture")) out.push({ kind: "fixtures", path: r });
    }
  };
  walk(dir, "");
  return out;
};

export function checkSkill(skillId: string, skillMdPath: string): ShapeResult {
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
    parsed = { data: {}, content: raw };
  }
  const data = parsed.data;
  const name = typeof data.name === "string" ? data.name.trim() : "";
  if (name && name !== folder) fails.push({ kind: "name", message: `Front matter name "${name}" does not match folder "${folder}".` });
  if (!name) fails.push({ kind: "name", message: "Front matter has no name." });

  const description = typeof data.description === "string" ? data.description.trim() : "";
  const useWhen = findUseWhen(description);
  if (useWhen) report.useWhen = useWhen;
  report.descriptionWords = description ? description.split(/\s+/).length : 0;

  report.tools = toolList(data);
  const have = sectionIds(parsed.content);
  for (const s of HOUSE_SECTIONS) if (!have.has(s)) report.missingSections.push(s);
  report.saysWhy = have.has("why");
  report.saysWhen = useWhen ? "description" : have.has("when") ? "section" : "no";

  const dir = path.dirname(skillMdPath);
  const files = new Set(skillFolderFiles(dir).map((f) => f.replace(/^\.\//, "")));
  for (const rel of namedPaths(parsed.content)) {
    const base = path.basename(rel);
    if (!files.has(rel) && !files.has(base) && !fs.existsSync(path.join(dir, rel)) && !fs.existsSync(path.join(dir, base))) {
      fails.push({ kind: "missing-file", message: `Named file is missing: ${rel}`, path: rel });
    }
  }

  report.innerChecks = innerShipped(dir);
  return { skillId, path: skillMdPath, fails, report };
}