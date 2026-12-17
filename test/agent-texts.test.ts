import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildMcp } from "../src/mcp/server";
import { MCP_TOOLS, callTool } from "../src/mcp/tools";
import { MCP_PROMPTS } from "../src/mcp/prompts";
import { SERVER_INSTRUCTIONS, SKILL_URI } from "../src/mcp/instructions";
import { SCAN_STEP, SESSIONS_STEP } from "../src/mcp/commands";
import { NOT_SCANNED, SAMPLE_ON, SESSIONS_NOT_ASKED, SESSIONS_REFUSED, agentStatus } from "../src/core/agent-status";
import { checkAnswer } from "../src/core/draft-check";
import { answerSessionLogs } from "../src/core/config";
import { frontMatter, scan, writeScan } from "../src/core/scan";

const here = path.join(__dirname, "..");
const skillDir = path.join(here, "skills", "rerunix");
const skill = fs.readFileSync(path.join(skillDir, "SKILL.md"), "utf8");
const toolNames = new Set<string>([...MCP_TOOLS.map((t) => t.name), "card_view", "flag_line", "rate_pair", "answer_sessions"]);
const LIMITS = [/sends nothing off the machine/, /never reads what the person typed/, /never spends tokens on its own/, /reads past sessions only after the person allows it/];

function repo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-agent-"));
  fs.cpSync(path.join(here, "test", "fixtures", "repo", ".claude"), path.join(root, ".claude"), { recursive: true });
  writeScan(scan(root), root);
  return root;
}

async function connect(root?: string) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildMcp("real", "0.0.0", root).connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);
  return client;
}

