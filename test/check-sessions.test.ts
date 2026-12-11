/**
 * The check command reads session logs only when the person allowed it for this repo, and then only this repo's.
 * When it may not read them, it says what it did not check instead of stating a guess.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../cli/index";
import { answerSessionLogs } from "../src/core/config";

const SKILL = `---
name: notes
description: Saves meeting notes. Use when someone asks to save notes.
allowed-tools: Read, mcp__notes__save, mcp__notes__other
---

# Notes

1. Read the notes.
2. Save them with mcp__notes__save.
`;

const toolCall = (cwd: string, tool: string, id: string) =>
  [
    { type: "user", sessionId: id, cwd, timestamp: "2026-12-01T10:00:00.000Z", message: { role: "user", content: "filler" } },
    { type: "assistant", sessionId: id, cwd, timestamp: "2026-12-01T10:00:01.000Z", message: { role: "assistant", content: [{ type: "tool_use", id: `t-${id}`, name: tool, input: {} }, { type: "text", text: "Done." }] } },
  ]
    .map((r) => JSON.stringify(r))
    .join("\n") + "\n";

async function check(args: string[]): Promise<string> {
  let out = "";
  const write = vi.spyOn(process.stdout, "write").mockImplementation((s) => ((out += String(s)), true));
  // A skill that fails exits 1: that is kept as part of the answer.
  const exit = vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
    throw new Error(`exit ${code}`);
  }) as never);
  try {
    await main(args);
  } catch (e) {
    out += `\n[${(e as Error).message}]`;
  } finally {
    write.mockRestore();
    exit.mockRestore();
    process.exitCode = undefined;
  }
  return out;
}

describe("check reads session logs only when allowed, and only this repo's", () => {
  const env = { ...process.env };
  let repo = "";
  let logs = "";
  beforeEach(() => {
    repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rx-check-")));
    fs.mkdirSync(path.join(repo, ".claude", "skills", "notes"), { recursive: true });
    fs.writeFileSync(path.join(repo, ".claude", "skills", "notes", "SKILL.md"), SKILL);
    logs = fs.mkdtempSync(path.join(os.tmpdir(), "rx-check-logs-"));
    fs.mkdirSync(path.join(logs, "here"));
    fs.mkdirSync(path.join(logs, "elsewhere"));
    fs.writeFileSync(path.join(logs, "here", "a.jsonl"), toolCall(repo, "mcp__notes__save", "a"));
    // Another repo used the other tool: this repo's check may not count it.
    fs.writeFileSync(path.join(logs, "elsewhere", "b.jsonl"), toolCall("/somewhere/else", "mcp__notes__other", "b"));
    Object.assign(process.env, { RERUNIX_ROOT: repo, RERUNIX_SESSIONS_DIR: logs, RERUNIX_CLAUDE_HOME: "off" });
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("without permission, opens no session file and says what it did not check", async () => {
    const read = vi.spyOn(fs, "readFileSync");
    let out = "";
    try {
      out = await check(["check", "notes"]);
    } finally {
      const opened = read.mock.calls.map((c) => String(c[0])).filter((f) => f.startsWith(logs));
      read.mockRestore();
      expect(opened).toEqual([]);
    }
    expect(out).toContain("Tool Read (front matter, line 4): a Claude Code tool");
    expect(out).toMatch(/Tool mcp__notes__save \(front matter, line 4\): not a Claude Code tool\. Not checked against your sessions: Rerunix may not read this repo's session logs/);
    expect(out).toMatch(/Load cost: about \d+ tokens, estimated from [\d,]+ characters; not measured: Rerunix may not read this repo's session logs/);
    expect(out).not.toMatch(/never loaded|not seen in/);
  });

  it("with permission, counts this repo's sessions and not another repo's", async () => {
    answerSessionLogs(true, repo);
    const out = await check(["check", "notes"]);
    expect(out).toContain("Tool mcp__notes__save (front matter, line 4): used in this repo's sessions");
    expect(out).toContain("Tool mcp__notes__other (front matter, line 4): not a Claude Code tool and not seen in this repo's sessions");
    expect(out).toMatch(/Load cost: .*; not measured: no load in this repo's sessions shows what it cost/);
  });
});

describe("check states no guess about front matter it could not read", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it("says the name, description, source and maker were not checked, instead of missing", async () => {
    const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rx-unread-")));
    fs.mkdirSync(path.join(repo, ".claude", "skills", "broken"), { recursive: true });
    fs.writeFileSync(path.join(repo, ".claude", "skills", "broken", "SKILL.md"), '---\nname: broken\ndescription: "an open quote\n---\n\n# Broken\n');
    Object.assign(process.env, { RERUNIX_ROOT: repo, RERUNIX_SESSIONS_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "rx-unread-logs-")), RERUNIX_CLAUDE_HOME: "off" });
    const out = await check(["check", "broken"]);
    expect(out).toContain("Not checked: the front matter does not parse, so its name, description, triggers and tools were not read");
    expect(out).toContain("Source: not checked, the front matter was not read");
    expect(out).toContain("Maker: not checked, the front matter was not read");
    expect(out).not.toMatch(/has no name|Description: 0 words|description does not say|not found: description/);
  });
});
