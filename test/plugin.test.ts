import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_TOOLS } from "../src/mcp/tools";
import { BRAND_NAME, ONE_LINE } from "../src/brand";
import { buildMcp } from "../src/mcp/server";
import { MCP_PROMPTS, slashCommand } from "../src/mcp/prompts";

const here = path.join(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(here, ".claude-plugin", "plugin.json"), "utf8"));
const marketplace = JSON.parse(fs.readFileSync(path.join(here, ".claude-plugin", "marketplace.json"), "utf8"));
const toolNames = new Set<string>(MCP_TOOLS.map((t) => t.name));

describe("the Rerunix plugin", () => {
  it("has a manifest with the package's name, version, licence and repository", () => {
    expect(manifest).toMatchObject({ name: pkg.name, version: pkg.version, license: pkg.license, repository: "https://github.com/3dyonic/rerunix" });
    expect(manifest.description.length).toBeGreaterThan(40);
    expect(manifest.author?.name).toBe("Rerunix");
  });

  it("starts the slim MCP server from its own folder, so the plugin and its server are always one version", () => {
    expect(manifest.mcpServers).toEqual({ rerunix: { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/dist/server.mjs", "mcp"] } });
    expect(JSON.stringify(manifest)).not.toMatch(/@latest|npx/);
    expect(pkg.files).toContain("dist/");
    expect(pkg.scripts["build:cli"]).toMatch(/scripts\/build-server\.mjs/);
  });

  it("has a marketplace entry that installs the published package of the same version", () => {
    expect(marketplace.name).toBe("rerunix");
    expect(marketplace.plugins).toHaveLength(1);
    const entry = marketplace.plugins[0];
    expect(entry).toMatchObject({ name: manifest.name, version: pkg.version, description: manifest.description, license: pkg.license });
    expect(entry.source).toEqual({ source: "npm", package: pkg.name, version: pkg.version });
    expect(pkg.files).toContain(".claude-plugin/");
  });

  it("says the same name and one line in the package, the plugin, the marketplace, the server, the app and the README", () => {
    expect(pkg.description).toBe(ONE_LINE);
    expect(manifest.description).toBe(ONE_LINE);
    expect(marketplace.plugins[0].description).toBe(ONE_LINE);
    const info = (buildMcp("real", pkg.version).server as unknown as { _serverInfo: Record<string, string> })._serverInfo;
    expect(info).toMatchObject({ name: "rerunix", title: BRAND_NAME, description: ONE_LINE, version: pkg.version });
    expect(fs.readFileSync(path.join(here, "app", "layout.tsx"), "utf8")).toMatch(/description: ONE_LINE/);
    const readme = fs.readFileSync(path.join(here, "README.md"), "utf8");
    for (const sentence of ONE_LINE.split(/(?<=\?) /)) expect([sentence, readme.includes(sentence)]).toEqual([sentence, true]);
    expect(ONE_LINE).not.toContain("\u2014");
  });

  it("tells a person how to add the plugin, with the marketplace and plugin names that exist", () => {
    const readme = fs.readFileSync(path.join(here, "README.md"), "utf8");
    expect(readme).toContain("claude plugin marketplace add 3dyonic/rerunix");
    expect(readme).toContain(`claude plugin install ${manifest.name}@${marketplace.name}`);
    expect(readme).toContain(`claude plugin uninstall ${manifest.name}@${marketplace.name}`);
  });

  it("carries no hooks until uninstall can give the settings back exactly", () => {
    expect(manifest.hooks).toBeUndefined();
    expect(fs.existsSync(path.join(here, "hooks", "hooks.json"))).toBe(false);
  });

  it("gives one slash command for each of the six asks, through the server's prompts", () => {
    const ask: Record<string, { prompt: string; tools: string[] }> = {
      jobs: { prompt: "shared_jobs", tools: ["list_jobs"] },
      choose: { prompt: "skills_for_job", tools: ["get_job"] },
      skills: { prompt: "skill_sources", tools: ["list_skills"] },
      check: { prompt: "check_skill", tools: ["get_check", "get_real_use"] },
      prove: { prompt: "proof_cost", tools: ["estimate_job"] },
      open: { prompt: "open_app", tools: [] },
    };
    for (const [name, { prompt, tools }] of Object.entries(ask)) {
      const p = MCP_PROMPTS.find((x) => x.name === prompt);
      expect([name, !!p]).toEqual([name, true]);
      const text = p!.text({ job: "j", skill: "s" });
      for (const t of tools) expect([name, t, text.includes(t)]).toEqual([name, t, true]);
      for (const m of text.matchAll(/\b((?:get|list|estimate|check|record)_[a-z_]+)\b/g)) expect([name, m[1], toolNames.has(m[1])]).toEqual([name, m[1], true]);
      expect(slashCommand(p!)).toBe(`/mcp__rerunix__${prompt}`);
    }
  });

  it("no prompt starts a proof, allows reading sessions or spends tokens on its own", () => {
    for (const p of MCP_PROMPTS) {
      const text = p.text({ job: "j", skill: "s" });
      expect([p.name, /--yes|evals export|hooks install/.test(text)]).toEqual([p.name, false]);
    }
    expect(MCP_PROMPTS.find((p) => p.name === "proof_cost")!.text({ job: "j" })).toMatch(/Do not run any of the commands yourself/);
    expect(MCP_PROMPTS.find((p) => p.name === "open_app")!.text({})).toMatch(/this machine only/);
  });

  it("no plugin text uses an em-dash or links anywhere but the project", () => {
    for (const text of [JSON.stringify(manifest), JSON.stringify(marketplace), ...MCP_PROMPTS.map((p) => p.text({ job: "j", skill: "s" }) + p.description)]) {
      expect(text).not.toContain("—");
      // The only links are the project's own.
      for (const m of text.matchAll(/https?:\/\/[^\s"')]+/g)) expect(m[0]).toMatch(/^https:\/\/(rerunix\.dev|github\.com\/3dyonic\/rerunix)/);
    }
  });
});
