/**
 * Proves three of Rerunix's promises on the installed package, as a person would run it:
 *
 * 1. It sends nothing off the machine. Every command, the app and the MCP server run inside the operating system's
 *    sandbox with the network shut, apart from this machine's own loopback. Before that, a canary proves the sandbox
 *    really blocks. Every Node process also logs each connection, lookup, request and program it tries, so an attempt
 *    shows even when the code swallows the refusal.
 * 2. It never keeps what the person typed. The repo's session logs include one with a different word planted in every
 *    place a log can hold a person's words. No answer and no saved file may hold any of them.
 * 3. The same input gives the same output. The whole run happens twice, in separate processes, from a fresh copy at
 *    the same path, in another time zone and language. Every answer and every saved file must match byte for byte.
 *    The clock is the one input fixed for both runs.
 *
 * npm run offline:check (after npm run build:cli)
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LEAK_SIGNS, TYPED_PLACES, typedSession } from "./typed-places.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const here = path.join(root, "scripts", "offline");
const ok = (cond, msg, detail = "") => {
  if (!cond) throw new Error(`offline check failed: ${msg}${detail ? `\n${detail}` : ""}`);
  console.log(`✓ ${msg}`);
};

// The operating system's sandbox: no network out, apart from loopback and local sockets. Name lookups are shut too.
const PROFILE = `(version 1)
(allow default)
(deny network-outbound)
(allow network-outbound (remote ip "localhost:*"))
(allow network-outbound (remote unix-socket))
(deny network-outbound (remote unix-socket (path-literal "/private/var/run/mDNSResponder")))`;
function sandboxed(cmd, args) {
  if (process.platform === "darwin") return ["sandbox-exec", ["-p", PROFILE, cmd, ...args]];
  if (process.platform === "linux") return ["unshare", ["-rn", "sh", "-c", 'ip link set lo up && exec "$@"', "sh", cmd, ...args]];
  throw new Error(`offline check: no sandbox for ${process.platform}`);
}
const runIn = (cmd, args, opts) => {
  const [c, a] = sandboxed(cmd, args);
  return spawnSync(c, a, { encoding: "utf8", ...opts });
};

// 0. The canary: in the sandbox, a connection out must be refused at once, and loopback must still work.
const canary = `
import net from "node:net";
const out = await new Promise((done) => {
  const s = net.connect({ host: "192.0.2.1", port: 443 });
  const t = setTimeout(() => { s.destroy(); done("timed out, so not refused"); }, 4000);
  s.on("connect", () => { clearTimeout(t); s.destroy(); done("connected"); });
  s.on("error", (e) => { clearTimeout(t); done(e.code); });
});
const local = await new Promise((done) => {
  const srv = net.createServer((c) => c.end("hi")).listen(0, "127.0.0.1", () => {
    net.connect(srv.address().port, "127.0.0.1").on("data", () => { srv.close(); done("ok"); }).on("error", (e) => done(e.code));
  });
});
console.log(JSON.stringify({ out, local }));`;
const c = runIn(process.execPath, ["--input-type=module", "-e", canary], {});
let seen = {};
try {
  seen = JSON.parse(c.stdout.trim().split("\n").pop());
} catch {
  /* reported below */
}
ok(["EPERM", "EACCES", "ENETUNREACH"].includes(seen.out), `the sandbox refuses a connection out (${seen.out})`, c.stderr);
ok(seen.local === "ok", "the sandbox still lets the app talk to itself on this machine", c.stderr);

// 1. The package, installed from its tarball into a copy of the test repo. The install itself runs outside the sandbox.
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-offline-")));
const tgz = execFileSync("npm", ["pack", "--pack-destination", base, "--silent"], { cwd: root, encoding: "utf8" }).trim().split("\n").pop();
const pristine = path.join(base, "pristine");
fs.cpSync(path.join(root, "test/fixtures/repo"), pristine, { recursive: true, filter: (s) => !s.includes(".rerunix") });
fs.writeFileSync(path.join(pristine, "package.json"), '{"name":"fixture","private":true}\n');
execFileSync("npm", ["install", "--no-audit", "--no-fund", "--silent", path.join(base, tgz)], { cwd: pristine, stdio: ["ignore", "ignore", "inherit"] });
console.log(`✓ installed ${tgz}`);

// The repo every run uses: the same path each time.
const repo = path.join(base, "repo");
const bin = path.join(repo, "node_modules", ".bin", "rerunix");

// Its session logs: the made-up ones, moved to this repo, and the one with every typed place planted.
const logs = path.join(base, "logs");
const project = path.join(logs, repo.replace(/[/.]/g, "-"));
const copyLogs = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.isDirectory()) copyLogs(path.join(from, e.name), path.join(to, e.name));
    else fs.writeFileSync(path.join(to, e.name), fs.readFileSync(path.join(from, e.name), "utf8").replaceAll("/fixture/repo", repo));
  }
};
copyLogs(path.join(root, "test/fixtures/sessions/-fixture-repo"), project);
const planted = path.join(project, "s-typed-everywhere.jsonl");
fs.writeFileSync(planted, typedSession(repo, "pdes-ux-writing"));
const logText = fs.readFileSync(planted, "utf8");
ok(Object.values(TYPED_PLACES).every((m) => logText.includes(m)), `a session log holds a planted word in each of the ${Object.keys(TYPED_PLACES).length} places a person's words can sit`);

const port = await new Promise((done) => {
  const s = net.createServer().listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => done(String(p)));
  });
});

