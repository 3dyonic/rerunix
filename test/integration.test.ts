/**
 * The engine's check report reaches every way in: the CLI's --json, the app's skill API and the MCP server.
 * Each reads the same made-up repo, plus one skill written here to exercise the newer parts of the check.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { main } from "../cli/index";
import { scan, writeScan } from "../src/core/scan";
import { callTool, MCP_TOOLS } from "../src/mcp/tools";
import { GET as getSkill } from "../app/api/skills/[id]/route";
import type { ShapeResult } from "../src/core/skill-check";

const SKILL = [
  "---",
  "name: deploy-notes",
  "description: Writes release notes for a deploy. Use when the person asks for release notes.",
  "allowed-tools: Read, Bash(git log:*), Bash(ls *)",
  "version: 2",
  "---",
  "## Inputs",
  "- The release tag (optional)",
  "",
  "## Steps",
  "1. Run `git log --oneline v1..HEAD`.",
  "2. Lock the notes file with `chmod 600 notes.md`.",
  "3. Never paste a token into the notes.",
  "",
  "Example:",
  "Never mind, it failed.",
  "",
  "## Done when",
  "- Every change has an Owner",
  "- The summary is under 30 words",
  "",
  "## Output format",
  "| Change | Owner |",
  "|---|---|",
  "| [change] | [name] |",
  "",
  "See `references/style.md` for the voice.",
  "",
].join("\n");

let root = "";
const before = process.env.RERUNIX_ROOT;
beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-int-"));
  fs.cpSync(path.join(__dirname, "fixtures/repo"), root, { recursive: true, filter: (f) => !f.includes(".rerunix") });
  const dir = path.join(root, ".claude/skills/deploy-notes");
  fs.mkdirSync(path.join(dir, "references"), { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), SKILL);
  fs.writeFileSync(path.join(dir, "references/style.md"), "Plain words.\n");
  fs.writeFileSync(path.join(dir, "references/unused.md"), "Nothing points here.\n");
  writeScan(scan(root), root);
  process.env.RERUNIX_ROOT = root;
});
afterAll(() => {
  if (before === undefined) delete process.env.RERUNIX_ROOT;
  else process.env.RERUNIX_ROOT = before;
  fs.rmSync(root, { recursive: true, force: true });
});

/** What every way in must show for the skill written above. */
function expectReport(c: ShapeResult) {
  const r = c.report;
  expect(r.frontMatter?.find((f) => f.key === "version")?.status).toBe("ignored");
  expect(r.parts?.filter((p) => p.found).map((p) => p.name)).toEqual(expect.arrayContaining(["inputs", "steps", "output", "done check"]));
  expect(r.inputs?.items[0]).toMatchObject({ optional: true });
  expect(r.templates?.[0]?.tables[0]?.columns).toEqual(["Change", "Owner"]);
  // The "Never" inside the example is no rule of the skill; the one in the steps is.
  expect(r.rules?.map((x) => x.line)).toEqual([13]);
  expect(r.examples?.map((e) => e.n)).toEqual([15]);
  expect(r.done?.map((d) => d.checkable)).toEqual([["template"], ["number"]]);
  expect(r.bundle?.find((b) => b.path === "references/style.md")?.lines).toEqual([27]);
  expect(r.bundle?.find((b) => b.path === "references/unused.md")?.reached).toBe(false);
  expect(r.toolFit?.missing[0]?.commands).toEqual(["chmod 600 notes.md"]);
  expect(r.toolFit?.unusedPatterns).toEqual(["Bash(ls *)"]);
}

describe("the check report reaches the CLI, the API and the MCP server", () => {
  it("the CLI prints it with check --json", async () => {
    let out = "";
    const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => ((out += String(chunk)), true));
    try {
      await main(["check", "deploy-notes", "--json"]);
    } finally {
      write.mockRestore();
      process.exitCode = undefined;
    }
    const [c] = JSON.parse(out) as ShapeResult[];
    expect(c.skillId).toBe("deploy-notes");
    expectReport(c);
    // It scans the whole made-up repo and checks every skill in it: seconds, more on a busy machine.
  }, 30_000);

  it("the app's skill API serves it beside the anatomy, with the examples kept apart", async () => {
    const res = await getSkill(new NextRequest("http://localhost/api/skills/deploy-notes"), { params: Promise.resolve({ id: "deploy-notes" }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { mode: string; data: { check: ShapeResult; anatomy: { examples: { n: number }[] } } };
    expect(body.mode).toBe("real");
    expectReport(body.data.check);
    expect(body.data.anatomy.examples.map((e) => e.n)).toEqual([15]);
  });

  it("the MCP server lists get_check and answers with it", () => {
    expect(MCP_TOOLS.map((t) => t.name)).toContain("get_check");
    const r = callTool("get_check", { id: "deploy-notes" }, "real", root) as { mode: string; data: ShapeResult };
    expect(r.mode).toBe("real");
    expectReport(r.data);
  });

  it("a skill whose front matter does not parse is still checked, in the API and MCP alike, and says what it could not read", async () => {
    const mcp = (callTool("get_check", { id: "broken-skill" }, "real", root) as { data: ShapeResult & { error?: string } }).data;
    expect(mcp.error).toBeUndefined();
    expect(mcp.report.frontMatterUnread).toMatch(/quote/i);
    expect(mcp.fails.map((f) => f.kind)).toEqual(["yaml"]);
    const res = await getSkill(new NextRequest("http://localhost/api/skills/broken-skill"), { params: Promise.resolve({ id: "broken-skill" }) });
    const body = (await res.json()) as { data: { check: ShapeResult | null } };
    expect(body.data.check?.report.frontMatterUnread).toMatch(/quote/i);
  });

  it("the MCP server names the way out for an unknown skill and for sample data", () => {
    expect((callTool("get_check", { id: "nope" }, "real", root) as { data: { error: string } }).data.error).toMatch(/list_skills/);
    expect((callTool("get_check", { id: "pdes-ux-writing" }, "sample") as { data: { error: string } }).data.error).toMatch(/real SKILL\.md/);
  });
});