describe("what an agent reads about Rerunix", () => {
  it("the MCP server sends instructions that say what Rerunix is, where to start and its limits", async () => {
    const client = await connect(repo());
    const said = client.getInstructions() ?? "";
    expect(said).toBe(SERVER_INSTRUCTIONS);
    for (const t of ["get_status", "list_jobs", "get_job", "estimate_job", "check_draft"]) expect(said).toContain(t);
    for (const l of LIMITS) expect(said).toMatch(l);
    expect(said).toMatch(/How it helps you: .*pick the right one.*skips.*before you rely on it/);
  });

  it("every tool and every tool input has a description", async () => {
    const client = await connect(repo());
    for (const t of (await client.listTools()).tools) {
      expect([t.name, (t.description ?? "").length > 30]).toEqual([t.name, true]);
      for (const [k, v] of Object.entries((t.inputSchema.properties ?? {}) as Record<string, { description?: string }>))
        expect([t.name, k, !!v.description]).toEqual([t.name, k, true]);
    }
  });

  it("the skill names only tools that exist, and every tool Claude can call to read", () => {
    const named = new Set([...skill.matchAll(/`((?:get|list|estimate|check|record|read)_[a-z_]+)`/g)].map((m) => m[1]));
    const allowed = [...skill.matchAll(/mcp__rerunix__([a-z_]+)/g)].map((m) => m[1]);
    for (const n of [...named, ...allowed]) expect([n, toolNames.has(n)]).toEqual([n, true]);
    for (const t of MCP_TOOLS) if (t.name !== "record_pair") expect([t.name, named.has(t.name) && allowed.includes(t.name)]).toEqual([t.name, true]);
    expect(allowed).not.toContain("record_pair");
    // From the plugin, the same tools carry the plugin's name. The skill allows both, and the same ones.
    const fromPlugin = [...skill.matchAll(/mcp__plugin_rerunix_rerunix__([a-z_]+)/g)].map((m) => m[1]);
    expect(fromPlugin.sort()).toEqual([...allowed].sort());
  });

  it("the skill and the instructions state the same limits", () => {
    for (const l of LIMITS) expect([String(l), l.test(skill)]).toEqual([String(l), true]);
    expect(skill).toMatch(/How it helps you:\n\n- .*pick the right one\.\n- .*skips.*\n- .*before you rely on it\./);
  });

  it("the skill names its package, source and maker, at the package's version", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8"));
    const meta = (frontMatter(skill).data.metadata ?? {}) as Record<string, string>;
    expect(meta).toEqual({ author: "Rerunix", source: "https://github.com/3dyonic/rerunix", package: pkg.name, version: pkg.version });
    expect(skill).toContain(`\`npm i -D ${pkg.name}\``);
    expect(skill).toContain("`claude mcp add rerunix -- npx rerunix mcp`");
  });

  it("every CLI command the skill names is one the CLI has", () => {
    const src = fs.readFileSync(path.join(here, "cli", "index.ts"), "utf8");
    const help = src.slice(src.indexOf("const HELP = `"), src.indexOf("`;", src.indexOf("const HELP = `")));
    const commands = new Set([...help.matchAll(/npx rerunix ([a-z-]+(?: (?:install|status|uninstall|export|import))?)/g)].map((m) => m[1]));
    const named = [...skill.matchAll(/`npx rerunix ([a-z-]+)(?: ([a-z-]+))?[^`]*`/g)].map((m) => (m[2] && commands.has(`${m[1]} ${m[2]}`) ? `${m[1]} ${m[2]}` : m[1]));
    expect(named.length).toBeGreaterThan(5);
    for (const c of named) expect([c, commands.has(c) || c === "mcp"]).toEqual([c, true]);
  });

  it("the skill lets the agent set itself up, and never lets it allow sessions or spend tokens", () => {
    const allowed = /allowed-tools: (.*)/.exec(skill)?.[1] ?? "";
    for (const c of ["npm i -D rerunix", "claude mcp add rerunix", "npx rerunix scan"]) expect([c, allowed.includes(`Bash(${c}`)]).toEqual([c, true]);
    for (const bad of ["--yes", "sessions", "hooks install", "hooks uninstall", "evals", "load-tests"]) expect([bad, allowed.includes(bad)]).toEqual([bad, false]);
  });

  it("the skill names only files it ships", () => {
    for (const m of skill.matchAll(/scripts\/[\w.-]+\.mjs/g)) expect(fs.existsSync(path.join(skillDir, m[0])), m[0]).toBe(true);
  });

  it("no agent text uses an em-dash", () => {
    const texts = [skill, SERVER_INSTRUCTIONS, ...MCP_TOOLS.map((t) => t.description), ...MCP_PROMPTS.flatMap((p) => [p.description, p.arg?.description ?? "", p.text({ job: "j", skill: "s" })])];
    for (const t of texts) expect(t).not.toContain("—");
  });

  it("the package ships the skill, and the server serves it", async () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8"));
    expect(pkg.files).toContain("skills/");
    const client = await connect(repo());
    const r = await client.readResource({ uri: SKILL_URI });
    expect((r.contents[0] as { text: string }).text).toBe(skill);
  });
});

describe("get_status", () => {
  it("says what is missing, and only what is missing", () => {
    expect(agentStatus(null, undefined).next).toEqual([NOT_SCANNED, SESSIONS_NOT_ASKED]);
    expect(agentStatus({ scannedAt: "t", skills: [1, 2], jobs: [1] }, false)).toMatchObject({ scanned: true, skills: 2, jobs: 1, next: [SESSIONS_REFUSED] });
    expect(agentStatus({ scannedAt: "t" }, true).next).toEqual([]);
    expect(agentStatus(null, true, true).next).toEqual([SAMPLE_ON]);
  });

  it("answers from the repo's scan and settings", () => {
    const root = repo();
    answerSessionLogs(true, root);
    const r = callTool("get_status", {}, "real", root) as { data: { scanned: boolean; skills: number; sessionsAllowed: boolean; next: string[] } };
    expect(r.data).toMatchObject({ scanned: true, sessionsAllowed: true, next: [] });
    expect(r.data.skills).toBeGreaterThan(0);
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rx-agent-empty-"));
    expect((callTool("get_status", {}, "real", empty) as { data: { next: string[] } }).data.next[0]).toBe(SCAN_STEP);
    expect((callTool("get_status", {}, "sample", empty) as { data: { sample: boolean; next: string[] } }).data).toMatchObject({ sample: true, next: [SAMPLE_ON, SESSIONS_STEP] });
  });

  it("the skill's scripts run when their folder is reached through a link", () => {
    const linked = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rx-agent-link-")), "skill");
    fs.symlinkSync(skillDir, linked);
    const out = execFileSync("node", [path.join(linked, "scripts", "ready.mjs")], { env: { ...process.env, RERUNIX_ROOT: repo() }, encoding: "utf8" });
    expect(out).toMatch(/^Scanned .*: \d+ skills, \d+ jobs\./);
  });

  it("the skill's ready script says the same as the tool", () => {
    const root = repo();
    answerSessionLogs(false, root);
    const out = JSON.parse(execFileSync("node", [path.join(skillDir, "scripts", "ready.mjs"), "--json"], { env: { ...process.env, RERUNIX_ROOT: root }, encoding: "utf8" }));
    const tool = (callTool("get_status", {}, "real", root) as { data: Record<string, unknown> }).data;
    expect({ ...out, sample: false }).toEqual(tool);
  });
});

describe("check_draft", () => {
  const answer = { data: { job: "fix-error-messages", skills: ["a", "b"], tokens: 1453, sessions: 12 } };

  it("lists a number no answer holds", () => {
    expect(checkAnswer("2 skills claim it. It costs about 1,453 tokens over 12 sessions.", [answer])).toEqual({ ok: true, unknown: [], checked: 3 });
    expect(checkAnswer("3 skills claim it, seen in 40 sessions.", [answer])).toEqual({ ok: false, unknown: ["3", "40"], checked: 2 });
  });

  it("the tool reads the answers as JSON text, and says when one is not JSON", () => {
    const r = callTool("check_draft", { draft: "Seen in 12 sessions and 7 runs.", answers: [JSON.stringify(answer), "not json 7"] }, "real", repo()) as { data: { ok: boolean; unknown: string[]; notJson: number[] } };
    expect(r.data).toMatchObject({ ok: true, unknown: [], notJson: [2] });
    expect((callTool("check_draft", { draft: "1", answers: [] }, "real", repo()) as { data: { error: string } }).data.error).toMatch(/answers/);
  });

  it("the skill's script gives the same result as the tool", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-agent-check-"));
    fs.writeFileSync(path.join(dir, "draft.txt"), "3 skills, 12 sessions, 1,453 tokens.");
    fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify(answer));
    let out = "";
    try {
      execFileSync("node", [path.join(skillDir, "scripts", "check-draft.mjs"), path.join(dir, "draft.txt"), path.join(dir, "a.json")], { encoding: "utf8" });
    } catch (e) {
      out = String((e as { stdout: string }).stdout);
    }
    expect(out).toContain("Not in any tool answer: 3.");
    expect(checkAnswer("3 skills, 12 sessions, 1,453 tokens.", [answer]).unknown).toEqual(["3"]);
  });
});
