/**
 * Takes the listing screenshots from the real card and the real app, both on the sample data.
 * Nothing is drawn by hand: the card is the page the MCP server serves, fed the answer its own
 * tool gives, and the ranking is the job page of the running app. Each image says sample data.
 * Run after `npm run build` and `npm run build:cli`. Images go to assets/listing/.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "assets", "listing");
fs.mkdirSync(out, { recursive: true });

const env = { ...process.env, RERUNIX_DEV_SAMPLE: "1", RERUNIX_DATA: "sample", RERUNIX_CLAUDE_HOME: "off" };
const work = fs.mkdtempSync(path.join(os.tmpdir(), "rerunix-listing-"));
const bin = path.join(root, "bin/rerunix.js");

// The app runs first, so the cards link to it the way they do for a person.
const port = 6400 + Math.floor(Math.random() * 50);
const ui = spawn(process.execPath, [bin, "--no-open", "--port", String(port)], { cwd: work, stdio: ["ignore", "pipe", "inherit"], env: { ...env, RERUNIX_DATA: "" } });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("the app did not start in 60s")), 60000);
  ui.stdout.on("data", (d) => String(d).includes("is running at") && (clearTimeout(t), resolve()));
});
// Stops the app on any way out, a failed check included.
process.on("exit", () => ui.kill("SIGTERM"));

// The card and the answers it shows, from the MCP server itself.
const { Client } = await import(path.join(root, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js"));
const { StdioClientTransport } = await import(path.join(root, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js"));
const client = new Client({ name: "listing", version: "0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin, "mcp"], cwd: work, env }));
const card = (await client.readResource({ uri: "ui://rerunix/card" })).contents[0].text;
const view = async (args) => (await client.callTool({ name: "card_view", arguments: args })).structuredContent;
const answers = { jobs: await view({ view: "jobs" }), rate: await view({ view: "rate", id: "fix-error-messages" }) };
await client.close();
for (const [k, a] of Object.entries(answers)) {
  if (!a?.card || !/sample/i.test(JSON.stringify(a.card))) throw new Error(`The ${k} card does not say it is sample data.`);
  if (!a.card.appUrl) throw new Error(`The ${k} card does not link to the running app.`);
}

// A host with only what the card needs: it answers the card's hello, then hands it the tool answer.
const host = (answer) => `<!doctype html><html><body style="margin:0;background:#fff">
<iframe id="c" style="display:block;border:0;width:100%;height:200px"></iframe>
<script>
const f = document.getElementById("c");
const answer = ${JSON.stringify(answer)};
const send = (m) => f.contentWindow.postMessage({ jsonrpc: "2.0", ...m }, "*");
addEventListener("message", (e) => {
  if (e.source !== f.contentWindow) return;
  const m = e.data || {};
  if (m.method === "ui/initialize") send({ id: m.id, result: { protocolVersion: m.params.protocolVersion, hostInfo: { name: "listing", version: "0" }, hostCapabilities: {}, hostContext: { theme: "light", displayMode: "inline" } } });
  else if (m.method === "ui/notifications/initialized") {
    send({ method: "ui/notifications/tool-input", params: { arguments: {} } });
    send({ method: "ui/notifications/tool-result", params: { content: [{ type: "text", text: "" }], structuredContent: answer } });
    setTimeout(() => (document.body.dataset.ready = "1"), 300);
  } else if (m.method === "ui/notifications/size-changed" && m.params.height) f.style.height = m.params.height + "px";
  else if (m.id != null) send({ id: m.id, result: {} });
});
f.srcdoc = ${JSON.stringify(card).replace(/<\/script/gi, "<\\/script")};
</script></body></html>`;

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
async function shootCard(name, answer) {
  const page = await browser.newPage({ viewport: { width: 560, height: 800 }, deviceScaleFactor: 2 });
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.setContent(host(answer));
  await page.waitForSelector("body[data-ready='1']");
  const frame = page.frames().find((f) => f !== page.mainFrame());
  if (await frame.getByText("Loading…").count()) throw new Error(`The ${name} card did not draw.`);
  await page.locator("#c").screenshot({ path: path.join(out, name) });
  await page.close();
}
await shootCard("1-jobs-card.png", answers.jobs);
await shootCard("2-rate-pair-card.png", answers.rate);

// The ranking: the job page of the running app, on the sample data, with its sample banner.
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: "rerunix-mode", value: "sample", url: `http://localhost:${port}` }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`ranking: ${e.message}`));
  await page.goto(`http://localhost:${port}/jobs/fix-error-messages`, { waitUntil: "networkidle" });
  if (!(await page.getByText(/sample data/i).count())) throw new Error("The job page does not say it is sample data.");
  await page.screenshot({ path: path.join(out, "3-ranking.png") });
  await ctx.close();
} finally {
  ui.kill("SIGTERM");
  await browser.close();
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`Listing screenshots in ${path.relative(root, out)}/`);
