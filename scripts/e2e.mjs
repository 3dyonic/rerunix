/**
 * Plays the app's main walks end to end in a real browser, on the installed package, never the dev server.
 *
 * It packs the package, installs it into a copy of the test repo, gives that repo the made-up test sessions, and
 * starts the app with the network shut: inside the operating system's sandbox on this machine, or in a container
 * started with no network (E2E_NETWORK=none). Then Playwright plays e2e/walks.spec.ts against it.
 *
 * npm run e2e (after npm run build and npm run build:cli). npm run e2e:docker runs the same in a container.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...opts });

// The same sandbox as the offline check: no network out, apart from loopback and local sockets.
const PROFILE = `(version 1)
(allow default)
(deny network-outbound)
(allow network-outbound (remote ip "localhost:*"))
(allow network-outbound (remote unix-socket))
(deny network-outbound (remote unix-socket (path-literal "/private/var/run/mDNSResponder")))`;
function offline(cmd, args) {
  // In a container started with --network none, the container itself has no network.
  if (process.env.E2E_NETWORK === "none") return [cmd, args];
  if (process.platform === "darwin") return ["sandbox-exec", ["-p", PROFILE, cmd, ...args]];
  if (process.platform === "linux") return ["unshare", ["-rn", "sh", "-c", 'ip link set lo up && exec "$@"', "sh", cmd, ...args]];
  throw new Error(`e2e: no sandbox for ${process.platform}`);
}

// The packed package, installed into a copy of the test repo. Installing needs the network; the walks do not.
// E2E_BASE keeps the installed repo in a fixed folder: `--install-only` fills it (the container does this while it
// is built), and a later run there starts straight from it.
const prepare = process.argv.includes("--install-only");
const base = process.env.E2E_BASE || fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-e2e-"));
const repo = path.join(base, "repo");
const bin = path.join(repo, "node_modules", ".bin", "rerunix");
if (!fs.existsSync(bin)) {
  fs.mkdirSync(base, { recursive: true });
  const tgz = path.join(base, run("npm", ["pack", "--pack-destination", base, "--silent"], { cwd: root }).trim().split("\n").pop());
  fs.cpSync(path.join(root, "test/fixtures/repo"), repo, { recursive: true, filter: (s) => !s.includes(".rerunix") });
  fs.writeFileSync(path.join(repo, "package.json"), '{"name":"fixture","private":true}\n');
  run("npm", ["install", "--no-audit", "--no-fund", "--silent", tgz], { cwd: repo });
}
if (prepare) {
  console.log(`Installed the package for the walks in ${repo}`);
  process.exit(0);
}
// Each run starts from a repo with no scan, as a person's would.
fs.rmSync(path.join(repo, ".rerunix"), { recursive: true, force: true });
// The skills were written before the sessions that use them, as in a real repo.
const old = new Date("2026-11-01T00:00:00Z");
for (const f of run("find", [repo, "-name", "SKILL.md", "-not", "-path", "*/node_modules/*"]).trim().split("\n")) fs.utimesSync(f, old, old);

// The made-up test sessions, moved to this repo. No real session log is read.
const logs = path.join(base, "logs");
fs.rmSync(logs, { recursive: true, force: true });
const project = path.join(logs, repo.replace(/[/.]/g, "-"));
const copyLogs = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.isDirectory()) copyLogs(path.join(from, e.name), path.join(to, e.name));
    else fs.writeFileSync(path.join(to, e.name), fs.readFileSync(path.join(from, e.name), "utf8").replaceAll("/fixture/repo", repo));
  }
};
copyLogs(path.join(root, "test/fixtures/sessions/-fixture-repo"), project);

// The canary: where the app runs, a connection out must be refused, or the walks prove nothing about the network.
const CANARY = `const s = require("node:net").connect({ host: "192.0.2.1", port: 443 });
const t = setTimeout(() => { console.log("timed out"); process.exit(0); }, 4000);
s.on("connect", () => { console.log("connected"); process.exit(0); });
s.on("error", (e) => { clearTimeout(t); console.log(e.code); process.exit(0); });`;
const [cc, ca] = offline(process.execPath, ["-e", CANARY]);
const canary = spawnSync(cc, ca, { encoding: "utf8" }).stdout.trim();
if (!/^E[A-Z]+$/.test(canary) || canary === "ETIMEDOUT") throw new Error(`e2e: the network is not shut where the app runs (a connection out: ${canary || "no answer"})`);
console.log(`With the network shut, a connection out is refused (${canary}).`);

const port = await new Promise((done) => {
  const s = net.createServer().listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => done(String(p)));
  });
});
const env = { ...process.env, RERUNIX_CLAUDE_HOME: "off", RERUNIX_SESSIONS_DIR: logs, RERUNIX_DATA: "", NEXT_TELEMETRY_DISABLED: "1" };
const [cmd, args] = offline(bin, ["--no-open", "--port", port]);
const app = spawn(cmd, args, { cwd: repo, env, stdio: ["ignore", "pipe", "inherit"], detached: true });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("e2e: the app did not start in 90s")), 90000);
  app.stdout.on("data", (d) => String(d).includes("is running at") && (clearTimeout(t), resolve()));
  app.on("exit", (c) => reject(new Error(`e2e: the app stopped with code ${c}`)));
});
console.log(`The app runs on the installed package at http://localhost:${port}, with the network shut.`);

const res = spawnSync("npx", ["--no-install", "playwright", "test", "-c", path.join(root, "e2e", "playwright.config.mjs"), ...process.argv.slice(2).filter((a) => a !== "--install-only")], {
  cwd: root,
  stdio: "inherit",
  env: { ...env, E2E_URL: `http://localhost:${port}`, E2E_REPO: repo, E2E_BIN: bin, // How to start a program with the network shut, for the walk that calls the MCP server: "@CMD" and "@ARGS" are filled in.
    E2E_OFFLINE: JSON.stringify(offline("@CMD", ["@ARGS"])) },
});
try {
  process.kill(-app.pid, "SIGTERM");
} catch {}
process.exit(res.status ?? 1);
