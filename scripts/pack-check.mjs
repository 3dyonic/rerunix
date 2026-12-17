/**
 * Installs the packed tarball into an empty folder, the way a person would, and checks that
 * every command works: --version, scan, check, judge, evals export, hooks, the app on localhost and the MCP server.
 */
import { execFileSync, spawn } from "node:child_process";

// The check reads the test repo only, never this machine's own Claude Code folder.
process.env.RERUNIX_CLAUDE_HOME = "off";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const ok = (cond, msg) => {
  if (!cond) throw new Error(`pack check failed: ${msg}`);
  console.log(`✓ ${msg}`);
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-pack-"));
const tgz = run("npm", ["pack", "--pack-destination", tmp, "--silent"], root).trim().split("\n").pop();
const size = fs.statSync(path.join(tmp, tgz)).size;
ok(size > 0, `packed ${tgz} (${(size / 1e6).toFixed(1)} MB)`);
// The package is also the plugin a person installs from the marketplace, so its size has a ceiling.
const MAX_MB = 12;
ok(size <= MAX_MB * 1e6, `the package is at most ${MAX_MB} MB packed`);

const app = path.join(tmp, "app");
fs.cpSync(path.join(root, "test/fixtures/repo"), app, { recursive: true, filter: (s) => !s.includes(".rerunix") });
fs.writeFileSync(path.join(app, "package.json"), '{"name":"fixture","private":true}\n');
run("npm", ["install", "--no-audit", "--no-fund", "--silent", path.join(tmp, tgz)], app);
const bin = path.join(app, "node_modules", ".bin", "rerunix");
// The package needs no libraries: the server is one bundle and the app is a standalone build.
const installedNames = fs.readdirSync(path.join(app, "node_modules")).filter((n) => !n.startsWith("."));
ok(JSON.stringify(installedNames) === '["rerunix"]', `installing rerunix brings no other package${installedNames.length > 1 ? `: ${installedNames.join(", ")}` : ""}`);
const onDisk = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + onDisk(path.join(p, f)), 0) : fs.statSync(p).size);
const installedMb = onDisk(path.join(app, "node_modules")) / 1048576;
ok(installedMb < 60, `the whole install is ${installedMb.toFixed(1)} MB on disk`);

ok(/^\d+\.\d+\.\d+/.test(run(bin, ["--version"], app)), "rerunix --version");
ok(run(bin, ["scan"], app).includes("5 skills"), "rerunix scan reads 5 skills");
ok(fs.readdirSync(path.join(app, ".rerunix")).sort().join() === ".gitignore,scan.json,tests", "scan writes only .rerunix/scan.json, the .gitignore that keeps the folder out of git, and the frozen tests");
ok(fs.readdirSync(path.join(app, ".rerunix", "tests")).every((f) => f.endsWith(".json")), "the frozen tests folder holds only one JSON file per skill");
let unknown = 0;
try {
  run(bin, ["nope"], app);
} catch (e) {
  unknown = e.status;
}
ok(unknown === 1, "an unknown command exits 1");

// The check report: every part of the engine reaches the installed command.
const checked = JSON.parse(run(bin, ["check", "write-flow-copy", "--json"], app))[0].report;
const found = checked.parts.filter((p) => p.found).map((p) => p.name);
ok(["inputs", "steps", "output", "done check"].every((n) => found.includes(n)), "rerunix check --json shows the skill's parts");
ok(checked.frontMatter.every((f) => f.status === "acted-on"), "rerunix check --json says which front matter fields Claude Code reads");
ok(checked.rules.length === 3 && checked.done.length === 10, "rerunix check --json lists the rules and the done check");
ok(Array.isArray(checked.examples) && Array.isArray(checked.bundle) && Array.isArray(checked.toolFit.missing) && checked.inputs.items.length > 0, "rerunix check --json carries examples, bundled files, inputs and tool fit");
const fromDescription = checked.descriptionTests ?? [];
ok(fromDescription.length === 5 && fromDescription.filter((d) => d.proof.state === "proven").length === 4 && fromDescription.every((d) => d.kind === "skill-loads"), "rerunix check --json writes tests from the description's trigger phrases and jobs");

