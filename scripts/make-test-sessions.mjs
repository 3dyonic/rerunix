#!/usr/bin/env node
// Writes the made-up session logs in test/fixtures/sessions.
// The shapes (line types, field names, tool names) are copied from the session census.
// No real text: every prompt and reply is filler with the marked word below, so a test can prove
// the word never reaches the store or the output.
//
// Run: node scripts/make-test-sessions.mjs

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SECRET = "ZEBRA-SECRET-7731";
// Replies are read, so they carry their own mark: a test can prove a reply is kept only as a reply.
export const REPLY_MARK = "OKAPI-REPLY-4402";
export const REPO = "/fixture/repo";
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures", "sessions");

function session(id, { cwd = REPO, day = "2026-12-01", agent } = {}) {
  const rows = [];
  let n = 0;
  let last = null;
  let tool = 0;
  const stamp = () => `${day}T10:${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}.000Z`;
  const base = (type) => {
    n += 1;
    const uuid = `${id}-u${n}`;
    const row = {
      type, uuid, parentUuid: last, sessionId: id, timestamp: stamp(), cwd, gitBranch: "main",
      isSidechain: Boolean(agent), version: "2.1.330", entrypoint: "claude-desktop", userType: "external",
      ...(agent ? { agentId: agent } : {}),
    };
    last = uuid;
    return row;
  };
  const api = {
    rows,
    raw: (text) => (rows.push(text), api),
    bookkeeping: () => (rows.push(JSON.stringify({ type: "last-prompt", sessionId: id, leafUuid: last, lastPrompt: `filler ${SECRET}` })), api),
    listing: (names) => (rows.push(JSON.stringify({ ...base("attachment"), attachment: { type: "skill_listing", names, skillCount: names.length, isInitial: true, content: "filler" } })), api),
    prompt: (text = `Please do the filler task. ${SECRET}`) => (rows.push(JSON.stringify({ ...base("user"), promptId: `${id}-p${n}`, message: { role: "user", content: text } })), api),
    typed: (name, args = "") =>
      api.prompt(`<command-message>${name}</command-message>\n<command-name>/${name}</command-name>\n<command-args>${args}</command-args>`),
    say: (text = `Here is some filler reply. ${REPLY_MARK}`) =>
      (rows.push(JSON.stringify({ ...base("assistant"), requestId: `req-${n}`, message: { role: "assistant", model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text }] } })), api),
    call: (name, input, { error = false, result = "ok" } = {}) => {
      tool += 1;
      const tid = `toolu_${id}_${tool}`;
      rows.push(JSON.stringify({ ...base("assistant"), requestId: `req-${n}`, message: { role: "assistant", model: "claude-sonnet-5-5", stop_reason: "tool_use", content: [{ type: "tool_use", id: tid, name, input }] } }));
      rows.push(JSON.stringify({
        ...base("user"), promptId: `${id}-p${n}`, sourceToolAssistantUUID: `${id}-u${n - 1}`, toolUseResult: { stdout: result, stderr: "", interrupted: false, isImage: false },
        message: { role: "user", content: [{ type: "tool_result", tool_use_id: tid, content: result, ...(error ? { is_error: true } : {}) }] },
      }));
      return api;
    },
    skill: (name, args) => api.call("Skill", { skill: name, ...(args ? { args } : {}) }, { result: `Launching skill: ${name}` }),
    bash: (command, opts) => api.call("Bash", { command, description: "filler" }, opts),
    edit: (file_path, old_string, new_string) => api.call("Edit", { file_path, old_string, new_string, replace_all: false }),
    write: (file_path, content) => api.call("Write", { file_path, content }),
    compact: () => {
      rows.push(JSON.stringify({ ...base("system"), subtype: "compact_boundary", level: "info", compactMetadata: { trigger: "auto", preTokens: 180000, postTokens: 9000 } }));
      rows.push(JSON.stringify({ ...base("user"), isCompactSummary: true, isVisibleInTranscriptOnly: true, message: { role: "user", content: `Summary of the filler so far. ${SECRET}` } }));
      return api;
    },
    putBack: (names) =>
      (rows.push(JSON.stringify({ ...base("attachment"), attachment: { type: "invoked_skills", skills: names.map((name) => ({ name, path: `${REPO}/.claude/skills/${name}/SKILL.md`, content: `filler ${SECRET}` })) } })), api),
    text: () => rows.join("\n") + "\n",
  };
  return api;
}

const files = {};
const LISTED = ["lint-copy", "pdes-ux-writing", "tokens-only", "ux-copy"];

// 1. A skill loaded by Claude, then the script it names is run (Followed).
files["-fixture-repo/followed.jsonl"] = session("s-followed", { day: "2026-12-01" })
  .listing(LISTED).prompt().skill("lint-copy").bookkeeping()
  .edit(`${REPO}/src/deck.md`, "Submit", "Send invite")
  .bash("python scripts/lint_strings.py src/deck.md").say().text();

