import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, beforeEach } from "vitest";
import { acceptTest, finishPair, findLoop, generalScore, ratePair, resetSample, snapshot } from "../src/core/data";
import { callTool, MCP_TOOLS } from "../src/mcp/tools";
import { parseArgs } from "../cli/index";

describe("data modes", () => {
  it("empty mode has only the repo as a source", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-"));
    const s = snapshot("real", tmp);
    expect(s.mode).toBe("empty");
    expect(s.sources).toHaveLength(1);
    expect(s.skills).toHaveLength(0);
  });

  it("rating is refused before a scan, and needs a recorded pair on a real repo", () => {
    expect(ratePair("empty", "fix-error-messages", "pair-1", "x", "skill", "met")).toMatchObject({ ok: false, status: 501 });
    expect(ratePair("real", "no-such-job", "pair-1", "x", "skill", "met")).toMatchObject({ ok: false, status: 404 });
  });
});

describe("rating loop", () => {
  beforeEach(() => resetSample());

  it("a rated pair joins the general score", () => {
    const loop = findLoop(snapshot("sample"), "fix-error-messages")!;
    const pair = loop.pairs[0];
    expect(finishPair("sample", loop.jobId, pair.id)).toMatchObject({ ok: false, status: 400 });
    for (const c of pair.criteria) {
      ratePair("sample", loop.jobId, pair.id, c.id, "skill", "met");
      ratePair("sample", loop.jobId, pair.id, c.id, "none", "partly");
    }
    expect(finishPair("sample", loop.jobId, pair.id)).toEqual({ ok: true });
    const sc = findLoop(snapshot("sample"), loop.jobId)!.scores.find((s) => s.skillId === pair.skillId)!;
    expect(sc.withSkill.humanPoints).toBe(5);
    expect(sc.noSkill.humanPoints).toBe(2.5);
    // (5 + 5) ÷ 11 vs (3 + 2.5) ÷ 11
    expect(generalScore(sc.withSkill)).toBeCloseTo(10 / 11);
    expect(generalScore(sc.noSkill)).toBeCloseTo(5.5 / 11);
    expect(sc.verdict).toBe("helps");
    expect(snapshot("sample").jobs.find((j) => j.id === loop.jobId)!.pendingRatings).toBe(2);
  });

  it("accepting a disagreement marks the test added", () => {
    expect(acceptTest("sample", "fix-error-messages", "d-useful-codes")).toEqual({ ok: true });
    expect(findLoop(snapshot("sample"), "fix-error-messages")!.disagreements[0].accepted).toBe(true);
  });
});

describe("MCP tools", () => {
  it("every tool answers and says when it is sample data", () => {
    for (const t of MCP_TOOLS) {
      const r = callTool(t.name, { id: t.name === "get_skill" ? "pdes-ux-writing" : "fix-error-messages" }, "sample") as { note: string };
      expect(r.note).toMatch(/Sample data/);
    }
  });
});

describe("CLI arguments", () => {
  it("parses commands and flags", () => {
    expect(parseArgs([])).toEqual({ cmd: "ui", flags: {} });
    expect(parseArgs(["--port", "7000", "--no-open"])).toEqual({ cmd: "ui", flags: { port: "7000", "no-open": true } });
    expect(parseArgs(["mcp", "--print-config"])).toEqual({ cmd: "mcp", flags: { "print-config": true } });
    expect(parseArgs(["--data=sample"]).flags.data).toBe("sample");
  });
});
