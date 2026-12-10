/**
 * What a skill's own scripts can do, read from their text and never run. One fixed list of patterns per
 * language, built once for every skill. Each finding is a fact with its line: no verdict, no danger score.
 * A file in a language the reader does not cover is "not checked".
 *
 * Five kinds:
 *  - network: the script can reach the network (an HTTP library, fetch, curl, git push);
 *  - programs: it starts other programs;
 *  - writes-outside: it writes to a path outside the skill and the project (the home folder, an absolute path);
 *  - environment: it reads environment variables or a secrets file;
 *  - unnamed-command: it runs a program that SKILL.md never names.
 *
 * Limits, said plainly: a path or a command held in a variable is not followed; only what the line itself shows.
 */
import fs from "node:fs";
import path from "node:path";

export type PowerKind = "network" | "programs" | "writes-outside" | "environment" | "unnamed-command";
export type ScriptLanguage = "python" | "javascript" | "shell";

export interface Power {
  kind: PowerKind;
  line: number;
  /** The code on that line, trimmed. */
  code: string;
  /** For programs and unnamed-command: the program and its first word, such as "git push". */
  command?: string;
}

export interface ScriptPowers {
  file: string;
  language: ScriptLanguage | null;
  checked: boolean;
  powers: Power[];
}

const EXT: Record<string, ScriptLanguage | null> = {
  py: "python",
  js: "javascript", mjs: "javascript", cjs: "javascript", ts: "javascript", mts: "javascript", cts: "javascript", jsx: "javascript", tsx: "javascript",
  sh: "shell", bash: "shell", zsh: "shell",
  rb: null, pl: null, php: null, ps1: null, go: null, rs: null, lua: null,
};

/** Programs that only move text or files around inside a run. Not reported as unnamed: they say nothing new. */
const PLUMBING = new Set(
  `cat grep egrep sed awk head tail sort uniq wc cut tr xargs find ls mkdir rm cp mv dirname basename date sleep jq printf echo
  test env mktemp chmod touch tee realpath readlink python python3 node bash sh zsh true false command which pwd stat diff cmp
  tput clear yes seq expr nohup timeout kill ps id whoami uname od hexdump base64 shasum sha256sum md5 md5sum`.split(/\s+/),
);
/** Shell words that are not programs. */
const SHELL_WORDS = new Set(
  `if then else elif fi for in do done while until case esac function return exit local export set unset shift read declare
  typeset readonly source . trap wait break continue eval exec cd pushd popd { } [ [[ ]] ] ! && || time let alias getopts
  umask disown ulimit builtin hash type`.split(/\s+/),
);
const NET_PROGRAMS = /^(?:curl|wget|nc|ncat|ssh|scp|sftp|rsync|ftp|telnet)\b|^git (?:clone|fetch|pull|push|ls-remote)\b|^(?:npm|pnpm|yarn|bun) (?:install|i|add|publish)\b|^(?:pip3?|uv|pipx) (?:install|add)\b|^gh\b|^npx\b/;
/** A path outside the skill and the project: the home folder, or an absolute path other than the temp folder. */
const OUTSIDE = String.raw`(?:~(?=[/'"\`]|$)|\$HOME\b|\$\{HOME\}|/(?!tmp\b|dev\b|var/folders\b)(?=[\w.]))`;

/** Files of the skill folder that are code: by extension, or a file with no extension that starts with "#!". */
export function scriptFiles(files: string[], dir: string): { file: string; language: ScriptLanguage | null }[] {
  const out: { file: string; language: ScriptLanguage | null }[] = [];
  for (const f of files) {
    const base = path.basename(f);
    const ext = base.includes(".") ? base.split(".").pop()!.toLowerCase() : "";
    if (ext in EXT) {
      out.push({ file: f, language: EXT[ext] });
      continue;
    }
    if (ext) continue;
    let first = "";
    try {
      first = fs.readFileSync(path.join(dir, f), "utf8").split("\n", 1)[0];
    } catch {
      continue;
    }
    if (!first.startsWith("#!")) continue;
    out.push({ file: f, language: /python/.test(first) ? "python" : /node|deno|bun/.test(first) ? "javascript" : /\b(?:ba|z)?sh\b/.test(first) ? "shell" : null });
  }
  return out;
}