// The judge: one made-up run is scored and kept, then shown by source.
const runLog = path.join(root, "test/fixtures/sessions/-fixture-repo/followed.jsonl");
ok(/checks passed/.test(run(bin, ["judge", "write-flow-copy", "--log", runLog], app)), "rerunix judge --log scores a run from its log");
ok(fs.existsSync(path.join(app, ".rerunix/runs/write-flow-copy.json")), "the verdict is kept in .rerunix/runs");
const buckets = JSON.parse(run(bin, ["judge", "write-flow-copy", "--json"], app));
ok(buckets.find((b) => b.bucket === "staged-with")?.runs === 1, "rerunix judge --json shows the kept run by source");

// Evals export writes a suite and runs nothing.
ok(/plugin eval suite/.test(run(bin, ["evals", "export", "write-flow-copy", "--prompt", "Rewrite the error messages on the sign-up form"], app)), "rerunix evals export writes a plugin eval suite");
ok(fs.readdirSync(path.join(app, ".rerunix/evals/write-flow-copy")).length > 0, "the suite is in .rerunix/evals/<skill>");

// The hooks: install, status with no session read, a hook run, and the report the app and MCP server give.
ok(/Installed in/.test(run(bin, ["hooks", "install"], app)), "rerunix hooks install");
const hooks = JSON.parse(run(bin, ["hooks", "status", "--json"], app));
ok(hooks.status.hooks.length === 3 && hooks.status.hooks.every((h) => h.installed && h.runs) && hooks.proof === null, "rerunix hooks status --json: three hooks on, and no session read before the person allows it");
const hookOut = execFileSync(bin, ["hook", "session-start"], { cwd: app, input: "{}", encoding: "utf8" });
ok(hookOut === "" || JSON.parse(hookOut).hookSpecificOutput?.hookEventName === "SessionStart", "the installed session-start hook runs and exits 0");

const port = 6190 + Math.floor(Math.random() * 100);
const ui = spawn(bin, ["--no-open", "--port", String(port)], { cwd: app, stdio: ["ignore", "pipe", "inherit"] });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("the app did not start in 60s")), 60000);
  ui.stdout.on("data", (d) => String(d).includes("is running at") && (clearTimeout(t), resolve()));
});
try {
  for (const p of ["/jobs", "/skills", "/jobs/fix-error-messages", "/skills/write-flow-copy", "/sources", "/mcp"]) {
    const r = await fetch(`http://localhost:${port}${p}`);
    ok(r.status === 200, `GET ${p} → 200`);
  }
  const skills = await (await fetch(`http://localhost:${port}/api/skills`)).json();
  ok(skills.mode === "real" && skills.data.length === 5, "API serves the real scan");
  const one = (await (await fetch(`http://localhost:${port}/api/skills/write-flow-copy`)).json()).data;
  ok(one.check.report.done.length === 10 && Array.isArray(one.anatomy.examples), "API serves a skill's check report and its examples beside the anatomy");
  const asked = await (await fetch(`http://localhost:${port}/api/jobs`, { headers: { cookie: "rerunix-mode=sample" } })).json();
  ok(asked.sample === false && asked.mode === "real", "the made-up repo cannot be turned on in the installed app");
  const results = (await (await fetch(`http://localhost:${port}/api/results`)).json()).data;
  ok(results.judged.some((j) => j.skillId === "write-flow-copy"), "API /api/results carries the judged runs");
  const apiHooks = (await (await fetch(`http://localhost:${port}/api/hooks`)).json()).data;
  ok(apiHooks.status.hooks.every((h) => h.installed) && apiHooks.logs === "not-allowed", "API /api/hooks shows the hooks and reads no session before the person allows it");
  // The local guard: the three requests from the audit must be refused.
  const http = await import("node:http");
  const raw = (method, p, headers, body) =>
    new Promise((resolve, reject) => {
      const r = http.request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => (res.resume(), resolve(res.statusCode)));
      r.on("error", reject);
      r.end(body);
    });
  ok((await raw("POST", "/api/sources", { host: `localhost:${port}`, origin: "https://evil.example", "content-type": "text/plain" }, '{"path":"/etc"}')) === 403, "a page on another site cannot add a source → 403");
  ok((await raw("POST", "/api/scan", { host: `localhost:${port}`, origin: "https://evil.example" })) === 403, "a page on another site cannot start a scan → 403");
  ok((await raw("GET", "/api/skills", { host: `evil.example:${port}` })) === 403, "another name pointed at this machine cannot read the skills → 403");
  ok(!fs.existsSync(path.join(app, ".rerunix/config.json")), "the refused request saved nothing");
  ok((await raw("POST", "/api/scan", { host: `localhost:${port}`, origin: `http://localhost:${port}` })) === 200, "the app's own page can still start a scan");
} finally {
  ui.kill("SIGTERM");
}

