/**
 * Runs inside the offline check's sandbox, in a repo with the package installed. Uses every way in, as a person and an
 * agent would: the CLI commands, the app (every GET route of its API and its pages) and the MCP server (every tool
 * that only reads). Saves each answer under OUT, one file each, for the check to compare and search.
 * Nothing here spends tokens: no command that starts Claude Code runs.
 *
 * node drive.mjs <bin> <repo> <out> <session log to judge> <port>
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [bin, repo, out, judgeLog, port] = process.argv.slice(2);
const SKILL = "write-flow-copy";
fs.mkdirSync(out, { recursive: true });
const save = (name, text) => fs.writeFileSync(path.join(out, name.replace(/[^A-Za-z0-9._-]+/g, "_")), text);

// The CLI. Each answer is kept with its exit code.
const cli = (args) => {
  let text;
  let code = 0;
  try {
    text = execFileSync(bin, args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    code = e.status ?? -1;
    text = `${e.stdout ?? ""}${e.stderr ?? ""}`;
  }
  save(`cli ${args.join(" ")}`, `exit ${code}\n${text}`);
  return { code, text };
};
const commands = [
  ["--version"],
  ["scan"],
  ["sessions", "--yes"],
  ["sessions", "--json"],
  ["check"],
  ["check", SKILL, "--json"],
  ["anatomy", SKILL, "--json"],
  ["anatomy", SKILL, "--lines"],
  ["observe"],
  ["observe", SKILL],
  ["observe", SKILL, "--json"],
  ["judge", SKILL, "--log", judgeLog, "--live"],
  ["judge", SKILL, "--json"],
  ["history", SKILL],
  ["history", SKILL, "--json"],
  ["doctor", "--json"],
  ["hooks", "status", "--json"],
  ["evals", "export", SKILL, "--prompt", "Rewrite the error messages on the sign-up form"],
];
const failed = [];
for (const c of commands) if (cli(c).code !== 0) failed.push(`cli ${c.join(" ")}`);

// The app, on this machine only.
const app = spawn(bin, ["--no-open", "--port", port, "--data", "real"], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
const base = await new Promise((resolve, reject) => {
  let seen = "";
  const t = setTimeout(() => reject(new Error(`the app did not start: ${seen}`)), 120000);
  const look = (d) => {
    seen += d;
    const m = seen.match(/running at (http:\/\/localhost:\d+)/);
    if (m) {
      clearTimeout(t);
      resolve(m[1].replace("localhost", "127.0.0.1"));
    }
  };
  app.stdout.on("data", look);
  app.stderr.on("data", look);
});
const get = async (p) => {
  const r = await fetch(base + p, { headers: { host: `localhost:${port}` } });
  const text = await r.text();
  save(`http ${p}`, `status ${r.status}\n${text}`);
  return { status: r.status, text };
};
try {
  const skills = JSON.parse((await get("/api/skills")).text).data ?? [];
  const jobs = JSON.parse((await get("/api/jobs")).text).data ?? [];
  const paths = ["/api/mode", "/api/overview", "/api/results", "/api/sessions", "/api/doctor", "/api/hooks", "/api/sources", "/api/scan"];
  for (const s of skills) paths.push(`/api/skills/${encodeURIComponent(s.id)}`, `/api/skills/${encodeURIComponent(s.id)}/history`);
  for (const j of jobs) paths.push(`/api/jobs/${encodeURIComponent(j.id)}`, `/api/jobs/${encodeURIComponent(j.id)}/ratings`, `/api/jobs/${encodeURIComponent(j.id)}/tests`);
  // The estimate only: a GET never starts a run.
  paths.push(`/api/skills/${SKILL}/stage?prompt=${encodeURIComponent("Rewrite the error messages")}&runs=1`);
  paths.push("/", "/skills", `/skills/${SKILL}`, "/jobs", "/impact", "/tests", "/sources", "/scan", "/mcp");
  for (const j of jobs) paths.push(`/jobs/${encodeURIComponent(j.id)}`);
  for (const p of paths) {
    const r = await get(p);
    if (r.status >= 500) failed.push(`http ${p} answered ${r.status}`);
  }
} finally {
  app.kill();
}

// The MCP server, over stdio: every tool that only reads.
const mcp = spawn(bin, ["mcp"], { cwd: repo, stdio: ["pipe", "pipe", "pipe"] });
let buf = "";
const waiting = new Map();
let id = 0;
mcp.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    try {
      const m = JSON.parse(line);
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    } catch {
      /* not a message */
    }
  }
});
const call = (method, params = {}) =>
  new Promise((resolve) => {
    const n = ++id;
    waiting.set(n, resolve);
    mcp.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
  });
await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "offline-check", version: "1" } });
mcp.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
const tools = (await call("tools/list")).result?.tools ?? [];
save("mcp tools", JSON.stringify(tools.map((t) => t.name)));
const firstJob = JSON.parse((await call("tools/call", { name: "list_jobs", arguments: {} })).result?.content?.[0]?.text ?? "{}");
const listed = firstJob.data ?? firstJob;
const jobId = (listed?.jobs ?? listed)?.[0]?.id ?? "";
for (const t of tools) {
  // The tools that write a record with the time in it: each run would differ. Their tests cover them.
  if (t.name === "record_pair" || t.name === "flag_line" || t.name === "rate_pair") continue;
  const args = t.name === "get_job" || t.name === "estimate_job" ? { id: jobId } : t.name === "card_view" ? { view: "jobs" } : t.name === "check_draft" ? { draft: "1 job", answers: ["{\"jobs\":1}"] } : t.name === "get_status" ? {} : { id: SKILL };
  const r = await call("tools/call", { name: t.name, arguments: args });
  save(`mcp ${t.name}`, JSON.stringify(r.result ?? r.error));
  if (r.error || r.result?.isError) failed.push(`mcp ${t.name}`);
}
mcp.kill();

save("failed", JSON.stringify(failed));
process.exit(0);
