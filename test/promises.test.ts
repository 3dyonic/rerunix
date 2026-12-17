/**
 * Rerunix's own promises, proven on a whole repo rather than one function at a time:
 * - the same input gives the same output, byte for byte;
 * - what the person typed is never read into any output or saved file;
 * - nothing is sent off the machine.
 * Every path a person or an agent can take runs here: the scan, the app's data, every MCP tool, the judge, the
 * hooks report, skill doctor and the CLI commands that read sessions.
 */
import dgram from "node:dgram";
import dns from "node:dns";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../cli/index";
import { answerSessionLogs } from "../src/core/config";
import { snapshot } from "../src/core/data";
import { hooksReport } from "../src/core/hooks";
import { judgeContext, judgeRun } from "../src/core/judge";
import { absolute } from "../src/core/paths";
import { observedUse } from "../src/core/real-use";
import { saveRuns } from "../src/core/runs";
import { scan, writeScan } from "../src/core/scan";
import { readSessions } from "../src/core/sessions";
import { doctorFor } from "../src/core/skill-doctor";
import { callTool, MCP_TOOLS } from "../src/mcp/tools";
import { LEAK_SIGNS, typedSession } from "../scripts/typed-places.mjs";

const FIXTURES = path.join(__dirname, "fixtures");
const NOW = new Date("2030-01-01T00:00:00Z");
/**
 * Typed by the person in the test logs: the word in every made-up prompt, and the words planted in each place a log
 * can hold a person's words (scripts/typed-places.mjs). None may ever reach an output or a saved file.
 */
const TYPED = ["ZEBRA-SECRET-7731", ...LEAK_SIGNS];

function copyLogs(from: string, to: string, repo: string) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (e.isDirectory()) copyLogs(src, dst, repo);
    // The test logs ran in /fixture/repo; here they run in the copied repo.
    else fs.writeFileSync(dst, fs.readFileSync(src, "utf8").replaceAll("/fixture/repo", repo));
  }
}

/** A copy of the test repo, scanned, with its session logs and reading allowed. */
function setup() {
  const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rx-promise-")));
  fs.cpSync(path.join(FIXTURES, "repo"), repo, { recursive: true, filter: (f) => !f.includes(".rerunix") });
  const logs = fs.mkdtempSync(path.join(os.tmpdir(), "rx-promise-logs-"));
  copyLogs(path.join(FIXTURES, "sessions", "-fixture-repo"), path.join(logs, "-repo"), repo);
  fs.writeFileSync(path.join(logs, "-repo", "s-typed-everywhere.jsonl"), typedSession(repo, "write-flow-copy"));
  writeScan(scan(repo, NOW), repo);
  answerSessionLogs(true, repo, NOW);
  return { repo, logs };
}

/** Captures what a CLI command prints. A command that fails exits, which is caught here and kept as its message. */
async function cli(args: string[]): Promise<string> {
  let out = "";
  const write = vi.spyOn(process.stdout, "write").mockImplementation((s) => ((out += String(s)), true));
  const err = vi.spyOn(process.stderr, "write").mockImplementation((s) => ((out += String(s)), true));
  const exit = vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
    throw new Error(`exit ${code}`);
  }) as never);
  try {
    await main(args);
  } catch (e) {
    out += `\n[${(e as Error).message}]`;
  } finally {
    write.mockRestore();
    err.mockRestore();
    exit.mockRestore();
  }
  return out;
}

/** Every path that reads the repo or its sessions, each answer kept as the text it gives. */
async function everyOutput(repo: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const snap = snapshot("real", repo);
  // The judge saves its verdicts first, so every read below sees the same kept runs on each pass.
  const skill = snap.skills.find((s) => s.id === "write-flow-copy")!;
  const ctx = judgeContext({ id: skill.id, name: skill.name, file: absolute(skill.path) }, repo);
  const verdicts = readSessions({ root: repo, all: true }).map((session) => judgeRun(ctx, { session, source: "live", side: "with" }));
  saveRuns(skill.id, verdicts, repo);
  out.verdicts = JSON.stringify(verdicts);
  // What the session reader hands every check: the one place the logs are read.
  out.sessions = JSON.stringify(readSessions({ root: repo, all: true }));
  out.snapshot = JSON.stringify(snap);
  for (const s of snap.skills) out[`real-use ${s.id}`] = JSON.stringify(observedUse(snap, s.id, repo));
  for (const t of MCP_TOOLS) if (t.name !== "record_pair" && t.name !== "read_skills") out[`mcp ${t.name}`] = JSON.stringify(callTool(t.name, { id: "write-flow-copy" }, "real", repo));
  out.hooks = JSON.stringify(hooksReport(repo));
  out.doctor = JSON.stringify(doctorFor(repo, { allFolders: false, skills: snap.skills.map((s) => ({ name: s.name, file: absolute(s.path) })) }));
  for (const args of [["sessions", "--json"], ["observe", "write-flow-copy", "--json"], ["observe"], ["judge", "write-flow-copy", "--json"], ["history", "write-flow-copy", "--json"], ["hooks", "status", "--json"], ["doctor", "--json"], ["check", "write-flow-copy", "--json"], ["anatomy", "write-flow-copy", "--json"]])
    out[`cli ${args.join(" ")}`] = await cli(args);
  return out;
}

/** Every file Rerunix saved in the repo. */
const saved = (repo: string) =>
  (fs.readdirSync(path.join(repo, ".rerunix"), { recursive: true }) as string[])
    .map((f) => path.join(repo, ".rerunix", f))
    .filter((f) => fs.statSync(f).isFile())
    .map((f) => ({ f, text: fs.readFileSync(f, "utf8") }));