const { Client } = await import(path.join(root, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js"));
const { StdioClientTransport } = await import(path.join(root, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js"));
const client = new Client({ name: "pack-check", version: "0" });
await client.connect(new StdioClientTransport({ command: bin, args: ["mcp"], cwd: app }));
const tools = await client.listTools();
const cardOnly = tools.tools.filter((t) => JSON.stringify(t._meta?.ui?.visibility) === '["app"]');
const forClaude = tools.tools.filter((t) => !cardOnly.includes(t));
ok(forClaude.length === 18 && ["get_started", "read_skills", "get_status", "get_skill_doctor", "get_hooks", "get_history", "estimate_job", "check_draft"].every((n) => forClaude.some((t) => t.name === n)), "MCP lists 18 tools for Claude, get_started, read_skills, get_status, get_skill_doctor, get_hooks, get_history, estimate_job and check_draft among them");
ok(JSON.stringify(cardOnly.map((t) => t.name).sort()) === '["answer_sessions","card_view","flag_line","open_app","rate_pair"]', "MCP has five tools only the card may call: answer_sessions, card_view, flag_line, open_app and rate_pair");
ok(/get_status/.test(client.getInstructions() ?? "") && /sends nothing off the machine/.test(client.getInstructions() ?? ""), "the MCP server tells the agent where to start and what Rerunix never does");
const icons = client.getServerVersion()?.icons ?? [];
ok(JSON.stringify(icons.map((i) => `${i.mimeType} ${i.theme}`)) === '["image/png light","image/png dark","image/svg+xml light","image/svg+xml dark"]' && icons.every((i) => i.src.startsWith(`data:${i.mimeType};base64,`)), "the installed package gives the light and dark icon, as PNG and SVG data, in its server info");
const skillPage = await client.readResource({ uri: "rerunix://skill" });
ok((skillPage.contents[0]?.text ?? "").startsWith("---\nname: rerunix\n"), "the installed package serves the Rerunix skill");
const shipped = path.join(app, "node_modules", "rerunix", "skills", "rerunix");
ok(["SKILL.md", "scripts/ready.mjs", "scripts/check-draft.mjs"].every((f) => fs.existsSync(path.join(shipped, f))), "the package ships the Rerunix skill and its scripts");
const ready = execFileSync("node", [path.join(shipped, "scripts", "ready.mjs")], { cwd: app, encoding: "utf8", env: { ...process.env, RERUNIX_ROOT: app } });
ok(/^Scanned .*: \d+ skills, \d+ jobs\./.test(ready), `the skill's ready script runs in the installed package: ${ready.split("\n")[0]}`);
const cardPage = await client.readResource({ uri: "ui://rerunix/card" });
ok(/const RerunixApp = /.test(cardPage.contents[0]?.text ?? "") && !/<script[^>]+src=/i.test(cardPage.contents[0]?.text ?? ""), "the installed package serves the card, with its client inside and nothing loaded from elsewhere");
const res = await client.callTool({ name: "list_skills", arguments: {} });
ok(JSON.parse(res.content[0].text).data.length === 5, "MCP list_skills returns the 5 skills");
const prompts = await client.listPrompts();
ok(prompts.prompts.length === 11, "MCP lists 11 prompts");
const anatomy = JSON.parse((await client.callTool({ name: "get_anatomy", arguments: { id: "write-flow-copy" } })).content[0].text).data;
ok(Array.isArray(anatomy.lines) && anatomy.lines.length > 0 && Array.isArray(anatomy.examples), "MCP get_anatomy returns the lines of a skill and its examples");
const mcpCheck = JSON.parse((await client.callTool({ name: "get_check", arguments: { id: "write-flow-copy" } })).content[0].text).data;
ok(mcpCheck.report.descriptionTests.length === 5, "MCP get_check carries the tests from the description");
ok(mcpCheck.report.rules.length === 3 && mcpCheck.report.parts.some((p) => p.name === "done check" && p.found), "MCP get_check returns the skill's check report");
const use = JSON.parse((await client.callTool({ name: "get_real_use", arguments: { id: "write-flow-copy" } })).content[0].text).data;
ok(use.state === "not-allowed", "MCP get_real_use reads no session before the person allows it");
const doc = JSON.parse((await client.callTool({ name: "get_skill_doctor", arguments: {} })).content[0].text).data;
ok(doc.state === "not-allowed", "MCP get_skill_doctor reads no session before the person allows it");
const mcpHooks = JSON.parse((await client.callTool({ name: "get_hooks", arguments: {} })).content[0].text).data;
ok(mcpHooks.status.hooks.every((h) => h.installed) && mcpHooks.logs === "not-allowed", "MCP get_hooks shows the hooks and reads no session before the person allows it");
const mcpResults = JSON.parse((await client.callTool({ name: "get_results", arguments: {} })).content[0].text).data;
ok(mcpResults.judged.some((j) => j.skillId === "write-flow-copy"), "MCP get_results carries the judged runs");
const missing = await client.callTool({ name: "get_skill", arguments: { id: "no-such-skill" } });
ok(missing.isError === true && /list_skills/.test(missing.content[0].text), "MCP marks an unknown skill as an error and names the way out");
const got = await client.getPrompt({ name: "skills_for_job", arguments: { job: "fix-error-messages" } });
ok(/get_job/.test(got.messages[0].content.text) && /fix-error-messages/.test(got.messages[0].content.text), "MCP skills_for_job prompt names the job and the tools");
const plain = await client.getPrompt({ name: "skill_sources" });
ok(/list_sources/.test(plain.messages[0].content.text), "MCP skill_sources prompt works with no argument");
const job = { id: "fix-error-messages", claims: [{ skillId: "write-flow-copy" }] };
const rec = JSON.parse(
  (await client.callTool({
    name: "record_pair",
    arguments: {
      job: job.id, skill: job.claims[0].skillId, file: "src/app.tsx",
      withSkill: [{ key: "a", text: "With the skill" }], noSkill: [{ key: "a", text: "No skill" }],
      withSkillRun: "fresh subagent, read SKILL.md first", noSkillRun: "fresh subagent, no skill", noSkillLoaded: false,
    },
  })).content[0].text,
).data;
ok(rec.saved === true && fs.existsSync(path.join(app, ".rerunix/loops", `${job.id}.json`)), "MCP record_pair saves a pair in .rerunix/loops");
await client.close();
ok(/Took 3 Rerunix hooks out/.test(run(bin, ["hooks", "uninstall"], app)), "rerunix hooks uninstall takes the three hooks out");

// The plugin: the package holds the same manifest and skill as the repo, and nothing a plugin should not carry.
const pkgDir = path.join(app, "node_modules", "rerunix");
const same = (rel) => fs.readFileSync(path.join(pkgDir, rel), "utf8") === fs.readFileSync(path.join(root, rel), "utf8");
ok(same(".claude-plugin/plugin.json") && same(".claude-plugin/marketplace.json") && same("skills/rerunix/SKILL.md"), "the package carries the plugin manifest, the marketplace file and the skill, the same as the repo");
const listAll = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "node_modules" ? [] : listAll(path.join(dir, e.name), base)) : [path.relative(base, path.join(dir, e.name))]));
const shippedFiles = listAll(pkgDir);
const unwanted = shippedFiles.filter((f) => /^(test|tests|fixtures|mock|design-system|brand|scripts|app|components|src)\/|(^|\/)fixtures\/|\.fig$|(^|\/)\.env|\.pem$|\.key$/.test(f));
ok(unwanted.length === 0, `the package holds no tests, fixtures, mock data, design files or keys${unwanted.length ? `: ${unwanted.slice(0, 5).join(", ")}` : ""}`);
const pluginManifest = JSON.parse(fs.readFileSync(path.join(pkgDir, ".claude-plugin/plugin.json"), "utf8"));
const pkgVersion = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8")).version;
ok(pluginManifest.version === pkgVersion && pluginManifest.mcpServers.rerunix.args[0] === "${CLAUDE_PLUGIN_ROOT}/dist/server.mjs", "the plugin in the package starts the slim server from its own folder");
// The slim server runs from the packed files alone, with no node_modules, the way the plugin cache holds them.
{
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-bare-"));
  fs.cpSync(pkgDir, bare, { recursive: true, filter: (src) => !path.relative(pkgDir, src).split(path.sep).includes("node_modules") });
  const slim = new Client({ name: "pack-check-slim", version: "0" });
  await slim.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(bare, "dist/server.mjs"), "mcp"], cwd: app }));
  const slimTools = (await slim.listTools()).tools;
  const status = await slim.callTool({ name: "get_status", arguments: {} });
  const cardPage = (await slim.readResource({ uri: "ui://rerunix/card" })).contents[0];
  await slim.close();
  ok(slimTools.length === tools.tools.length && status.structuredContent?.card?.view === "status" && /RerunixApp/.test(cardPage.text), `the slim server runs from the packed files with no node_modules: ${slimTools.length} tools, the status card and the card page`);
  const mb = (fs.statSync(path.join(bare, "dist/server.mjs")).size + fs.statSync(path.join(bare, "dist/mcp-app-client.js")).size) / 1048576;
  ok(mb < 4, `the slim server is small: ${mb.toFixed(1)} MB`);
}

