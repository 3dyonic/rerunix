import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, beforeEach } from "vitest";
import { acceptTest, finishPair, findLoop, ratingRate, ratePair, resetSample, scriptRate, snapshot } from "../src/core/data";
import { callTool, isToolError, MCP_TOOLS } from "../src/mcp/tools";
import { answerSessionLogs } from "../src/core/config";
import { installHooks } from "../src/core/hooks";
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
    expect(sc.rating.withSkill.points).toBe(5);
    expect(sc.rating.noSkill.points).toBe(2.5);
    expect(scriptRate(sc.script.withSkill)).toBeCloseTo(5 / 6);
    expect(ratingRate(sc.rating.withSkill)).toBe(1);
    expect(sc.status).toBe("rated");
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
      const r = callTool(t.name, { id: t.name === "get_skill" ? "write-flow-copy" : "fix-error-messages" }, "sample") as { note: string };
      expect(r.note).toMatch(/Sample data/);
    }
  });
});

describe("MCP tools for anatomy and real use", () => {
  type Answer<T> = { mode: string; data: T };
  it("get_anatomy answers with the lines of a sample skill", () => {
    const r = callTool("get_anatomy", { id: "write-flow-copy" }, "sample") as Answer<{ lines: { heldBy: string }[] }>;
    expect(r.data.lines.length).toBeGreaterThan(0);
    expect(r.data.lines.every((l) => typeof l.heldBy === "string")).toBe(true);
  });
  it("get_anatomy reads the SKILL.md in a real repo", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-mcp-"));
    fs.cpSync(path.join(__dirname, "fixtures/repo"), tmp, { recursive: true, filter: (f) => !f.includes(".rerunix") });
    writeScan(scan(tmp), tmp);
    const r = callTool("get_anatomy", { id: "write-flow-copy" }, "real", tmp) as Answer<{ lines: unknown[] }>;
    expect(r.mode).toBe("real");
    expect(r.data.lines.length).toBeGreaterThan(0);
  });
  it("get_real_use shows the sample counts with their sample size", () => {
    const r = callTool("get_real_use", { id: "write-flow-copy" }, "sample") as Answer<{ state: string; sessionsRead: number; lines: unknown[] }>;
    expect(r.data.state).toBe("seen");
    expect(r.data.sessionsRead).toBeGreaterThan(0);
    expect(r.data.lines.length).toBeGreaterThan(0);
  });
  it("get_real_use reads no session until the person allows it", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-mcp-"));
    fs.cpSync(path.join(__dirname, "fixtures/repo"), tmp, { recursive: true, filter: (f) => !f.includes(".rerunix") });
    writeScan(scan(tmp), tmp);
    const r = callTool("get_real_use", { id: "write-flow-copy" }, "real", tmp) as Answer<{ state: string; next: string; lines?: unknown }>;
    expect(r.data.state).toBe("not-allowed");
    expect(r.data.next).toMatch(/Allow button on the Rerunix card/);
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

describe("MCP get_hooks and errors", () => {
  type Answer<T> = { mode: string; data: T };
  const repo = () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-hooks-"));
    fs.cpSync(path.join(__dirname, "fixtures/repo"), tmp, { recursive: true, filter: (f) => !f.includes(".rerunix") });
    writeScan(scan(tmp), tmp);
    return tmp;
  };
  const sessions = fs.mkdtempSync(path.join(os.tmpdir(), "rx-hook-logs-"));

  it("shows which hooks are on, and reads no session until the person allows it", () => {
    const tmp = repo();
    installHooks(tmp, { bin: "/opt/rerunix/bin/rerunix.js" });
    // Should the gate ever break, the test reads an empty folder, never this machine's own logs.
    const before = process.env.RERUNIX_SESSIONS_DIR;
    process.env.RERUNIX_SESSIONS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rx-no-logs-"));
    let r: Answer<{ status: { hooks: { installed: boolean }[] }; logs: string; next: string; proof?: unknown }>;
    try {
      r = callTool("get_hooks", {}, "real", tmp) as typeof r;
    } finally {
      if (before === undefined) delete process.env.RERUNIX_SESSIONS_DIR;
      else process.env.RERUNIX_SESSIONS_DIR = before;
    }
    expect(r.data.status.hooks.every((h) => h.installed)).toBe(true);
    expect(r.data.logs).toBe("not-allowed");
    expect(r.data.next).toMatch(/hooks status --yes/);
    expect(r.data.proof).toBeUndefined();
  });

  it("once allowed, counts this repo's hook runs from the session logs", () => {
    const tmp = repo();
    answerSessionLogs(true, tmp);
    const line = (n: number, a: Record<string, unknown>) => JSON.stringify({ type: "attachment", timestamp: `2026-01-01T10:00:0${n}.000Z`, sessionId: "s1", cwd: tmp, attachment: a });
    const reply = JSON.stringify({ type: "assistant", timestamp: "2026-01-01T10:00:05.000Z", sessionId: "s1", cwd: tmp, message: { model: "m", content: [{ type: "text", text: "ok" }] } });
    fs.writeFileSync(path.join(sessions, "s1.jsonl"), [line(1, { type: "hook_success", hookEvent: "SessionStart", toolUseID: "a", command: "node /opt/rerunix/bin/rerunix.js hook session-start", exitCode: 0, durationMs: 900 }), reply].join("\n") + "\n");
    const before = process.env.RERUNIX_SESSIONS_DIR;
    process.env.RERUNIX_SESSIONS_DIR = sessions;
    try {
      const r = callTool("get_hooks", {}, "real", tmp) as Answer<{ logs: string; proof: { sessionsRead: number; hooks: { name: string; runs: number; medianMs?: number }[] } }>;
      expect(r.data.logs).toBe("read");
      expect(r.data.proof.sessionsRead).toBe(1);
      expect(r.data.proof.hooks.find((h) => h.name === "session-start")).toMatchObject({ runs: 1, medianMs: 900 });
    } finally {
      if (before === undefined) delete process.env.RERUNIX_SESSIONS_DIR;
      else process.env.RERUNIX_SESSIONS_DIR = before;
    }
  });

  it("marks a refusal or an error as one, and a result as a result", () => {
    expect(isToolError(callTool("get_skill", { id: "nope" }, "sample"))).toBe(true);
    expect(isToolError(callTool("get_hooks", {}, "sample"))).toBe(true);
    expect(isToolError(callTool("record_pair", { job: "nope" }, "sample"))).toBe(true);
    expect(isToolError(callTool("get_skill", { id: "write-flow-copy" }, "sample"))).toBe(false);
    expect(isToolError(callTool("list_skills", {}, "sample"))).toBe(false);
  });
});
