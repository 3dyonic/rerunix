/**
 * The rerunix command (RER-59, RER-60). No network calls and no telemetry: the app is served on
 * localhost from the prebuilt files in this package, and the scan only reads files.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DataMode } from "../src/api/schema";
import { defaultMode } from "../src/core/data";
import { anatomyOfFile, anatomySummary, writeAnatomy } from "../src/core/anatomy";
import { absolute, pretty } from "../src/core/paths";
import { scan, writeScan } from "../src/core/scan";
import { mcpConfig } from "../src/mcp/tools";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VERSION: string = JSON.parse(fs.readFileSync(path.join(pkgRoot, "package.json"), "utf8")).version;

const HELP = `rerunix ${VERSION}: does your skill really do the job?

Usage
  npx rerunix                 Open the app for the repo you are in
  npx rerunix scan            Read the SKILL.md files here and list their jobs
  npx rerunix anatomy <skill> Take one SKILL.md apart: every instruction line, its kind, what holds it
  npx rerunix mcp             Start the local MCP server (stdio) for Claude Code

Options for the app
  --port <n>                  Port on localhost (default 6060)
  --no-open                   Don't open the browser
  --data <empty|sample|real>  Which data to show (default: empty until a scan, then real)

Options for scan
  --json                      Print the result as JSON

Options for anatomy
  --lines                     List every line with its tags
  --json                      Print the result as JSON

Options for mcp
  --print-config              Print the snippet that adds it to Claude Code, then exit

Rerunix reads your repo and writes only .rerunix/ in it. It sends nothing anywhere.
`;

interface Args {
  cmd: string;
  flags: Record<string, string | boolean>;
}

export function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | boolean> = {};
  let cmd = "ui";
  let sawCmd = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h") flags.help = true;
    else if (a === "-v") flags.version = true;
    else if (a.startsWith("--")) {
      const [k, inline] = a.slice(2).split("=", 2);
      if (inline !== undefined) flags[k] = inline;
      else if ((k === "port" || k === "data") && argv[i + 1] && !argv[i + 1].startsWith("-")) flags[k] = argv[++i];
      else flags[k] = true;
    } else if (!sawCmd) {
      cmd = a;
      sawCmd = true;
    } else if (cmd === "anatomy" && flags._arg === undefined) flags._arg = a;
    else flags._extra = a;
  }
  return { cmd, flags };
}

function fail(message: string): never {
  process.stderr.write(`rerunix: ${message}\n\n${HELP}`);
  process.exit(1);
}

function dataMode(flags: Args["flags"]): DataMode {
  if (flags.data === undefined) return defaultMode();
  const parsed = DataMode.safeParse(flags.data);
  if (!parsed.success) fail(`--data must be empty, sample or real, not "${String(flags.data)}".`);
  return parsed.data;
}

function openBrowser(url: string) {
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    /* No browser here: the URL is printed anyway. */
  }
}

function listen(server: http.Server, port: number, tries = 10): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "EADDRINUSE" && tries > 1) resolve(listen(server, port + 1, tries - 1));
      else reject(e);
    });
    server.listen(port, "127.0.0.1", () => resolve(port));
  });
}