// Install the packed plugin in a clean Claude Code profile and compare what lands with what was packed.
let claudeCli = null;
try {
  claudeCli = execFileSync("claude", ["--version"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {}
if (!claudeCli) {
  console.log("- not checked: installing the plugin in Claude Code, because the claude command is not installed here");
} else {
  const cfg = path.join(tmp, "claude-profile");
  const mkt = path.join(tmp, "marketplace");
  fs.mkdirSync(path.join(mkt, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(path.join(mkt, ".claude-plugin", "marketplace.json"), JSON.stringify({ name: "packed", owner: { name: "check" }, plugins: [{ name: "rerunix", source: path.relative(mkt, pkgDir).startsWith("..") ? pkgDir : `./${path.relative(mkt, pkgDir)}` }] }));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: cfg };
  const claude = (...a) => execFileSync("claude", a, { cwd: tmp, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  // Given the folder, Claude Code validates the marketplace file in it, so each manifest is named on its own.
  for (const [file, kind] of [["plugin.json", "plugin"], ["marketplace.json", "marketplace"]]) {
    const out = claude("plugin", "validate", "--strict", path.join(pkgDir, ".claude-plugin", file));
    ok(out.includes(`Validating ${kind} manifest`) && out.includes("Validation passed"), `Claude Code's strict validation passes on the packed ${kind} file`);
  }
  // A marketplace takes a folder inside it, so the packed plugin is copied in.
  fs.cpSync(pkgDir, path.join(mkt, "rerunix"), { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(mkt, ".claude-plugin", "marketplace.json"), "utf8"));
  m.plugins[0].source = "./rerunix";
  fs.writeFileSync(path.join(mkt, ".claude-plugin", "marketplace.json"), JSON.stringify(m));
  claude("plugin", "marketplace", "add", mkt);
  claude("plugin", "install", "rerunix@packed");
  const installed = path.join(cfg, "plugins", "cache", "packed", "rerunix", pkgVersion);
  const want = ["SKILL.md", "scripts/ready.mjs", "scripts/check-draft.mjs"].map((f) => `skills/rerunix/${f}`).concat(".claude-plugin/plugin.json");
  ok(want.every((f) => fs.existsSync(path.join(installed, f)) && fs.readFileSync(path.join(installed, f), "utf8") === fs.readFileSync(path.join(pkgDir, f), "utf8")), "installing it in a clean Claude Code gives the same manifest and skill files as the package");
  ok(/Skills \(1\)\s+rerunix/.test(claude("plugin", "details", "rerunix@packed")), "Claude Code lists the Rerunix skill from the installed plugin, and no other");
  claude("plugin", "uninstall", "rerunix@packed");
  ok(!/rerunix@packed/.test(claude("plugin", "list")), "uninstalling takes the plugin out");
}

console.log(`\nAll good. Installed from ${path.join(tmp, tgz)}`);
