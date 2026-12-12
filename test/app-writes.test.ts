import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { POST as postMode } from "../app/api/mode/route";
import { POST as postRun } from "../app/api/jobs/[id]/run/route";
import { POST as postTests } from "../app/api/jobs/[id]/tests/route";
import { POST as postSessions } from "../app/api/sessions/route";
import { POST as postSources } from "../app/api/sources/route";
import { callTool, MCP_TOOLS } from "../src/mcp/tools";
import { scan, writeScan } from "../src/core/scan";

const fixture = path.join(__dirname, "fixtures", "repo");
const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

function realRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-writes-"));
  fs.cpSync(path.join(fixture, ".claude"), path.join(root, ".claude"), { recursive: true });
  writeScan(scan(root), root);
  process.env.RERUNIX_ROOT = root;
  process.env.RERUNIX_SESSIONS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rx-writes-logs-"));
  return root;
}

const req = (url: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", cookie: "rerunix-mode=real" } });

describe("Claude can't confirm a proof, and the app writes only where a person acts", () => {
  it("no tool Claude can call starts or confirms a proof run", () => {
    expect(MCP_TOOLS.map((t) => t.name).filter((n) => /stage|prove|proof|confirm|run_/i.test(n))).toEqual([]);
    const root = realRepo();
    for (const t of MCP_TOOLS) if (t.name !== "record_pair") callTool(t.name, { id: "pdes-ux-writing" }, "real", root);
    for (const dir of ["stage", "runs", "evals"]) expect(fs.existsSync(path.join(root, ".rerunix", dir)), dir).toBe(false);
  });

  it("refuses writes on routes no screen uses", async () => {
    realRepo();
    const refused = [await postMode(), await postRun(), await postTests()];
    for (const r of refused) {
      expect(r.status).toBe(405);
      expect(await r.json()).toMatchObject({ error: "read-only" });
    }
  });

  it("still takes the writes a person makes in the app: the session answer and sources", async () => {
    const root = realRepo();
    expect((await postSessions(req("/api/sessions", { allowed: false }))).status).toBe(200);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "rx-writes-src-"));
    expect((await postSources(req("/api/sources", { path: folder }))).status).not.toBe(405);
    expect(fs.existsSync(path.join(root, ".rerunix"))).toBe(true);
  });
});
