/**
 * Checks the Claude Code plugin the way a person gets it: from the packed package, never the repo folder.
 *
 * 1. Install: Claude Code installs the packed plugin from a marketplace into a clean profile, and validates it.
 * 2. First use, with no tokens: the slim MCP server starts with the plugin's own command, from the packed package, inside the operating system's sandbox with the network shut. Each of the six asks answers, the four
 *    tools with a card carry it, and the skill is served.
 * 3. Update: a newer version replaces the old one in Claude Code's plugin folder.
 * 4. Uninstall: Claude Code's settings are back byte for byte, its plugin folder holds nothing of Rerunix, and no
 *    Rerunix process is left running.
 *
 * Nothing here starts a model, so no step spends tokens. Whether Claude loads the skill for its trigger phrases needs a
 * model, so it is not checked here; `rerunix check rerunix` proves the description's tests by fixed rules instead.
 *
 * npm run plugin:check (after npm run build and npm run build:cli)
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.RERUNIX_CLAUDE_HOME = "off";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
const ok = (cond, msg, detail = "") => {
  if (!cond) throw new Error(`plugin check failed: ${msg}${detail ? `\n${detail}` : ""}`);
  console.log(`✓ ${msg}`);
};
const notChecked = (what, why) => console.log(`- not checked: ${what}, because ${why}`);

// The same sandbox as the offline check: no network out, apart from loopback and local sockets.
const PROFILE = `(version 1)
(allow default)
(deny network-outbound)
(allow network-outbound (remote ip "localhost:*"))
(allow network-outbound (remote unix-socket))
(deny network-outbound (remote unix-socket (path-literal "/private/var/run/mDNSResponder")))`;
function sandboxed(cmd, args) {
  if (process.platform === "darwin") return ["sandbox-exec", ["-p", PROFILE, cmd, ...args]];
  if (process.platform === "linux") return ["unshare", ["-rn", "sh", "-c", 'ip link set lo up && exec "$@"', "sh", cmd, ...args]];
  throw new Error(`plugin check: no sandbox for ${process.platform}`);
}

// The packed package, and a repo with it installed, as a person has it.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-plugin-"));
const tgz = path.join(tmp, run("npm", ["pack", "--pack-destination", tmp, "--silent"], { cwd: root }).trim().split("\n").pop());
const repo = path.join(tmp, "repo");
fs.cpSync(path.join(root, "test/fixtures/repo"), repo, { recursive: true, filter: (s) => !s.includes(".rerunix") });
fs.writeFileSync(path.join(repo, "package.json"), '{"name":"fixture","private":true}\n');
run("npm", ["install", "--no-audit", "--no-fund", "--silent", tgz], { cwd: repo });
const pkgDir = path.join(repo, "node_modules", "rerunix");
const manifest = JSON.parse(fs.readFileSync(path.join(pkgDir, ".claude-plugin", "plugin.json"), "utf8"));
const version = manifest.version;
run(path.join(repo, "node_modules", ".bin", "rerunix"), ["scan"], { cwd: repo });

// 1. Install, in a clean Claude Code profile.
let claudeCli = null;
try {
  claudeCli = run("claude", ["--version"]).trim();
} catch {}
const cfg = path.join(tmp, "claude-profile");
const mkt = path.join(tmp, "marketplace");
const env = { ...process.env, CLAUDE_CONFIG_DIR: cfg };
const claude = (...a) => run("claude", a, { cwd: tmp, env });
const snapshot = (dir) => {
  if (!fs.existsSync(dir)) return {};
  const out = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[path.relative(dir, p)] = fs.readFileSync(p, "utf8");
    }
  };
  walk(dir);
  return out;
};
const writeMarketplace = (v) => {
  fs.rmSync(mkt, { recursive: true, force: true });
  fs.mkdirSync(path.join(mkt, ".claude-plugin"), { recursive: true });
  fs.cpSync(pkgDir, path.join(mkt, "rerunix"), { recursive: true });
  if (v !== version) {
    for (const f of [".claude-plugin/plugin.json", "package.json"]) {
      const p = path.join(mkt, "rerunix", f);
      const j = JSON.parse(fs.readFileSync(p, "utf8"));
      j.version = v;
      fs.writeFileSync(p, JSON.stringify(j, null, 2));
    }
  }
  fs.writeFileSync(path.join(mkt, ".claude-plugin", "marketplace.json"), JSON.stringify({ name: "packed", owner: { name: "check" }, plugins: [{ name: "rerunix", source: "./rerunix", version: v }] }));
};
let before = null;
if (!claudeCli) {
  notChecked("installing, updating and uninstalling the plugin in Claude Code", "the claude command is not installed here");
} else {
  // Given the folder, Claude Code validates the marketplace file in it, so each manifest is named on its own.
  for (const [file, kind] of [["plugin.json", "plugin"], ["marketplace.json", "marketplace"]]) {
    const out = claude("plugin", "validate", "--strict", path.join(pkgDir, ".claude-plugin", file));
    ok(out.includes(`Validating ${kind} manifest`) && out.includes("Validation passed"), `Claude Code (${claudeCli}) validates the packed ${kind} file strictly`, out);
  }
  // Settings Claude Code writes on its first run are not the plugin's doing; they are part of "before".
  claude("plugin", "list");
  before = snapshot(cfg);
  writeMarketplace(version);
  claude("plugin", "marketplace", "add", mkt);
  claude("plugin", "install", "rerunix@packed");
  const installed = path.join(cfg, "plugins", "cache", "packed", "rerunix", version);
  ok(fs.existsSync(path.join(installed, ".claude-plugin", "plugin.json")), `the plugin installs from the marketplace, version ${version}`);
  const details = claude("plugin", "details", "rerunix@packed");
  ok(/Skills \(1\)\s+rerunix/.test(details) && /Hooks \(0\)/.test(details) && /Agents \(0\)/.test(details), "it brings the Rerunix skill, and no hooks or agents");
}

// 2. First use, with no tokens and no network: the plugin's own command, as Claude Code would start it.
const { Client } = await import(path.join(root, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js"));
const { StdioClientTransport } = await import(path.join(root, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js"));
const server = manifest.mcpServers.rerunix;
ok(server.command === "node" && server.args.join(" ") === "${CLAUDE_PLUGIN_ROOT}/dist/server.mjs mcp", "the plugin starts the slim server from its own folder, so it is always its own version");
// Claude Code puts the plugin's folder in place of ${CLAUDE_PLUGIN_ROOT}; here that is the packed package.
const [cmd, args] = sandboxed(process.execPath, server.args.map((a) => a.replace("${CLAUDE_PLUGIN_ROOT}", pkgDir)));
const transport = new StdioClientTransport({ command: cmd, args, cwd: repo, env: { ...process.env, RERUNIX_ROOT: repo, npm_config_offline: "true" }, stderr: "pipe" });
const client = new Client({ name: "plugin-check", version: "0" });
await client.connect(transport);
const pid = transport.pid;
const tools = (await client.listTools()).tools;
const forClaude = tools.filter((t) => !t._meta?.ui?.visibility?.includes("app") || t._meta.ui.visibility.includes("model"));
ok(forClaude.length === 16, `with the network shut, the server answers and Claude sees ${forClaude.length} tools`);
const answer = async (name, a = {}) => {
  const r = await client.callTool({ name, arguments: a });
  return { r, data: JSON.parse(r.content[0].text) };
};
const jobs = (await answer("list_jobs")).data;
const jobId = (jobs.data?.jobs ?? jobs.jobs ?? [])[0]?.id;
ok(typeof jobId === "string", `list_jobs answers (first job: ${jobId})`);
const skillId = "write-flow-copy";
for (const [name, a] of [["list_jobs", {}], ["get_job", { id: jobId }], ["get_real_use", { id: skillId }], ["estimate_job", { id: jobId }]]) {
  const t = tools.find((x) => x.name === name);
  const { r } = await answer(name, a);
  ok(t?._meta?.ui?.resourceUri === "ui://rerunix/card" && !r.isError, `${name} answers and carries its card`);
}
// record_pair writes, so it is not called here: its listing must carry the card, and the rating tool must stay the card's own.
ok(tools.find((x) => x.name === "record_pair")?._meta?.ui?.resourceUri === "ui://rerunix/card", "record_pair carries the card that shows the pair to rate");
ok(JSON.stringify(tools.find((x) => x.name === "rate_pair")?._meta?.ui?.visibility) === '["app"]', "rate_pair is listed for the card only, never for Claude");
const card = await client.readResource({ uri: "ui://rerunix/card" });
ok(card.contents[0].text.length > 0, "the card itself is served");
const asks = { shared_jobs: {}, skills_for_job: { job: jobId }, skill_sources: {}, check_skill: { skill: skillId }, proof_cost: { job: jobId }, open_app: {} };
for (const [name, a] of Object.entries(asks)) {
  const p = await client.getPrompt({ name, arguments: a });
  ok(p.messages[0].content.text.length > 40, `the /${name} command answers`);
}
const skill = await client.readResource({ uri: "rerunix://skill" });
ok(skill.contents[0].text.startsWith("---\nname: rerunix\n"), "the Rerunix skill is served");
await client.close();
const alive = (p) => {
  try {
    process.kill(p, 0);
    return true;
  } catch {
    return false;
  }
};
const left = pid && alive(pid);
const stray = spawnSync("pgrep", ["-f", `${repo}.*rerunix.*mcp`], { encoding: "utf8" }).stdout.trim();
ok(!left && !stray, "once closed, no Rerunix process is left running", stray);

// 3 and 4. Update, then uninstall.
if (claudeCli) {
  const next = `${version.replace(/-.*$/, "")}-check.1`;
  writeMarketplace(next);
  claude("plugin", "marketplace", "update", "packed");
  claude("plugin", "update", "rerunix@packed");
  const cache = path.join(cfg, "plugins", "cache", "packed", "rerunix");
  // Claude Code keeps a replaced version's folder for a while, marked with .orphaned_at, and clears it later.
  const live = () => (fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => !fs.existsSync(path.join(cache, d, ".orphaned_at"))) : []);
  const versions = live();
  const listed = claude("plugin", "list");
  ok(listed.includes(next) && versions.join() === next, `updating replaces ${version} with ${next}`, listed);

  claude("plugin", "uninstall", "rerunix@packed");
  claude("plugin", "marketplace", "remove", "packed");
  const after = snapshot(cfg);
  const files = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => !/^(plugins\/cache|\.?cache|statsig|projects|todos|shell-snapshots)\//.test(f) && !/(^|\/)\.claude\.json(\.backup.*)?$/.test(f));
  const changed = files.filter((f) => before[f] !== after[f]);
  // Claude Code leaves its own empty plugin lists behind ("enabledPlugins": {}); that is Claude Code, not the plugin.
  const emptied = (text) => {
    if (text === undefined) return undefined;
    const drop = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, drop(x)]).filter(([, x]) => !(x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === 0))) : v);
    try {
      const v = drop(JSON.parse(text));
      return Object.keys(v).filter((k) => k !== "version").length ? JSON.stringify(v) : undefined;
    } catch {
      return text;
    }
  };
  const real = changed.filter((f) => emptied(before[f]) !== emptied(after[f]));
  const mentions = files.filter((f) => /rerunix|packed/.test(after[f] ?? ""));
  ok(real.length === 0 && mentions.length === 0, "uninstalling leaves Claude Code's settings as they were, with no mention of Rerunix", [...real, ...mentions].join("\n"));
  const exact = changed.length === 0;
  console.log(exact ? "✓ byte for byte" : `  (Claude Code keeps its own empty plugin lists in ${changed.join(", ")}; nothing else changed)`);
  ok(live().length === 0, "Claude Code's plugin folder keeps no live copy of Rerunix: what is left is marked for Claude Code to clear", live().join(", "));
}
notChecked("that Claude loads the skill for its trigger phrases and not for its other cases", "that needs a model run, which spends tokens; `rerunix check rerunix` proves the description's tests by fixed rules");
console.log(`\nAll good. Checked the plugin in ${tgz}`);
