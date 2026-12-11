/**
 * The files a skill bundles and which lines point to each. A file is reached when SKILL.md names it (by
 * path, or by its bare name when that name is unique in the folder), when SKILL.md names the folder it
 * sits in, or when a bundled text file that is itself reached names it. A file nothing reaches is one
 * Claude has no reason to open. Fixed rules only; nothing is run.
 */
import fs from "node:fs";
import path from "node:path";

export type BundleKind = "script" | "reference" | "template" | "asset" | "other";

export interface BundledFile {
  path: string;
  kind: BundleKind;
  /** SKILL.md lines that name the file. */
  lines: number[];
  /** Reached only because SKILL.md names its folder ("see references/"). */
  byFolder: boolean;
  /** Reached only through another bundled file, named here. */
  via?: string;
  reached: boolean;
}

const SCRIPT = /\.(?:py|sh|bash|zsh|js|mjs|cjs|ts|rb|pl|php|ps1|go|rs|lua)$/i;
const TEMPLATE = /(?:^|\/)templates?\/|template/i;
const TEXT = /\.(?:md|markdown|txt|ya?ml|json|html|csv|toml)$/i;
const ASSET = /(?:^|\/)assets?\/|\.(?:png|jpe?g|gif|svg|webp|ico|pdf|ttf|otf|woff2?|mp3|mp4|wav|zip)$/i;
/** Files that are part of how a skill is packaged, not what Claude reads. */
export const PACKAGING = /^(?:license(?:\.\w+)?|licence(?:\.\w+)?|readme\.md|changelog\.md|\.gitignore|\.ds_store|package-lock\.json)$/i;

export function kindOf(p: string): BundleKind {
  if (/(?:^|\/)scripts?\//i.test(p) || SCRIPT.test(p)) return "script";
  if (TEMPLATE.test(p)) return "template";
  if (ASSET.test(p)) return "asset";
  if (TEXT.test(p)) return "reference";
  return "other";
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lines (1-based) of a text that name a file: its path, or its bare name when that name is unique. */
function namingLines(text: string, file: string, unique: boolean): number[] {
  const base = path.posix.basename(file);
  const res = [new RegExp(`(?<![\\w-])${esc(file)}(?![\\w-])`)];
  if (unique && base !== file) res.push(new RegExp(`(?<![\\w./-])${esc(base)}(?![\\w-])`));
  const out: number[] = [];
  text.split("\n").forEach((l, i) => {
    if (res.some((re) => re.test(l))) out.push(i + 1);
  });
  return out;
}

/** Every path-like word of a file, resolved against its folder and each folder above it. Folders end in "/". */
function resolvedPaths(text: string, from: string): Set<string> {
  const out = new Set<string>();
  const bases: string[] = [];
  for (let d = path.posix.dirname(from); ; d = path.posix.dirname(d)) {
    bases.push(d);
    if (d === "." || d === "/") break;
  }
  for (const m of text.matchAll(/(?:\.{1,2}\/)*[\w@-][\w.@-]*(?:\/[\w.@-]+)*\/?/g)) {
    const word = m[0];
    if (!word.includes("/") && !/\.\w{1,5}$/.test(word)) continue;
    for (const b of bases) {
      const r = path.posix.normalize(path.posix.join(b, word));
      if (r.startsWith("..")) continue;
      out.add(word.endsWith("/") ? r.replace(/\/?$/, "/") : r);
    }
  }
  return out;
}

/** Every bundled file of a skill (SKILL.md and packaging files left out), with what reaches it. */
export function skillBundle(markdown: string, dir: string, files: string[]): BundledFile[] {
  const list = files.map((f) => f.replace(/^\.\//, "")).filter((f) => f !== "SKILL.md" && !PACKAGING.test(path.posix.basename(f))).sort();
  const counts = new Map<string, number>();
  for (const f of list) counts.set(path.posix.basename(f), (counts.get(path.posix.basename(f)) ?? 0) + 1);
  const unique = (f: string) => counts.get(path.posix.basename(f)) === 1;
  const out = new Map<string, BundledFile>();
  for (const f of list) {
    const lines = namingLines(markdown, f, unique(f));
    const folder = path.posix.dirname(f);
    const byFolder = !lines.length && folder !== "." && new RegExp(`(?<![\\w./-])${esc(folder)}(?:/(?![\\w-])|(?![\\w/-]|\\.\\w))`).test(markdown);
    out.set(f, { path: f, kind: kindOf(f), lines, byFolder, reached: lines.length > 0 || byFolder });
  }
  // A reached text file or script can point on to others: follow, breadth first, so "via" names the
  // nearest file. A path in it may be written from its own folder or from any folder above it, up to the
  // skill's folder ("../references/guide.md", "scripts/check.py" in a nested sub-skill).
  const follow = (p: string) => TEXT.test(p) || SCRIPT.test(p);
  const queue = [...out.values()].filter((b) => b.reached && follow(b.path)).map((b) => b.path);
  while (queue.length) {
    const from = queue.shift()!;
    let text = "";
    try {
      text = fs.readFileSync(path.join(dir, from), "utf8");
    } catch {
      continue;
    }
    const named = resolvedPaths(text, from);
    for (const b of out.values()) {
      if (b.reached || b.path === from) continue;
      // A script imports another without its extension ("../src/render/frames"), or by its folder ("../src/setup" for setup/index.js).
      const asImport = SCRIPT.test(b.path) ? [b.path.replace(SCRIPT, ""), ...(/(?:^|\/)index\.\w+$/.test(b.path) ? [path.posix.dirname(b.path)] : [])] : [];
      const hit = named.has(b.path) || asImport.some((p) => named.has(p)) || [...named].some((n) => n.endsWith("/") && b.path.startsWith(n)) || (unique(b.path) && namingLines(text, b.path, true).length > 0);
      if (hit) {
        b.reached = true;
        b.via = from;
        if (follow(b.path)) queue.push(b.path);
      }
    }
  }
  return [...out.values()];
}