// 2. A skill loaded, 14 edits, the script never run (Skipped).
{
  const s = session("s-skipped", { day: "2026-12-02" }).listing(LISTED).prompt().skill("lint-copy");
  for (let i = 1; i <= 14; i++) s.edit(`${REPO}/src/deck.md`, `old line ${i}`, `new line ${i}`);
  files["-fixture-repo/skipped.jsonl"] = s.bash("git status").say().text();
}

// 3. An edit that adds bg-blue-500 (Broken), and one where it was already in the replaced text (not Broken).
files["-fixture-repo/broken.jsonl"] = session("s-broken", { day: "2026-12-03" })
  .listing(LISTED).prompt().skill("tokens-only")
  .edit(`${REPO}/src/Button.tsx`, 'className="rounded"', 'className="rounded bg-blue-500"')
  .edit(`${REPO}/src/Card.tsx`, 'className="p-4 bg-blue-500"', 'className="p-6 bg-blue-500"')
  .write(`${REPO}/src/New.tsx`, 'export const New = () => <div className="bg-primary" />;\n').say().text();

// 4. A skill loaded by the person with /name.
files["-fixture-repo/typed.jsonl"] = session("s-typed", { day: "2026-12-04" })
  .listing(LISTED).typed("pdes-ux-writing", "signup flow").say().bash("ls src").text();

// 5. A session with a compaction: the skill is put back, and what follows is marked.
files["-fixture-repo/compaction.jsonl"] = session("s-compaction", { day: "2026-12-05" })
  .listing(LISTED).prompt().skill("lint-copy").bash("npm run build")
  .compact().putBack(["lint-copy"]).prompt()
  .bash("python scripts/lint_strings.py src/deck.md").say().text();

// 6. A session with a subagent file. The subagent loads a plugin skill.
files["-fixture-repo/subagent.jsonl"] = session("s-subagent", { day: "2026-12-06" })
  .listing(LISTED).prompt().call("Agent", { description: "filler", prompt: `filler ${SECRET}`, subagent_type: "general-purpose" }).say().text();
files["-fixture-repo/subagent/subagents/agent-a1.jsonl"] = session("s-subagent", { day: "2026-12-06", agent: "a1" })
  .prompt().skill("design:tokens-only").bash("npx vitest run", { error: true, result: "1 failed" }).text();
files["-fixture-repo/subagent/subagents/agent-a1.meta.json"] = JSON.stringify({ agentType: "general-purpose", description: "filler", spawnDepth: 1, toolUseId: "toolu_s-subagent_1" }) + "\n";

// 7. A log with a line type the reader does not know, and one line that is not JSON.
files["-fixture-repo/unknown-type.jsonl"] = session("s-unknown", { day: "2026-12-07" })
  .listing(LISTED).prompt().skill("ux-copy")
  .raw(JSON.stringify({ type: "hologram-state", sessionId: "s-unknown", payload: `filler ${SECRET}` }))
  .raw("{ this line is not JSON")
  .bash("npm test").say().text();

// 8. A session from another repo (must be left out).
files["-other-repo/other.jsonl"] = session("s-other", { cwd: "/other/repo", day: "2026-12-08" })
  .listing(LISTED).prompt().skill("lint-copy").bash("python scripts/lint_strings.py x.md").text();

// 9. A rate_job session: two subagents, one reads the SKILL.md and one does not.
files["-fixture-repo/rate-job.jsonl"] = session("s-rate-job", { day: "2026-12-09" })
  .listing(LISTED).prompt()
  .call("Agent", { description: "with skill", prompt: `filler ${SECRET}`, subagent_type: "general-purpose" })
  .call("Agent", { description: "no skill", prompt: `filler ${SECRET}`, subagent_type: "general-purpose" })
  .call("mcp__rerunix__record_pair", { jobId: "fix-my-error-messages", skillId: "ux-copy" }).say().text();
files["-fixture-repo/rate-job/subagents/agent-w1.jsonl"] = session("s-rate-job", { day: "2026-12-09", agent: "w1" })
  .prompt().call("Read", { file_path: `${REPO}/.claude/skills/ux-copy/SKILL.md` }).edit(`${REPO}/src/forms/signup.tsx`, "Oops", "Enter your email").text();
files["-fixture-repo/rate-job/subagents/agent-n1.jsonl"] = session("s-rate-job", { day: "2026-12-09", agent: "n1" })
  .prompt().edit(`${REPO}/src/forms/signup.tsx`, "Oops", "Something went wrong").text();

rmSync(out, { recursive: true, force: true });
for (const [name, text] of Object.entries(files)) {
  const file = join(out, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}
console.log(`Wrote ${Object.keys(files).length} files to test/fixtures/sessions`);
