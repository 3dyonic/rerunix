import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CARD_TOKENS } from "../src/mcp/card-tokens";
import { appClient, cardHtml, CARD_URI, CARD_MIME } from "../src/mcp/card";
import { jobsView } from "../src/mcp/card-views";
import { toolAnswer } from "../src/mcp/answer";
import { buildMcp } from "../src/mcp/server";
import { readAppLink, writeAppLink, APP_NOT_RUNNING } from "../src/core/app-link";
import { snapshot } from "../src/core/data";
import { scan, writeScan } from "../src/core/scan";

const tokensCss = fs.readFileSync(path.join(__dirname, "..", "design-system", "build", "tokens.css"), "utf8");
const darkAt = tokensCss.indexOf("\n.dark {");

function repo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-card-"));
  fs.cpSync(path.join(__dirname, "fixtures", "repo", ".claude"), path.join(root, ".claude"), { recursive: true });
  writeScan(scan(root), root);
  return root;
}

describe("the card's design values", () => {
  it("match the design system, in light and in dark", () => {
    const value = (name: string, dark: boolean) => {
      const part = dark ? tokensCss.slice(darkAt) : tokensCss.slice(0, darkAt);
      return new RegExp(`--${name}:\\s*([^;]+);`).exec(part)?.[1].trim();
    };
    for (const [k, v] of Object.entries(CARD_TOKENS.light)) expect([k, value(k, false)]).toEqual([k, v]);
    for (const [k, v] of Object.entries(CARD_TOKENS.dark)) expect([k, value(k, true)]).toEqual([k, v]);
  });
});

