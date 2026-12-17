import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appPathOk, openApp, rerunixBin } from "../src/mcp/open-app";
import { writeAppLink } from "../src/core/app-link";
import { buildMcp } from "../src/mcp/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rx-open-"));

describe("Open in the app, from a chat card", () => {
  it("opens the page in the app that is already running", async () => {
    const root = tmp();
    writeAppLink("http://localhost:6061", root);
    expect(await openApp(root, "/jobs/write-docs", { bin: null })).toEqual({ url: "http://localhost:6061/jobs/write-docs", started: false });
  });

  it("only opens a page of the app, never another address", async () => {
    for (const bad of ["//evil.com", "http://evil.com", "jobs", "/a b"]) expect(appPathOk(bad)).toBe(false);
    expect(appPathOk("/skills/docx/use")).toBe(true);
    expect(await openApp(tmp(), "//evil.com", { bin: null })).toEqual({ error: "That is not a page of the Rerunix app." });
  });

  it("says so when the app can't start here, and never names a terminal command", async () => {
    const r = await openApp(tmp(), "/jobs", { bin: null });
    expect(r).toEqual({ error: "The Rerunix app could not start from here." });
    expect(JSON.stringify(r)).not.toMatch(/npx|terminal/);
  });

  it("starts from the server's own file only", () => {
    expect(rerunixBin(["node", "/no/such/server.mjs"], {})).toBeNull();
    expect(rerunixBin(["node", __filename], {})).toBeNull();
  });

  it("is a card-only tool that Claude can't call", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await buildMcp("real", "0.0.0", tmp()).connect(a);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(b);
    const t = (await client.listTools()).tools.find((x) => x.name === "open_app");
    expect(t?._meta).toMatchObject({ ui: { visibility: ["app"] } });
  });
});