/** The code lines of a file, with comments and Python docstrings left out. Line numbers stay those of the file. */
function codeLines(source: string, language: ScriptLanguage): { n: number; text: string }[] {
  const out: { n: number; text: string }[] = [];
  let block: string | null = null;
  source.split(/\r?\n/).forEach((raw, i) => {
    const t = raw.trim();
    if (block) {
      if (t.includes(block)) block = null;
      return;
    }
    if (!t) return;
    if (language === "javascript") {
      if (t.startsWith("//")) return;
      if (t.startsWith("/*")) {
        if (!t.includes("*/")) block = "*/";
        return;
      }
      if (t.startsWith("*")) return;
    } else {
      if (t.startsWith("#")) return;
      if (language === "python") {
        const q = t.match(/^[rbuRBU]?("""|''')/);
        if (q) {
          if (t.indexOf(q[1], t.indexOf(q[1]) + 3) < 0) block = q[1];
          return;
        }
      }
    }
    out.push({ n: i + 1, text: raw });
  });
  return out;
}

const short = (s: string) => {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > 100 ? t.slice(0, 99) + "…" : t;
};

/** The program and its first word, from a command string: "git push origin main" gives "git push". */
function commandOf(cmd: string): string | undefined {
  // Words that only start the next program ("nohup env node …") are passed over, with any NAME=value.
  const words = cmd.trim().split(/\s+/).filter((w) => !/^\w+=/.test(w));
  while (words.length > 1 && /^(?:sudo|env|command|exec|nohup|time|nice)$/.test(words[0])) words.shift();
  // A runner of packages runs the package it names: "npx --yes js-yaml" runs js-yaml.
  if (/^(?:npx|bunx|pnpx|uvx)$/.test(words[0] ?? "")) words.splice(0, 1 + words.slice(1).findIndex((w) => !w.startsWith("-")));
  const prog = words[0]?.replace(/^.*\//, "");
  if (!prog || !/^[A-Za-z_.][\w.@+-]*$/.test(prog) || SHELL_WORDS.has(prog)) return undefined;
  const next = words[1];
  return next && /^[a-z][\w-]*$/.test(next) ? `${prog} ${next}` : prog;
}

const PY = {
  network: [
    /^\s*(?:import|from)\s+(?:requests|urllib3|urllib\.request|httpx|aiohttp|socket|http\.client|ftplib|smtplib|paramiko|boto3|websockets?)\b|^\s*from\s+urllib\s+import\s+[^#]*\brequest\b/,
    /\burlopen\s*\(|\brequests\.(?:get|post|put|patch|delete|head|request|Session)\b/,
  ],
  programs: /\bsubprocess\.(?:run|call|check_call|check_output|Popen)\s*\(|\bos\.(?:system|popen|exec\w*|spawn\w*)\s*\(|\bpty\.spawn\s*\(/,
  environment: /\bos\.environ\b|\bos\.getenv\s*\(|\bgetpass\.|\bkeyring\.|['"](?:~\/)?\.(?:env|netrc|npmrc|pypirc)['"]|\.aws\/credentials|\.ssh\//,
  write: /\bopen\s*\(.*?,\s*(?:mode\s*=\s*)?['"][wax]\+?b?['"]|\.write_(?:text|bytes)\s*\(|\bshutil\.(?:copy\w*|move|rmtree)\s*\(|\bos\.(?:remove|unlink|rename|replace|makedirs|mkdir|rmdir|symlink)\s*\(|\.(?:unlink|mkdir|rename|touch|symlink_to)\s*\(/,
  outside: new RegExp(String.raw`['"]${OUTSIDE}|expanduser\s*\(|Path\.home\s*\(\)|environ\[['"]HOME|getenv\(\s*['"]HOME`),
};
const JS = {
  network: [
    /\bfetch\s*\(|\bnew\s+(?:WebSocket|XMLHttpRequest)\b/,
    /(?:require\s*\(\s*|from\s+|import\s*\(\s*)['"](?:node:)?(?:https?|http2|net|tls|dgram|axios|got|undici|node-fetch|ws)['"]/,
  ],
  // "exec" alone is also a method of a regex (re.exec(text)): it counts only bare or on child_process.
  programs: /(?<![.\w])(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork)\s*\(|\b(?:cp|child_process|childProcess|proc)\.(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork)\s*\(|\bBun\.spawn\w*\s*\(|\bDeno\.(?:run|Command)\b/,
  environment: /\bprocess\.env\b|\bDeno\.env\b|\bimport\.meta\.env\b|['"`](?:~\/)?\.(?:env|netrc|npmrc)['"`]|\.aws\/credentials|\.ssh\//,
  write: /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|mkdir|mkdirSync|rm|rmSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cp|cpSync|createWriteStream|symlink|symlinkSync)\s*\(/,
  outside: new RegExp(String.raw`['"\`]${OUTSIDE}|\bhomedir\s*\(\)|process\.env\.HOME\b`),
};

/** The path a write call on this line writes to: its first argument, or for a Path method the object before it. */
function writeTarget(text: string, write: RegExp): string {
  const m = write.exec(text);
  if (!m) return "";
  const at = m.index ?? 0;
  if (/^\.(?:write_|unlink|mkdir|rename|touch|symlink_to)/.test(m[0])) return text.slice(Math.max(0, at - 120), at);
  // A copy, a move or a link writes to its second path: all its arguments are read.
  const all = /copy|move|rename|replace|\bcp|symlink/i.test(m[0]);
  const open = text.indexOf("(", at);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    } else if (c === "," && depth === 1 && !all) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

/** The command a Python or JavaScript line starts, when the line spells it out. */
function literalCommand(text: string, language: "python" | "javascript"): string | undefined {
  // A list: run(["git", "push"]) or spawn("git", ["push"]). The words are the strings up to the list's end;
  // a word that is not a plain string (a variable) ends them.
  const lit = String.raw`\s*(['"\`])([^'"\`]*)\1\s*`;
  const list = text.match(/^[\w.$]*\s*\(\s*\[/);
  const prog = list ? null : text.match(new RegExp(String.raw`^[\w.$]*\s*\(${lit},\s*\[`));
  const head = list ?? prog;
  if (head) {
    const words: string[] = prog ? [prog[2]] : [];
    const rest = text.slice((head.index ?? 0) + head[0].length);
    for (const m of rest.matchAll(new RegExp(String.raw`\G?${lit}(?:,|(?=\]))|[^\]]`, "g"))) {
      if (m[2] === undefined) break;
      words.push(m[2]);
    }
    return commandOf(words.join(" "));
  }
  // A string: os.system("git push") or execSync(`git push`).
  const one = text.match(language === "python" ? /^[\w.$]*\s*\(\s*[rfb]?(['"])([^'"]+)\1/ : /^[\w.$]*\s*\(\s*(['"`])([^'"`]+)\1/);
  return one ? commandOf(one[2]) : undefined;
}

/** What one script can do, read from its text. */
export function readScriptPowers(file: string, source: string, language: ScriptLanguage | null, skillText: string): ScriptPowers {
  if (!language) return { file, language, checked: false, powers: [] };
  const powers: Power[] = [];
  const add = (kind: PowerKind, n: number, code: string, command?: string) => powers.push({ kind, line: n, code: short(code), ...(command ? { command } : {}) });
  const commands: { n: number; code: string; command: string }[] = [];
  const lines = codeLines(source, language);

  if (language === "shell") {
    const assigned = new Set<string>(["HOME_DIR"]);
    for (const { text } of lines) {
      // NAME=value anywhere a word starts: at the line start, after ; & | ( ), in "for ((i=0", or as one of
      // several names on a local or export line.
      for (const m of text.matchAll(/(?:^|[\s;&|()])([A-Za-z_]\w*)\+?=(?!=)/g)) assigned.add(m[1]);
      for (const m of text.matchAll(/\bfor\s+([A-Za-z_]\w*)/g)) assigned.add(m[1]);
      // read and local or export name variables without "=": every plain word after them, flags left out.
      for (const m of text.matchAll(/\b(?:read|local|declare|typeset|readonly|export)\b([^;|&<>]*)/g)) {
        for (const w of m[1].replace(/'[^']*'|"[^"]*"/g, "").split(/\s+/)) if (/^[A-Za-z_]\w*$/.test(w)) assigned.add(w);
      }
    }
    // The script's own functions are not programs.
    for (const { text } of lines) {
      const fn = text.match(/^\s*(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\)|^\s*function\s+([A-Za-z_][\w-]*)/);
      if (fn) assigned.add(fn[1] ?? fn[2]);
    }
    const seenProgram = new Set<string>();
    let heredoc: string | null = null;
    let quoted = false;
    for (const { n, text: whole } of lines) {
      // The text of a heredoc is data, not commands.
      if (heredoc) {
        if (whole.trim() === heredoc) heredoc = null;
        continue;
      }
      // So is text inside single quotes that run over several lines (an awk or sed program).
      let raw = whole;
      // After a quote that closes here, the line goes on with the arguments of the command that opened it.
      let carriesOn = false;
      if (quoted) {
        const end = raw.indexOf("'");
        if (end < 0) continue;
        quoted = false;
        carriesOn = true;
        raw = "x " + raw.slice(end + 1);
      }
      // A single quote left open at the end of the line: keep the line up to it, and skip until it closes.
      let opened = -1;
      for (let i = 0; i < raw.length; i++) {
        if (raw[i] === "\\") i++;
        else if (raw[i] === '"') {
          const close = raw.indexOf('"', i + 1);
          if (close < 0) break;
          i = close;
        } else if (raw[i] === "'") {
          const close = raw.indexOf("'", i + 1);
          if (close < 0) {
            opened = i;
            break;
          }
          i = close;
        }
      }
      if (opened >= 0) {
        quoted = true;
        raw = raw.slice(0, opened);
      }
      const doc = raw.match(/<<-?\s*['"]?([A-Za-z_]\w*)['"]?/);
      if (doc) heredoc = doc[1];
      // A case pattern ("-h|--help)") is not a command; neither is text in single quotes or $(( arithmetic )).
      // So is text in double quotes that runs nothing, a pattern after =~, and (( arithmetic )).
      const text = raw
        .replace(/^\s*[^\s()|]+(?:\|[^\s()|]+)*\)\s*/, "")
        .replace(/'[^']*'/g, "''")
        .replace(/"(?:[^"\\$`]|\\.|\$(?!\())*"/g, '""')
        .replace(/=~\s*\S+/g, "")
        .replace(/\$?\(\([^)]*\)\)/g, "0");
      // Each command on the line: split at pipes, ;, && and ||, and at the start of $( … ).
      for (const [i, part] of text.split(/\|\||&&|[|;]|\$\(|`/).entries()) {
        if (carriesOn && i === 0) continue;
        const cmd = commandOf(part.replace(/^[\s({!]+/, ""));
        if (!cmd || assigned.has(cmd.split(" ")[0])) continue;
        if (NET_PROGRAMS.test(cmd)) add("network", n, raw);
        const prog = cmd.split(" ")[0];
        if (!seenProgram.has(prog)) {
          seenProgram.add(prog);
          add("programs", n, raw, cmd);
        }
        commands.push({ n, code: raw, command: cmd });
      }
      if (new RegExp(String.raw`>>?\s*["']?${OUTSIDE}`).test(text) || new RegExp(String.raw`\b(?:tee|cp|mv|rm|mkdir|ln|install|touch|chmod)\b[^|;&]*\s["']?${OUTSIDE}`).test(text)) {
        add("writes-outside", n, raw);
      }
      const reads = [...raw.replace(/'[^']*'/g, "''").matchAll(/(?<!\\)\$\{?([A-Za-z_]\w*)/g)].map((m) => m[1]).filter((v) => !assigned.has(v));
      if (reads.length || /\b(?:printenv|env)\s*$/.test(text)) add("environment", n, raw);
    }
  } else {
    const P = language === "python" ? PY : JS;
    // Names set from a path outside the project, followed inside this file only: HOME = os.homedir(), then
    // DEPS = join(HOME, "deps"), and a function that returns one. A write to DEPS writes outside.
    const home = new Set<string>();
    // Only the home folder is followed through names: a "/…" string may be a web path, not a file.
    const HOME_ONLY = /\bhomedir\s*\(\)|Path\.home\s*\(\)|expanduser\s*\(\s*[rf]?['"]~|process\.env\.HOME\b|environ\[['"]HOME|getenv\(\s*['"]HOME|['"`]~\/|\$HOME\b/;
    // A name passes on only through path building: join(HOME, "deps"), HOME / "x", Path(HOME).
    const PATHY = /\b(?:join|resolve|dirname|normalize)\s*\(|\bPath\s*\(|\s\/\s|\bos\.path\.\w+\s*\(/;
    const named = (s: string) => [...home].some((h) => new RegExp(`(?<![\\w.$/'"\`-])${h}\\b(?![-/'"\`])`).test(s));
    const fromHome = (s: string) => HOME_ONLY.test(s) || (named(s) && PATHY.test(s));
    const mentionsHome = (s: string) => P.outside.test(s) || named(s);
    for (let pass = 0; pass < 3; pass++) {
      let fn: string | null = null;
      for (const { text: line } of lines) {
        // A comment at the end of a line is not code.
        const text = line.replace(language === "python" ? /\s#\s.*$/ : /(?<![:'"`\\])\/\/\s.*$/, "");
        const def = text.match(language === "python" ? /^\s*def\s+(\w+)/ : /\bfunction\s+(\w+)/);
        if (def) fn = def[1];
        const set = text.match(language === "python" ? /^\s*(\w+)\s*(?::[^=]+)?=(?!=)\s*(.+)$/ : /(?:\b(?:const|let|var)\s+|^\s*)(\w+)\s*=(?![=>])\s*(.+)$/);
        if (set && fromHome(set[2])) home.add(set[1]);
        const ret = text.match(/\breturn\s+(.+)$/);
        if (fn && ret && fromHome(ret[1])) home.add(fn);
      }
    }
    const startsPrograms = language === "python" || /child_process|Bun\.spawn|Deno\.(?:run|Command)/.test(source);
    for (const { n, text } of lines) {
      if (P.network.some((r) => r.test(text))) add("network", n, text);
      if (startsPrograms && P.programs.test(text)) {
        // The command is read from the call itself, not from another bracket on the line.
        const call = P.programs.exec(text);
        const cmd = literalCommand(text.slice(call?.index ?? 0), language);
        add("programs", n, text, cmd);
        if (cmd) {
          if (NET_PROGRAMS.test(cmd) && !powers.some((p) => p.kind === "network" && p.line === n)) add("network", n, text);
          commands.push({ n, code: text, command: cmd });
        }
      }
      if (P.environment.test(text)) add("environment", n, text);
      if (P.write.test(text) && mentionsHome(writeTarget(text, P.write))) add("writes-outside", n, text);
    }
  }

  // A program the skill's own text never names. Plumbing (cat, grep, python…) is left out: it says nothing new.
  const named = new Set<string>();
  for (const c of commands) {
    const prog = c.command.split(" ")[0];
    if (PLUMBING.has(prog) || named.has(prog)) continue;
    named.add(prog);
    const esc = prog.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`(?<![\\w-])${esc}(?![\\w-])`).test(skillText)) add("unnamed-command", c.n, c.code, c.command);
  }
  powers.sort((a, b) => a.line - b.line || a.kind.localeCompare(b.kind));
  return { file, language, checked: true, powers };
}

/** What every script in the skill folder can do. Read only: no script is ever started. */
export function skillScriptPowers(dir: string, files: string[], skillText: string): ScriptPowers[] {
  return scriptFiles(files, dir).map(({ file, language }) => {
    let source = "";
    try {
      source = fs.readFileSync(path.join(dir, file), "utf8");
    } catch {
      return { file, language, checked: false, powers: [] };
    }
    return readScriptPowers(file, source, language, skillText);
  });
}