async function ui(flags: Args["flags"]) {
  const mode = dataMode(flags);
  if (flags.data !== undefined) process.env.RERUNIX_DATA = mode;
  const port = flags.port === undefined ? 6060 : Number(flags.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`--port must be a number from 1 to 65535.`);
  if (!fs.existsSync(path.join(pkgRoot, ".next", "BUILD_ID"))) {
    fail("this copy of rerunix has no built app. Run `npm run build` in the package first.");
  }
  process.stdout.write(`Rerunix ${VERSION} · reading ${pretty(process.cwd())}\nStarting the app…\n`);
  const { default: next } = await import("next");
  const app = next({ dev: false, dir: pkgRoot, quiet: true });
  // The app's own start-up lines (config timing and the like) are not ours to show: keep the output to Rerunix.
  const write = process.stdout.write.bind(process.stdout);
  const log = console.log;
  process.stdout.write = (() => true) as typeof process.stdout.write;
  console.log = () => {};
  try {
    await app.prepare();
  } finally {
    process.stdout.write = write;
    console.log = log;
  }
  const handle = app.getRequestHandler();
  const server = http.createServer((req, res) => void handle(req, res));
  const used = await listen(server, port);
  const url = `http://localhost:${used}`;
  process.stdout.write(
    `\nRerunix is running at ${url}${used !== port ? ` (port ${port} was busy)` : ""}\n` +
      `Showing: ${mode === "sample" ? "sample data" : mode === "real" ? "your last scan" : "nothing yet. Scan from the app or run `npx rerunix scan`"}\n` +
      `Press Ctrl+C to stop.\n`,
  );
  if (!flags["no-open"] && !process.env.CI) openBrowser(url);
  const stop = () => server.close(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

function scanCmd(flags: Args["flags"]) {
  const result = scan();
  const file = writeScan(result);
  if (flags.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    return;
  }
  const out = [`Scanned ${result.root}`, `${result.skills.length} skills · ${result.jobs.length} jobs · ${result.problems.length} can't be read`, ""];
  for (const s of result.sources) out.push(`  ${s.label.padEnd(16)} ${String(s.skillCount).padStart(3)} skills  ${s.path}`);
  if (result.jobs.length) {
    out.push("", "Jobs your skills claim:");
    for (const j of result.jobs.slice(0, 20)) out.push(`  ${j.title}  (${j.claims.map((c) => c.skillId).join(", ")})`);
    if (result.jobs.length > 20) out.push(`  …and ${result.jobs.length - 20} more`);
  }
  if (result.problems.length) {
    out.push("", "Can't read:");
    for (const p of result.problems) out.push(`  ${p.path}: ${p.problem}`);
  }
  out.push("", `Saved ${pretty(file)}. Open it with: npx rerunix`);
  process.stdout.write(out.join("\n") + "\n");
}

const KIND_WORD: Record<string, string> = { when: "When", input: "Input", step: "Step", rule: "Rule", output: "Output", promise: "Promise", unsorted: "Unsorted" };
const HOLD_WORD: Record<string, string> = { script: "Script", tool: "Tool", template: "Template", words: "Words only" };

function anatomyCmd(flags: Args["flags"]) {
  const result = scan();
  const want = typeof flags._arg === "string" ? flags._arg : "";
  if (!want) fail(`name a skill, such as: npx rerunix anatomy ${result.skills[0]?.id ?? "my-skill"}`);
  const skill = result.skills.find((s) => s.id === want) ?? result.skills.find((s) => s.name === want);
  if (!skill) {
    const near = result.skills.filter((s) => s.id.includes(want) || s.name.includes(want)).slice(0, 5);
    fail(`no skill named "${want}" here.${near.length ? ` Did you mean: ${near.map((s) => s.id).join(", ")}?` : ""}`);
  }
  let record;
  try {
    record = anatomyOfFile(skill.id, absolute(skill.path));
  } catch {
    fail(`can't read ${skill.path}.`);
  }
  const file = writeAnatomy(record);
  if (flags.json) {
    process.stdout.write(JSON.stringify(record, null, 2) + "\n");
    return;
  }
  const out = [anatomySummary(record)];
  if (flags.lines) {
    out.push("");
    for (const l of record.lines) {
      const text = l.text.split("\n")[0];
      out.push(`  ${String(l.n).padStart(4)}  ${KIND_WORD[l.kind].padEnd(8)} ${HOLD_WORD[l.heldBy].padEnd(10)}  ${text.length > 90 ? text.slice(0, 89) + "…" : text}`);
    }
  }
  out.push(
    "",
    "\"Held by Script\" means the file names a script. It does not say the script ran.",
    `Saved ${pretty(file)}. See every line with: npx rerunix anatomy ${skill.id} --lines`,
  );
  process.stdout.write(out.join("\n") + "\n");
}

async function mcp(flags: Args["flags"]) {
  if (flags["print-config"]) {
    process.stdout.write(
      `Add Rerunix to Claude Code in this repo:\n\n  claude mcp add rerunix -- npx rerunix mcp\n\nor put this in .mcp.json:\n\n${JSON.stringify(mcpConfig(), null, 2)}\n`,
    );
    return;
  }
  const { startMcp } = await import("../src/mcp/server");
  await startMcp(dataMode(flags), VERSION);
}

export async function main(argv = process.argv.slice(2)) {
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  process.env.RERUNIX_ROOT ??= process.cwd();
  const { cmd, flags } = parseArgs(argv);
  if (flags.version) return void process.stdout.write(`${VERSION}\n`);
  if (flags.help || cmd === "help") return void process.stdout.write(HELP);
  if (flags._extra) fail(`unexpected "${String(flags._extra)}".`);
  if (cmd === "ui") return ui(flags);
  if (cmd === "scan") return scanCmd(flags);
  if (cmd === "anatomy") return anatomyCmd(flags);
  if (cmd === "mcp") return mcp(flags);
  fail(`unknown command "${cmd}".`);
}