// 2. The run, twice: separate processes, a fresh copy at the same path, another time zone and language.
const runs = [
  { TZ: "UTC", LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" },
  { TZ: "Pacific/Auckland", LANG: "de_DE.UTF-8", LC_ALL: "de_DE.UTF-8" },
];
const outs = [];
const watched = [];
for (const [i, place] of runs.entries()) {
  fs.rmSync(repo, { recursive: true, force: true });
  fs.cpSync(pristine, repo, { recursive: true, verbatimSymlinks: true });
  const out = path.join(base, `out-${i + 1}`);
  const log = path.join(base, `watch-${i + 1}.log`);
  fs.writeFileSync(log, "");
  const env = {
    ...process.env,
    ...place,
    NODE_OPTIONS: `--import ${pathToFileURL(path.join(here, "watch.mjs")).href}`,
    RX_WATCH_LOG: log,
    RX_FIXED_NOW: "2030-01-01T12:00:00.000Z",
    RERUNIX_CLAUDE_HOME: "off",
    RERUNIX_SESSIONS_DIR: logs,
    NEXT_TELEMETRY_DISABLED: "1",
  };
  delete env.RERUNIX_ROOT;
  const r = runIn(process.execPath, [path.join(here, "drive.mjs"), bin, repo, out, planted, port], { cwd: repo, env, timeout: 15 * 60 * 1000 });
  ok(r.status === 0, `run ${i + 1} (${place.TZ}, ${place.LANG}) finished inside the sandbox`, `${r.stdout}\n${r.stderr}`);
  const failed = JSON.parse(fs.readFileSync(path.join(out, "failed"), "utf8"));
  ok(!failed.length, `run ${i + 1}: every command, page, API route and MCP tool answered`, failed.join("\n"));
  // Every file the run left in the repo, apart from the installed package.
  const walk = (dir, rel = "") =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const r = path.join(rel, e.name);
      if (r === "node_modules") return [];
      return e.isDirectory() ? walk(path.join(dir, e.name), r) : [r];
    });
  for (const f of walk(repo)) {
    const dst = path.join(out, "repo-files", f);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(repo, f), dst);
  }
  outs.push(out);
  watched.push(fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
}

// 3. Nothing was even tried: no connection, lookup, request or UDP send off this machine.
const all = watched.flat();
ok(all.some((w) => w.what === "connect-local" || w.what === "fetch-local"), "the watch saw the app's own traffic on this machine, so it was watching");
const out = all.filter((w) => ["connect", "dns", "udp", "fetch"].includes(w.what));
ok(!out.length, "no process tried to reach the network: no connection, lookup, request or UDP send", out.map((w) => `${w.what} ${w.target}`).join("\n"));
const programs = [...new Set(all.filter((w) => w.what === "program").map((w) => w.target))];
const allowed = (p) => p === bin || p === "git" || p === process.execPath;
ok(programs.every(allowed), `the only programs started were Rerunix itself and git (${programs.map((p) => path.basename(p)).join(", ")})`, programs.filter((p) => !allowed(p)).join("\n"));

// 4. None of the planted words reached any answer or any saved file, and the planted session was really read.
const filesOf = (dir) => (fs.readdirSync(dir, { recursive: true })).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
const sessionsJson = JSON.parse(fs.readFileSync(path.join(outs[0], "cli_sessions_--json"), "utf8").replace(/^exit \d+\n/, ""));
// The planted session is the only one dated 2026-12-02, and in it Claude loads the skill.
const read = sessionsJson.find((s) => s.date === "2026-12-02");
ok(read?.loaded?.some((l) => l.name === "pdes-ux-writing") && read.notRead === 0, `the session with the planted words was read, all ${read?.lines} lines of it`);
const leaks = [];
for (const dir of outs)
  for (const f of filesOf(dir)) {
    const text = fs.readFileSync(f, "latin1");
    for (const sign of LEAK_SIGNS) if (text.includes(sign)) leaks.push(`${path.relative(base, f)}: ${Object.entries(TYPED_PLACES).find(([, m]) => text.includes(m))?.[0] ?? sign}`);
  }
ok(!leaks.length, `no answer and no saved file holds a word the person typed (${filesOf(outs[0]).length} files searched per run)`, leaks.join("\n"));

// 5. The two runs match byte for byte.
const names = (dir) => filesOf(dir).map((f) => path.relative(dir, f)).sort();
const [a, b] = outs.map(names);
ok(JSON.stringify(a) === JSON.stringify(b), `both runs wrote the same ${a.length} answers and files`, `${a.filter((x) => !b.includes(x)).join(", ")} | ${b.filter((x) => !a.includes(x)).join(", ")}`);
const differ = a.filter((f) => !fs.readFileSync(path.join(outs[0], f)).equals(fs.readFileSync(path.join(outs[1], f))));
const firstDiff = (f) => {
  const x = fs.readFileSync(path.join(outs[0], f), "utf8").split("\n");
  const y = fs.readFileSync(path.join(outs[1], f), "utf8").split("\n");
  const i = x.findIndex((l, k) => l !== y[k]);
  return `${f}, line ${i + 1}:\n  ${x[i]?.slice(0, 200)}\n  ${y[i]?.slice(0, 200)}`;
};
ok(!differ.length, "the same input gave the same output, byte for byte, in another time zone and language", differ.slice(0, 5).map(firstDiff).join("\n"));

fs.rmSync(base, { recursive: true, force: true });
console.log("All good.");