describe("the card page", () => {
  it("carries the MCP Apps client inside it, with its exports turned into one local name", () => {
    const js = appClient();
    expect(js).toMatch(/\nconst RerunixApp = [\w$]+;\n$/);
    expect(js).not.toMatch(/export\s*\{[^}]*\}\s*;?\s*\nconst RerunixApp/);
    expect(js).not.toMatch(/<\/script/i);
  });

  it("is one module that parses: the card's own names never clash with the client's", async () => {
    const { execFileSync } = await import("node:child_process");
    const html = cardHtml();
    const js = html.slice(html.indexOf('<script type="module">') + '<script type="module">'.length, html.lastIndexOf("</script>"));
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rx-card-js-")), "card.mjs");
    fs.writeFileSync(f, js);
    expect(() => execFileSync(process.execPath, ["--check", f], { stdio: "pipe" })).not.toThrow();
  });

  it("loads nothing from the network and sets no HTML from the view", () => {
    const html = cardHtml();
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/import\s*\(?\s*["']https?:/);
    expect(html).not.toMatch(/\bfetch\(/);
    const script = html.slice(html.indexOf("const app = new RerunixApp"));
    expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });
});

describe("the jobs card", () => {
  it("lists every job with its skills and state, the sample size and source, and the same in plain words", () => {
    const root = repo();
    const v = jobsView(snapshot("real", root), null);
    const s = snapshot("real", root);
    expect(v.rows).toHaveLength(s.jobs.length);
    expect(v.meta).toBe(`${s.jobs.length} jobs · 0 with a best pick · from the last scan of this repo`);
    expect(v.rows[0]).toMatchObject({ badge: { tone: "warning", word: "Not run yet" } });
    expect(v.text.startsWith(`${s.jobs.length} jobs, 0 with a best pick, from the last scan of this repo.`)).toBe(true);
    for (const r of v.rows) expect(v.text).toContain(r.title);
  });

  it("says when nothing was scanned, as not checked with the reason", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rx-card-empty-"));
    const v = jobsView(snapshot("empty", empty), null);
    expect(v.notChecked).toEqual(["No jobs yet: nothing has been scanned. Run npx rerunix scan in the repo."]);
    expect(v.text).toContain("Not checked: No jobs yet");
  });
});

describe("the jobs card agrees with the job page", () => {
  it("a ranked job shows its best pick, from the same fair runs, in the card and in its plain words", async () => {
    const { saveRuns } = await import("../src/core/runs");
    const { folderRecord } = await import("../src/core/history");
    const { resolveSkillPath } = await import("../src/core/paths");
    const root = repo();
    const s = snapshot("real", root);
    const job = s.jobs.find((j) => j.claims.length >= 2)!;
    const [a, b] = job.claims.map((c) => c.skillId);
    const dir = (id: string) => path.dirname(resolveSkillPath(s.skills.find((k) => k.id === id)!.path, root));
    let n = 0;
    const run = (skill: string, side: "with" | "without", passed: number, failed: number) => ({
      skill, runId: `${skill}-${n++}`, case: "t1", source: "staged", side, loaded: side === "with", fair: true, window: { fromLine: 0, events: 1 },
      lines: [], output: null, outputTests: [], claims: [], doneSaid: [], cleanOutput: "no output", honest: null,
      totals: { passed, failed, notRun: 0 }, notRun: [], ...(side === "with" ? { folder: folderRecord(dir(skill)) } : {}),
    });
    saveRuns(a, [run(a, "with", 3, 1), run(a, "without", 1, 3)] as never, root);
    saveRuns(b, [run(b, "with", 4, 0), run(b, "without", 1, 3)] as never, root);
    const card = (toolAnswer("list_jobs", {}, "real", root) as { structuredContent: { card: { rows: { title: string; badge: { word: string } }[]; text: string } } }).structuredContent.card;
    const nameOf = (id: string) => s.skills.find((k) => k.id === id)!.name;
    expect(card.rows.find((r) => r.title === job.title)!.badge).toEqual({ tone: "success", word: `Best pick: ${nameOf(b)}` });
    expect(card.text).toContain(`${job.title} (${job.claims.map((c) => nameOf(c.skillId)).join(", ")}; best pick: ${nameOf(b)})`);
  });
});

describe("opening the app from a card", () => {
  it("links to the page in the running app, and says how to start it when it is not running", () => {
    const root = repo();
    expect(jobsView(snapshot("real", root), readAppLink(root))).toMatchObject({ appUrl: null, appNote: APP_NOT_RUNNING });
    writeAppLink("http://localhost:6060", root);
    expect(jobsView(snapshot("real", root), readAppLink(root))).toMatchObject({ appUrl: "http://localhost:6060/jobs", appNote: null });
  });

  it("ignores a record whose process is gone, and any address that is not on this machine", () => {
    const root = repo();
    writeAppLink("http://localhost:6060", root, 2 ** 22 + 12345);
    expect(readAppLink(root)).toBeNull();
    writeAppLink("http://example.com:80", root);
    expect(readAppLink(root)).toBeNull();
  });
});

describe("the server answer", () => {
  it("list_jobs keeps its JSON first, adds plain words and the card; other tools stay JSON only", () => {
    const root = repo();
    const a = toolAnswer("list_jobs", {}, "real", root) as { content: { text: string }[]; structuredContent?: { card: { view: string } } };
    expect(JSON.parse(a.content[0].text).data.jobs.length).toBeGreaterThan(0);
    expect(a.content[1].text).toMatch(/^\d+ jobs, 0 with a best pick/);
    expect(a.structuredContent?.card.view).toBe("jobs");
    const b = toolAnswer("list_sources", {}, "real", root) as { content: unknown[]; structuredContent?: unknown };
    expect(b.content).toHaveLength(1);
    expect(b.structuredContent).toBeUndefined();
  });

  it("a real MCP client sees the card on list_jobs, can read the card page, and gets the view back", async () => {
    const root = repo();
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1" });
    await Promise.all([buildMcp("real", "test", root).connect(a), client.connect(b)]);
    const tools = (await client.listTools()).tools;
    const lj = tools.find((t) => t.name === "list_jobs")!;
    expect(lj._meta).toEqual({ ui: { resourceUri: CARD_URI }, "ui/resourceUri": CARD_URI });
    expect(tools.find((t) => t.name === "get_skill")!._meta).toBeUndefined();
    const res = await client.readResource({ uri: CARD_URI });
    expect(res.contents[0]).toMatchObject({ mimeType: CARD_MIME, _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } } } });
    const call = (await client.callTool({ name: "list_jobs", arguments: {} })) as { structuredContent?: { card: { title: string } } };
    expect(call.structuredContent?.card.title).toBe("Jobs in this repo");
    await client.close();
  });
});
