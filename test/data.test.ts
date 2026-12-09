import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, beforeEach } from "vitest";
import { acceptTest, finishPair, findLoop, generalScore, ratePair, resetSample, snapshot } from "../src/core/data";
import { callTool, MCP_TOOLS } from "../src/mcp/tools";
import { scan, writeScan } from "../src/core/scan";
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

describe("MCP tools for anatomy and real use (RER-70)", () => {
  type Answer<T> = { mode: string; data: T };
  it("get_anatomy answers with the lines of a sample skill", () => {
    const r = callTool("get_anatomy", { id: "pdes-ux-writing" }, "sample") as Answer<{ lines: { heldBy: string }[] }>;
    expect(r.data.lines.length).toBeGreaterThan(0);
    expect(r.data.lines.every((l) => typeof l.heldBy === "string")).toBe(true);
  });
  it("get_anatomy reads the SKILL.md in a real repo", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-mcp-"));
    fs.cpSync(path.join(__dirname, "fixtures/repo"), tmp, { recursive: true, filter: (f) => !f.includes(".rerunix") });
    writeScan(scan(tmp), tmp);
    const r = callTool("get_anatomy", { id: "pdes-ux-writing" }, "real", tmp) as Answer<{ lines: unknown[] }>;
    expect(r.mode).toBe("real");
    expect(r.data.lines.length).toBeGreaterThan(0);
  });
  it("get_real_use shows the sample counts with their sample size", () => {
    const r = callTool("get_real_use", { id: "pdes-ux-writing" }, "sample") as Answer<{ state: string; sessionsRead: number; lines: unknown[] }>;
    expect(r.data.state).toBe("seen");
    expect(r.data.sessionsRead).toBeGreaterThan(0);
    expect(r.data.lines.length).toBeGreaterThan(0);
  });
  it("get_real_use reads no session until the person allows it", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-mcp-"));
    fs.cpSync(path.join(__dirname, "fixtures/repo"), tmp, { recursive: true, filter: (f) => !f.includes(".rerunix") });
    writeScan(scan(tmp), tmp);
    const r = callTool("get_real_use", { id: "pdes-ux-writing" }, "real", tmp) as Answer<{ state: string; next: string; lines?: unknown }>;
    expect(r.data.state).toBe("not-allowed");
    expect(r.data.next).toMatch(/\/skills\/pdes-ux-writing\/use/);
    expect(r.data.lines).toBeUndefined();
  });
  it("both tools name the way out for an unknown skill", () => {
    for (const name of ["get_anatomy", "get_real_use"] as const) {
      const r = callTool(name, { id: "nope" }, "sample") as Answer<{ error: string }>;
      expect(r.data.error).toMatch(/list_skills/);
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
