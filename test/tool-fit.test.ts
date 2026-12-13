import { describe, expect, it } from "vitest";
import { frontMatterBlock, readAnatomy } from "../src/core/anatomy";
import { toolFit } from "../src/core/tool-fit";

const fit = (md: string) => toolFit(readAnatomy({ skillId: "x", markdown: md }), md, frontMatterBlock(md.split("\n")).data);
const skill = (tools: string, body: string[]) => ["---", "name: x", "description: y", tools, "---", ...body, ""].join("\n");

describe("allowed tools fit what the skill does", () => {
  it("finds a command the list leaves out, and a pattern nothing uses", () => {
    const f = fit(skill("allowed-tools: Read, Bash(git:*), Bash(ls *)", ["## Steps", "1. Run `git status --short`.", "2. Lock it down with `chmod 600 .env`.", "```bash", "git diff --stat", "```"]));
    expect(f.missing.map((m) => [m.tool, m.commands, m.lines])).toEqual([["Bash", ["chmod 600 .env"], [8]]]);
    expect(f.unusedPatterns).toEqual(["Bash(ls *)"]);
    expect(f.notChecked).toEqual(["Read"]);
  });

  it("calls plain Bash wider than needed, and an MCP tool the skill never names unused", () => {
    const f = fit(skill("allowed-tools: Bash, mcp__lint__audit, mcp__lint__explain", ["Run `npx lint .` then `audit` the page."]));
    expect(f.wideBash).toEqual(["npx"]);
    expect(f.unused).toEqual(["mcp__lint__explain"]);
    expect(f.missing).toEqual([]);
  });

  it("a tool listed under two server names, by hand and from a plugin, is used under both", () => {
    const f = fit(skill("allowed-tools: mcp__lint__audit, mcp__plugin_lint_lint__audit, mcp__plugin_lint_lint__explain", ["Run `audit` on the page."]));
    // Near miss: the plugin's other tool, which no step names, is still unused.
    expect(f.unused).toEqual(["mcp__plugin_lint_lint__explain"]);
  });

  it("leaves out commands ruled out, handed to the person, or shown as examples", () => {
    const f = fit(
      skill("allowed-tools: Read", [
        "Run no interpreter: no `python3`, `node` or the like.",
        "",
        "To see more, run these in your own shell: `kubectl get pods`.",
        "",
        "Example: `rm -rf build`",
        "",
        "Use `python` in place of `python3` if that fails.",
      ]),
    );
    expect(f.uses.find((u) => u.tool === "Bash")?.commands).toEqual(["python"]);
    expect(f.missing.map((m) => m.commands)).toEqual([["python"]]);
  });

  it("says nothing is missing when no list is set, and answers the same twice", () => {
    const md = skill("", ["Run `git log`."]);
    expect(fit(md).missing).toEqual([]);
    expect(JSON.stringify(fit(md))).toBe(JSON.stringify(fit(md)));
  });
});
