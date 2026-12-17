import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_TOOLS } from "../src/mcp/tools";

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".claude-plugin", "plugin.json"), "utf8"));
const toolNames = new Set<string>(MCP_TOOLS.map((t) => t.name));
const commands = Object.entries(manifest.commands ?? {}) as [string, { description: string; content: string; allowedTools: string[]; argumentHint?: string }][];

describe("the plugin's slash commands", () => {
  it("gives /rerunix:status, /rerunix:jobs, /rerunix:check and /rerunix:prove", () => {
    expect(commands.map(([name]) => name)).toEqual(["status", "jobs", "check", "prove"]);
  });

  it.each(commands)("%s names only real Rerunix tools, and may call each one it names under both server names", (_name, c) => {
    const named = [...c.content.matchAll(/\b((?:get|list|estimate|check|record)_[a-z_]+)\b/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(0);
    for (const t of named) expect([t, toolNames.has(t)]).toEqual([t, true]);
    const allowed = [...new Set(named)].flatMap((t) => [`mcp__rerunix__${t}`, `mcp__plugin_rerunix_rerunix__${t}`]);
    expect([...c.allowedTools].sort()).toEqual(allowed.sort());
  });

  it.each(commands)("%s runs nothing on its own and writes no verdict", (_name, c) => {
    expect(c.allowedTools.every((t) => t.startsWith("mcp__"))).toBe(true);
    expect(c.content).not.toMatch(/record_pair|Bash|npx rerunix (?:judge|evals)/);
    expect(c.description.length).toBeGreaterThan(30);
    if (c.content.includes("$ARGUMENTS")) expect(c.argumentHint).toBeTruthy();
  });
});
