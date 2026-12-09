#!/usr/bin/env node
// Rerunix session census (Phase 2, step 1).
// Reads your Claude Code session logs and prints COUNTS ONLY.
// It never prints a prompt, a reply, a command, a file path or a session id.
// It prints field names, line types, tool names and skill names.
// Use --hide-names to replace skill names, slash commands and MCP tool names with numbers.
// It reads only. It writes nothing and uses no network.
//
// Run:   node session-census.mjs > census.txt
// Flags: --last 20      how many of your most recent sessions (default 20)
//        --dir <path>   where the logs are (default ~/.claude/projects)
//        --hide-names   do not print skill, slash command or MCP tool names

import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { homedir } from 'node:os';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
};
const LAST = Number(flag('--last', 20));
const DIR = flag('--dir', join(homedir(), '.claude', 'projects'));
const HIDE = args.includes('--hide-names');

if (!existsSync(DIR)) {
  console.log(`No folder at ${DIR}. Nothing read.`);
  process.exit(1);
}

// ---- find files -----------------------------------------------------------
function walk(dir, out = []) {
  let names;
  try { names = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of names) {
    const p = join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else if (d.isFile() && d.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}
const all = walk(DIR);
const isSub = (p) => basename(p).startsWith('agent-') || p.includes(`${join('x', 'subagents', 'x').slice(1, -1)}`);
const mains = all.filter((p) => !isSub(p))
  .map((p) => ({ p, m: statSync(p).mtimeMs }))
  .sort((a, b) => b.m - a.m)
  .slice(0, LAST);
// subagent files that belong to a picked session: <project>/<sessionId>/subagents/agent-*.jsonl
const subsFor = (mainPath) => {
  const id = basename(mainPath, '.jsonl');
  const prefix = join(dirname(mainPath), id) + '/';
  return all.filter((p) => isSub(p) && p.startsWith(prefix));
};

// ---- counters -------------------------------------------------------------
const C = {};
const bump = (group, key, n = 1) => {
  const k = String(key);
  (C[group] ??= {})[k] = (C[group][k] ?? 0) + n;
};
const hidden = new Map();
const name = (kind, v) => {
  if (!HIDE) return String(v);
  const k = `${kind}:${v}`;
  if (!hidden.has(k)) hidden.set(k, `${kind}-${[...hidden.keys()].filter((x) => x.startsWith(kind + ':')).length + 1}`);
  return hidden.get(k);
};
const toolName = (n) => (String(n).startsWith('mcp__') ? name('mcp-tool', n) : String(n));
const keysOf = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o) : []);

const perSession = [];
let badLines = 0;
let oldest = null, newest = null;

function readFile(path, where, s) {
  let text;
  try { text = readFileSync(path, 'utf8'); } catch { bump('files', 'could not read'); return; }
  bump('files', where);
  const pending = new Map(); // tool_use id -> tool name, to name the results
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    let o;
    try { o = JSON.parse(raw); } catch { badLines++; continue; }
    s.lines++;
    const t = o.type ?? '(no type)';
    bump(`line types (${where})`, t);
    for (const k of keysOf(o)) bump(`fields on "${t}" lines`, k);
    if (o.subtype) bump('subtype', `${t} / ${o.subtype}`);
    if (o.version) bump('Claude Code version', o.version);
    if (o.entrypoint) bump('entrypoint', o.entrypoint);
    if (o.isSidechain === true) bump('flags', 'isSidechain true');
    if (o.isMeta === true) bump('flags', 'isMeta true');
    if (o.isCompactSummary === true) { bump('flags', 'isCompactSummary true'); s.compactions++; }
    if (o.isVisibleInTranscriptOnly === true) bump('flags', 'isVisibleInTranscriptOnly true');
    if (o.isApiErrorMessage === true) bump('flags', 'isApiErrorMessage true');
    if (o.compactMetadata) {
      for (const k of keysOf(o.compactMetadata)) bump('compactMetadata fields', k);
      if (o.compactMetadata.trigger) bump('compaction trigger', o.compactMetadata.trigger);
    }
    if (o.toolUseResult !== undefined) {
      bump('flags', 'has toolUseResult');
      for (const k of keysOf(o.toolUseResult)) bump('toolUseResult fields', k);
    }
    if (typeof o.timestamp === 'string') {
      const d = o.timestamp.slice(0, 10);
      if (!oldest || d < oldest) oldest = d;
      if (!newest || d > newest) newest = d;
    }

    if (t === 'attachment') {
      const a = o.attachment ?? {};
      bump('attachment types', a.type ?? '(no type)');
      for (const k of keysOf(a)) bump(`fields on attachment "${a.type}"`, k);
      if (a.type === 'skill_listing') {
        s.listed = Math.max(s.listed, Number(a.skillCount ?? (a.names?.length ?? 0)));
        for (const n of a.names ?? []) bump('skills listed (sessions x listings)', name('skill', n));
      }
      if (a.type === 'invoked_skills') {
        for (const k of keysOf(a)) bump('invoked_skills fields', k);
        const list = Array.isArray(a.skills) ? a.skills : [];
        for (const sk of list) {
          for (const k of keysOf(sk)) bump('invoked_skills item fields', k);
          const n = typeof sk === 'string' ? sk : (sk?.name ?? sk?.skill);
          if (n) bump('skills put back after compaction', name('skill', n));
        }
      }
    }

    const msg = o.message;
    if (msg && typeof msg === 'object') {
      if (t === 'assistant' && msg.model) bump('model', msg.model);
      if (msg.stop_reason) bump('stop_reason', msg.stop_reason);
      const content = msg.content;
      if (typeof content === 'string') {
        bump(`content shape on "${t}"`, 'text string');
        scanText(content, t, s);
      } else if (Array.isArray(content)) {
        bump(`content shape on "${t}"`, 'list of blocks');
        for (const b of content) {
          const bt = b?.type ?? '(no type)';
          bump(`block types on "${t}"`, bt);
          if (bt === 'tool_use') {
            const tn = toolName(b.name);
            bump(`tool calls (${where})`, tn);
            if (b.id) pending.set(b.id, tn);
            for (const k of keysOf(b.input)) bump('tool input fields', `${tn}.${k}`);
            if (b.name === 'Skill') {
              s.skillCalls++;
              const sk = b.input?.skill ?? b.input?.command ?? b.input?.name;
              bump(`skills loaded by Claude (${where})`, sk ? name('skill', sk) : '(skill name not found)');
            }
            if (b.name === 'Bash') s.bash++;
            if (b.name === 'Edit' || b.name === 'Write' || b.name === 'MultiEdit' || b.name === 'NotebookEdit') s.edits++;
            if (b.name === 'Task' || b.name === 'Agent') s.agentCalls++;
          }
          if (bt === 'tool_result') {
            const tn = pending.get(b.tool_use_id) ?? '(call not found)';
            bump('tool results', tn);
            if (b.is_error === true) bump('tool results that are errors', tn);
            for (const k of keysOf(b)) bump('tool_result fields', k);
            bump('tool_result content shape', typeof b.content === 'string' ? 'text string' : Array.isArray(b.content) ? 'list of blocks' : typeof b.content);
          }
          if (bt === 'text' && typeof b.text === 'string') scanText(b.text, t, s);
        }
      }
    }
  }
}