describe("Rerunix's own promises, on a whole repo", () => {
  const env = { ...process.env };
  let ctx: { repo: string; logs: string };
  beforeEach(() => {
    process.env.RERUNIX_CLAUDE_HOME = "off";
    ctx = setup();
    process.env.RERUNIX_SESSIONS_DIR = ctx.logs;
    process.env.RERUNIX_ROOT = ctx.repo;
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("never reads what the person typed into any output or saved file", async () => {
    // The planted words are in the logs Rerunix reads, so their absence below means something.
    const logText = (fs.readdirSync(path.join(ctx.logs, "-repo"), { recursive: true }) as string[]).filter((f) => f.endsWith(".jsonl")).map((f) => fs.readFileSync(path.join(ctx.logs, "-repo", f), "utf8")).join("\n");
    for (const t of TYPED) expect(logText).toContain(t);
    const out = await everyOutput(ctx.repo);
    // And the sessions were really read: a skill was seen in them and judged.
    expect(out["mcp get_real_use"]).toMatch(/"state":"seen"/);
    expect(JSON.parse(out.verdicts).length).toBeGreaterThan(0);
    for (const [where, text] of Object.entries(out)) for (const t of TYPED) expect(text.includes(t), `${t} in ${where}`).toBe(false);
    for (const { f, text } of saved(ctx.repo)) for (const t of TYPED) expect(text.includes(t), `${t} in ${f}`).toBe(false);
  });

  it("every group total shows its sample size: how many sessions it was counted from", async () => {
    const overview = (await everyOutput(ctx.repo))["cli observe"];
    const totals = overview.split("\n").filter((l) => /loaded in/.test(l));
    expect(totals.length).toBeGreaterThan(1);
    const read = Number(overview.match(/^(\d+) sessions? of /)?.[1]);
    for (const l of totals) expect(l, l).toMatch(new RegExp(`loaded in \\d+ of ${read} sessions?`));
  });

  it("gives the same output for the same input, byte for byte", async () => {
    const first = await everyOutput(ctx.repo);
    const files = saved(ctx.repo);
    const second = await everyOutput(ctx.repo);
    for (const k of Object.keys(first)) expect(second[k], k).toBe(first[k]);
    expect(saved(ctx.repo)).toEqual(files);
  });

  it("sends nothing off the machine: no connection, lookup or request is even tried", async () => {
    const tried: string[] = [];
    const deny = (what: string) => (...args: unknown[]) => {
      tried.push(`${what} ${JSON.stringify(args[0])?.slice(0, 80)}`);
      throw new Error(`blocked: ${what}`);
    };
    const spies = [
      vi.spyOn(net.Socket.prototype, "connect").mockImplementation(deny("connect") as never),
      vi.spyOn(dns, "lookup").mockImplementation(deny("dns lookup") as never),
      vi.spyOn(dns.promises, "lookup").mockImplementation(deny("dns lookup") as never),
      vi.spyOn(dgram.Socket.prototype, "send").mockImplementation(deny("udp send") as never),
      vi.spyOn(globalThis, "fetch").mockImplementation(deny("fetch") as never),
    ];
    try {
      scan(ctx.repo, NOW);
      await everyOutput(ctx.repo);
      await cli(["evals", "export", "write-flow-copy", "--prompt", "Rewrite the error messages on the sign-up form"]);
    } finally {
      for (const s of spies) s.mockRestore();
    }
    expect(tried).toEqual([]);
  });
});

describe("no code reaches the network", () => {
  const root = path.join(__dirname, "..");
  const files = ["src", "cli", "app", "components", "lib", "bin"].flatMap((d) =>
    (fs.readdirSync(path.join(root, d), { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|js|mjs)$/.test(f)).map((f) => path.join(d, f)),
  );

  it("only the CLI imports a network module, and only to serve the app on this machine", () => {
    const importers = files.filter((f) => /from "(node:)?(net|http|https|http2|dgram|tls|dns)"/.test(fs.readFileSync(path.join(root, f), "utf8")));
    expect(importers).toEqual([path.join("cli", "index.ts")]);
    const cli = fs.readFileSync(path.join(root, "cli", "index.ts"), "utf8");
    expect(cli).toMatch(/server\.listen\(port, "127\.0\.0\.1"/);
    expect(cli).not.toMatch(/http\.(request|get)\(/);
  });

  it("every fetch in the screens goes to the app's own /api, never to another site", () => {
    for (const f of files.filter((x) => x.startsWith("components") || x.startsWith("app"))) {
      const text = fs.readFileSync(path.join(root, f), "utf8");
      for (const m of text.matchAll(/\bfetch\(\s*([^,)]+)/g)) {
        const arg = m[1].trim();
        const literal = /^[`"']\/api\//.test(arg);
        // A name: it must be set to a path in /api in the same file.
        const name = arg.match(/^\$?\{?`?\$?\{?([A-Za-z_]\w*)/)?.[1];
        const named = !!name && new RegExp(`\\b${name}\\s*=\\s*[\`"']/api/`).test(text);
        expect(literal || named, `${f}: fetch(${arg})`).toBe(true);
      }
    }
  });

  it("the app turns off telemetry", () => {
    expect(fs.readFileSync(path.join(root, "cli", "index.ts"), "utf8")).toContain('process.env.NEXT_TELEMETRY_DISABLED = "1"');
  });
});
