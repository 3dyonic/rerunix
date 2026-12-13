/**
 * Whether a skill's allowed-tools list fits what the skill does. Claude Code lets Claude use a listed tool
 * without asking while the skill is active, so three things matter: a tool the skill uses that the list
 * leaves out (Claude Code asks each time), a list wider than the skill needs (plain Bash lets every shell
 * command run without asking), and a listed tool nothing in the skill uses. What the skill uses is read from
 * its own words and commands with fixed rules: examples and output templates are left out.
 */
import type { AnatomyRecord } from "./anatomy";
import { partsOf } from "./parts";
import { splitToolList, toolOf } from "./skill-check";

export interface ToolUse {
  tool: string;
  /** Body lines that show the use. */
  lines: number[];
  /** For Bash: the commands as the skill writes them ("git status --short"), or "script" for a bundled script it runs. */
  commands?: string[];
}

export interface ToolFit {
  /** The list as written, or empty when the skill sets none. */
  listed: string[];
  uses: ToolUse[];
  /** Used but not listed: Claude Code asks before each use. Only when the skill sets a list. */
  missing: ToolUse[];
  /** Plain Bash, or Bash(*), while the skill runs only these commands. */
  wideBash?: string[];
  /** Listed tools nothing in the skill uses: Bash with no command, or an MCP tool the skill never names. */
  unused: string[];
  /** Listed tools whose use is not read from the skill's words (Write, Edit, Glob and the like), unless it names them. */
  notChecked: string[];
  /** Bash entries with a pattern that no command of the skill matches. */
  unusedPatterns: string[];
}

const RUNNER = /^(?:npx|npm|pnpm|yarn|bun|bunx|deno|node|python3?|uvx?|pipx?|bash|sh|zsh|git|gh|make|cargo|go|docker|curl|wget|ruby|php|claude|mkdir|cp|mv|rm|cat|ls|cd|cmp|diff|grep|find|jq|sed|awk|open|echo|chmod|touch|tar|unzip|zip|ffmpeg|aws|gcloud|kubectl|terraform|vercel|fly|flyctl|supabase|wrangler|pytest|tsc|eslint|prettier|vitest|jest|playwright)$/;
const SHELL_FENCE = /^(?:bash|sh|shell|zsh|console|terminal)$/i;