// Looks for markers only. Never keeps or prints the text.
function scanText(text, t, s) {
  if (t !== 'user') return;
  const m = text.match(/<command-name>\s*([^<\s]+)\s*<\/command-name>/);
  if (m) {
    s.slash++;
    bump('slash commands typed by you', name('slash', m[1]));
  }
  if (text.includes('<command-message>')) bump('markers in user text', '<command-message>');
  if (text.includes('<command-args>')) bump('markers in user text', '<command-args>');
  if (text.includes('<local-command-stdout>')) bump('markers in user text', '<local-command-stdout>');
  if (text.includes('[Request interrupted')) bump('markers in user text', 'request interrupted');
  if (text.includes('<system-reminder>')) bump('markers in user text', '<system-reminder>');
}

// ---- read -----------------------------------------------------------------
for (const { p } of mains) {
  const s = { lines: 0, skillCalls: 0, slash: 0, bash: 0, edits: 0, agentCalls: 0, compactions: 0, listed: 0, subFiles: 0 };
  readFile(p, 'main', s);
  for (const sp of subsFor(p)) {
    s.subFiles++;
    readFile(sp, 'subagent', s);
    const meta = sp.replace(/\.jsonl$/, '.meta.json');
    if (existsSync(meta)) {
      bump('files', 'subagent meta.json');
      try { for (const k of keysOf(JSON.parse(readFileSync(meta, 'utf8')))) bump('subagent meta fields', k); } catch { bump('files', 'meta.json not readable'); }
    }
  }
  perSession.push(s);
}

// ---- print ----------------------------------------------------------------
const out = [];
out.push('Rerunix session census. Counts only: no prompts, replies, commands, paths or session ids.');
out.push(`Sessions read: ${mains.length} of ${all.filter((p) => !isSub(p)).length} found (most recent first). Dates: ${oldest ?? '?'} to ${newest ?? '?'}.`);
out.push(`Lines that are not JSON: ${badLines}. Names hidden: ${HIDE ? 'yes' : 'no'}.`);
out.push('');
out.push('THE FIVE ANSWERS');
const sum = (k) => perSession.reduce((a, s) => a + s[k], 0);
const withAny = (f) => perSession.filter(f).length;
out.push(`1. Skill loads by Claude (tool call "Skill"): ${sum('skillCalls')} calls in ${withAny((s) => s.skillCalls > 0)} of ${perSession.length} sessions.`);
out.push(`2. Skill loads typed by you (slash command marker): ${sum('slash')} in ${withAny((s) => s.slash > 0)} sessions. Includes non-skill commands; see the name list.`);
out.push(`3. Commands and edits: Bash ${sum('bash')}, Edit/Write ${sum('edits')}.`);
out.push(`4. Compactions: ${sum('compactions')} in ${withAny((s) => s.compactions > 0)} sessions.`);
out.push(`5. Subagents: ${sum('subFiles')} subagent files in ${withAny((s) => s.subFiles > 0)} sessions; ${sum('agentCalls')} Task/Agent calls.`);
out.push('');
out.push('PER SESSION (numbered, newest first; no ids)');
out.push('  #  lines  listed  Skill  slash  Bash  edits  compact  subfiles');
perSession.forEach((s, i) => {
  out.push('  ' + [i + 1, s.lines, s.listed, s.skillCalls, s.slash, s.bash, s.edits, s.compactions, s.subFiles].map((v, j) => String(v).padStart([2, 6, 7, 6, 6, 5, 6, 8, 9][j])).join(''));
});
out.push('');
for (const group of Object.keys(C).sort()) {
  out.push(group.toUpperCase());
  const rows = Object.entries(C[group]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [k, v] of rows) out.push(`  ${String(v).padStart(7)}  ${k}`);
  out.push('');
}
console.log(out.join('\n'));