/** Claude Code's own tools, as a skill names them outright: `Read`, "the Write tool", "Edit(…)". */
const NAMED_TOOL = /`(Bash|Read|Write|Edit|MultiEdit|Glob|Grep|WebFetch|WebSearch|Task|Agent|TodoWrite|AskUserQuestion|NotebookEdit|Skill)`|\b(Bash|Read|Write|Edit|MultiEdit|Glob|Grep|WebFetch|WebSearch|Task|Agent|TodoWrite|AskUserQuestion|NotebookEdit|Skill)(?: tool\b|\()/g;
/** Code spans that name a command only when they are more than the bare word: these are also plain English. */
const BARE_ENGLISH = /^(?:find|open|make|go|echo|touch|diff|cat|sort|test|cd|ls|zip)$/;
/** "no `python3`, `node`", "never run `git`": a command in a clause that rules it out is not one the skill runs. */
const NEGATION = /\b(?:no|not|never|nor|don't|do not|without|instead of|in place of|rather than)\b/i;
/** A line that hands commands to the person to run themselves: they are not Claude's to allow. */
const USER_RUNS = /\b(?:in (?:your|their) own (?:shell|terminal)|ask (?:the user|them|you) to run|(?:the user|you) (?:can |should |may )?run (?:this|these|it) (?:yourself|themselves))\b/i;
const ruledOut = (before: string) => NEGATION.test(before.slice(Math.max(before.lastIndexOf("."), before.lastIndexOf(";"), before.lastIndexOf(":")) + 1));
/** Tools whose use is read from the skill: commands, and tools named outright. The rest is not checked. */
const CHECKED = (tool: string) => tool === "Bash" || tool.startsWith("mcp__");

/** The command a shell line runs, as written, with a prompt sign and leading variable settings taken off. */
function commandOf(line: string): string | undefined {
  const text = line
    .trim()
    .replace(/^\$\s+/, "")
    .replace(/^(?:[A-Z_][A-Z0-9_]*=\S*\s+)+/, "")
    .replace(/\s+/g, " ");
  const first = text.split(" ")[0]?.replace(/^.*\//, "");
  return first && RUNNER.test(first) ? text : undefined;
}

/** The program a command runs: "git status --short" runs git. */
export const programOf = (command: string) => (command === "script" ? "a bundled script" : command.split(" ")[0].replace(/^.*\//, ""));

/** Whether a Bash entry covers a command: "Bash(git:*)" or "Bash(git add *)" covers "git add x"; plain Bash covers all. */
function covers(entry: string, command: string): boolean {
  const inner = entry.match(/^Bash\((.*)\)$/s)?.[1]?.trim();
  if (inner === undefined) return toolOf(entry) === "Bash";
  if (inner === "*" || inner === "") return true;
  const prefix = inner.replace(/(?::\*|\s\*|\*)$/, "").trim();
  return command === prefix || command.startsWith(prefix + " ") || (/[^\w]$/.test(prefix) && command.startsWith(prefix));
}

export function toolFit(a: AnatomyRecord, markdown: string, frontMatter: Record<string, unknown>): ToolFit {
  const listed = splitToolList(frontMatter["allowed-tools"] ?? frontMatter.allowed_tools);
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const fmEnd = lines[0]?.trim() === "---" ? lines.findIndex((l, i) => i > 0 && l.trim() === "---") + 1 : 0;
  const skip = new Set<number>(a.examples.map((e) => e.n));
  for (const p of partsOf(markdown).filter((p) => p.name === "output" || p.name === "examples"))
    for (const s of p.spans) for (let n = s.start; n <= s.end; n++) skip.add(n);

  const uses = new Map<string, ToolUse>();
  const commandLines = new Map<string, number[]>();
  const record = (tool: string, n: number, command?: string) => {
    if (command) commandLines.set(command, [...(commandLines.get(command) ?? []), n]);
    const u = uses.get(tool) ?? { tool, lines: [] };
    if (!u.lines.includes(n)) u.lines.push(n);
    if (command) u.commands = [...new Set([...(u.commands ?? []), command])];
    uses.set(tool, u);
  };

  // Shell commands in shell code blocks and code spans; bundled scripts the anatomy found run; tools named outright.
  let fence: string | null = null;
  for (let i = fmEnd; i < lines.length; i++) {
    const n = i + 1;
    const f = lines[i].match(/^\s*(```|~~~)\s*([\w-]*)/);
    if (f) {
      fence = fence === null ? f[2] : null;
      continue;
    }
    if (skip.has(n)) continue;
    if (fence !== null) {
      if (SHELL_FENCE.test(fence) || fence === "") {
        const c = commandOf(lines[i]);
        if (c) record("Bash", n, c);
      }
      continue;
    }
    const text = lines[i];
    const userRuns = USER_RUNS.test(text);
    for (const m of text.matchAll(NAMED_TOOL)) record(m[1] ?? m[2], n);
    for (const m of text.matchAll(/\bmcp__[A-Za-z0-9_-]+__[A-Za-z0-9_*-]+/g)) record(m[0], n);
    for (const m of text.matchAll(/`([^`]+)`/g)) {
      if (ruledOut(text.slice(0, m.index))) continue;
      const span = m[1].trim();
      // An MCP tool written by its short name: `audit_html` for mcp__server__audit_html.
      // The same tool can be listed under two server names (added by hand, and from a plugin): the step uses both.
      for (const short of listed.filter((l) => l.startsWith("mcp__") && l.endsWith(`__${span}`))) record(short, n);
      const c = commandOf(span);
      if (c && !userRuns && (c.includes(" ") || !BARE_ENGLISH.test(c))) record("Bash", n, c);
    }
  }
  for (const e of a.lines) {
    if (skip.has(e.n)) continue;
    if (e.scripts.length && !ruledOut(e.text.split(e.scripts[0])[0] ?? "")) record("Bash", e.n, "script");
  }
  for (const u of uses.values()) u.lines.sort((x, y) => x - y);

  const used = [...uses.values()].sort((x, y) => x.tool.localeCompare(y.tool));
  const has = (tool: string) =>
    listed.some((l) => {
      const t = toolOf(l);
      if (t === tool) return true;
      // "mcp__server__*" covers every tool of that server.
      return t.endsWith("*") && tool.startsWith(t.slice(0, -1));
    });
  const bashCmds = uses.get("Bash")?.commands ?? [];
  const bashEntries = listed.filter((l) => toolOf(l) === "Bash");
  // Only commands and MCP tools are checked against the list: what else a skill needs is not read from its words.
  // A bare program name ("use `python` in place of `python3`") names the program, not a command: any entry for it covers it.
  const coveredBare = (c: string) => bashEntries.some((e) => covers(e, c) || programOf(e.replace(/^Bash\(|\)$/g, "")) === c);
  const uncovered = bashCmds.filter((c) => (c === "script" ? !bashEntries.length : c.includes(" ") ? !bashEntries.some((e) => covers(e, c)) : !coveredBare(c)));
  const missing: ToolUse[] = !listed.length
    ? []
    : used.flatMap((u) => {
        if (u.tool === "Bash")
          return uncovered.length ? [{ ...u, commands: uncovered, lines: [...new Set(uncovered.flatMap((c) => commandLines.get(c) ?? []))].sort((x, y) => x - y) }] : [];
        return u.tool.startsWith("mcp__") && !has(u.tool) ? [u] : [];
      });
  const plainBash = bashEntries.some((e) => /^Bash(?:\(\s*\*?\s*\))?$/.test(e.trim()));
  const tools = [...new Set(listed.map(toolOf))];
  const unused = tools.filter((t) => {
    if (t === "Bash") return !uses.has("Bash") && (plainBash || !bashEntries.some((e) => /\(.+\)/.test(e)));
    if (t.startsWith("mcp__")) return t.endsWith("*") ? !used.some((u) => u.tool.startsWith(t.slice(0, -1))) : !uses.has(t);
    return false;
  });
  const notChecked = tools.filter((t) => !CHECKED(t) && !uses.has(t));
  const unusedPatterns = uses.has("Bash") || !plainBash ? bashEntries.filter((e) => /\(.+\)/.test(e) && !/\(\s*\*\s*\)/.test(e) && !bashCmds.some((c) => covers(e, c))) : [];
  return {
    listed,
    uses: used,
    missing,
    wideBash: plainBash && bashCmds.length ? [...new Set(bashCmds.map(programOf))] : undefined,
    unused,
    notChecked,
    unusedPatterns,
  };
}
