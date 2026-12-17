/**
 * The chat card: one page the host shows inline under a Rerunix tool answer. It carries the official MCP Apps client
 * inside it and loads nothing from the network. It reads the view from the tool result and only ever sets text, so
 * nothing from a skill file can run as code. The logo is the brand file, written into the page once. Buttons open the matching page in the Rerunix app, through the host.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { brandDir, ICON_FILES } from "./icons";
import { CARD_FONT, CARD_TOKENS } from "./card-tokens";

export const CARD_URI = "ui://rerunix/card";
export const CARD_MIME = "text/html;profile=mcp-app";
/** The tool the card calls to open another view. */
export const CARD_VIEW_TOOL = "card_view";
/** The tool the card calls to flag a line. */
export const FLAG_LINE_TOOL = "flag_line";
/** The tool the card calls to save one rating for a pair. */
export const RATE_PAIR_TOOL = "rate_pair";
/** The tool the card calls when the person allows reading past sessions, or says no. */
export const ANSWER_SESSIONS_TOOL = "answer_sessions";
/** The tool the card calls for Read my skills. Claude can call it too. */
/** The tool the card calls to open a page in the Rerunix app, starting the app when it is not running. Only the card calls it. */
export const OPEN_APP_TOOL = "open_app";
export const SCAN_TOOL = "read_skills";

/** What a tool needs so the host shows the card under its answer. Both keys: older hosts read the second. */
export const CARD_TOOL_META = { ui: { resourceUri: CARD_URI }, "ui/resourceUri": CARD_URI } as const;

/** The resource's own settings: a border, and a content policy that allows no outside address at all. */
export const CARD_RESOURCE_META = { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } } } as const;

/** The MCP Apps client's file: beside the slim server when it runs as one bundle, else from the installed package. */
function appClientFile(): string {
  const beside = path.join(path.dirname(fileURLToPath(import.meta.url)), "mcp-app-client.js");
  return fs.existsSync(beside) ? beside : createRequire(import.meta.url).resolve("@modelcontextprotocol/ext-apps/app-with-deps");
}

/** The MCP Apps client as a plain script: the package's bundle, with its exports turned into one local name. */
export function appClient(): string {
  const src = fs.readFileSync(appClientFile(), "utf8");
  const m = /export\s*\{([^}]*)\}\s*;?\s*$/.exec(src);
  if (!m) throw new Error("The MCP Apps client bundle has no export list at its end.");
  const local = m[1]
    .split(",")
    .map((p) => p.trim().split(/\s+as\s+/))
    .find((p) => p[1] === "App")?.[0];
  if (!local) throw new Error("The MCP Apps client bundle does not export App.");
  return `${src.slice(0, m.index)}\nconst RerunixApp = ${local};\n`.replace(/<\/script/gi, "<\\/script");
}

const vars = (t: Record<string, string>) =>
  Object.entries(t)
    .map(([k, v]) => `--${k}:${v};`)
    .join("");

const STYLE = `
:root{${vars(CARD_TOKENS.light)}--ok-fg:var(--color-text-success-on-light);--warn-fg:var(--color-text-warning-on-light);--info-fg:var(--color-text-info-on-light)}
.dark{${vars(CARD_TOKENS.dark)}--ok-fg:var(--color-text-success-on-dark);--warn-fg:var(--color-text-warning-on-dark);--info-fg:var(--color-text-info-on-dark)}
*{box-sizing:border-box}
body{margin:0;font:14px/1.45 ${CARD_FONT};color:var(--color-text-primary);background:var(--color-surface-default)}
#card{padding:16px 20px;display:flex;flex-direction:column;gap:12px}
.head{display:flex;align-items:flex-start;gap:10px}
.mark{flex:none;width:24px;height:24px;border-radius:4px;background:var(--color-text-link);color:var(--color-surface-default);font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:center;overflow:hidden}
.mark.logo{background:none}
.mark svg{width:100%;height:100%;display:block}
.title{font-size:17px;font-weight:500;margin:0}
.meta,.sub,.note{font-size:12px;color:var(--color-text-secondary);margin:0}
ul{list-style:none;margin:0;padding:0}
.row{display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--color-border-default)}
.row .text{flex:1;min-width:0}
.row .name{font-weight:500;margin:0}
.badge{flex:none;font-size:12px;font-weight:500;padding:2px 8px;border-radius:999px;background:var(--color-surface-sunken);color:var(--color-text-secondary)}
.badge.success{background:var(--color-status-success-subtle);color:var(--ok-fg)}
.badge.warning{background:var(--color-status-warning-subtle);color:var(--warn-fg)}
.badge.info{background:var(--color-status-info-subtle);color:var(--info-fg)}
.nc li{font-size:12px;color:var(--color-text-secondary)}
.grow{flex:1;min-width:0}
.section{font-size:12px;font-weight:600;color:var(--color-text-secondary);margin:4px 0 0}
.aside{flex:none;font-size:12px;color:var(--color-text-secondary)}
.verdict{margin:0;padding:8px 12px;border-radius:8px;background:var(--color-surface-sunken)}
.verdict.success{background:var(--color-status-success-subtle);color:var(--ok-fg)}
.verdict.warning{background:var(--color-status-warning-subtle);color:var(--warn-fg)}
.verdict.info{background:var(--color-status-info-subtle);color:var(--info-fg)}
.quote{margin:0;padding:8px 12px;border-radius:6px;background:var(--color-surface-sunken);font-family:ui-monospace,Menlo,monospace;font-size:13px}
.facts{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0}
.proof{margin:0}
.total{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin:4px 0 0}
.total .big{font-size:20px;font-weight:600}
.steps{display:flex;flex-direction:column;gap:6px}
.steps .quote{user-select:all;-webkit-user-select:all}
.rowacts{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.rowacts button{padding:4px 10px;font-size:13px}
.sides{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.side{padding:10px 12px;border-radius:6px;background:var(--color-surface-sunken);display:flex;flex-direction:column;gap:6px}
.side p{margin:0}
@media (max-width:480px){.sides{grid-template-columns:1fr}}
.acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
button.primary{background:var(--color-action-primary);color:var(--color-text-on-action);border-color:var(--color-action-primary)}
button:disabled{opacity:.6}
button.link{border:none;padding:2px 0;background:none;color:var(--color-text-link);flex:none}
button{font:inherit;font-weight:500;padding:6px 12px;border-radius:4px;border:1px solid var(--color-border-strong);background:var(--color-surface-default);color:var(--color-text-primary);cursor:pointer;width:fit-content}
button:focus-visible{outline:2px solid var(--color-text-link);outline-offset:2px}
`;

/** Runs in the card, in its own block so its names never meet the client's. It builds every node with textContent, never with HTML from the view. */
const SCRIPT = `{
const app = new RerunixApp({ name: "Rerunix", version: "1.0.0" });
const card = document.getElementById("card");
let mode = "inline";
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const button = (label, cls, onclick) => { const b = el("button", cls, label); b.type = "button"; b.onclick = onclick; return b; };
function theme(ctx) {
  if (!ctx) return;
  document.documentElement.classList.toggle("dark", ctx.theme === "dark");
  if (ctx.displayMode) mode = ctx.displayMode;
}
async function open(view, id) {
  try {
    const r = await app.callServerTool({ name: "${CARD_VIEW_TOOL}", arguments: id ? { view, id } : { view } });
    const v = r && r.structuredContent && r.structuredContent.card;
    if (v) render(v);
  } catch (e) { card.append(el("p", "note", "Could not open that view: " + (e && e.message || e))); }
}
let current = null;
// Sends words to the chat as the person's message. If the host refuses, the words show to copy instead.
async function say(text, where) {
  try { const r = await app.sendMessage({ role: "user", content: [{ type: "text", text }] }); if (!r || !r.isError) return true; } catch (e) {}
  where.append(el("p", "quote", text));
  return false;
}
function render(v) {
  current = v;
  card.replaceChildren();
  if (v.back) card.append(button("‹ " + v.back.label, "link", () => open(v.back.view)));
  const head = el("div", "head");
  // The unicorn logo from the page's own template; the letter R only if the logo is missing.
  const logo = document.getElementById("logo");
  const mark = el("span", logo ? "mark logo" : "mark", logo ? "" : "R");
  mark.setAttribute("role", "img");
  mark.setAttribute("aria-label", "Rerunix");
  if (logo) mark.append(logo.content.cloneNode(true));
  head.append(mark);
  const t = el("div", "grow");
  t.append(el("p", "title", v.title), el("p", "meta", v.meta));
  head.append(t);
  const full = mode === "fullscreen";
  head.append(button(full ? "Close full screen" : "Full screen", "link", async () => {
    try { const r = await app.requestDisplayMode({ mode: full ? "inline" : "fullscreen" }); mode = (r && r.mode) || mode; render(current); } catch (e) {}
  }));
  card.append(head);
  for (const sec of v.sections) {
    if (!sec.rows.length) continue;
    if (sec.title) card.append(el("p", "section", sec.title));
    const ul = el("ul");
    for (const r of sec.rows) {
      const li = el("li", "row");
      const tx = el("div", "text");
      tx.append(el("p", "name", r.title), el("p", "sub", r.sub));
      // Only the person presses these: the host keeps the sessions tool from Claude.
      if (r.allow || r.scan) {
        const ra = el("div", "rowacts");
        const busy = (on) => { for (const b of ra.querySelectorAll("button")) b.disabled = on; };
        const call = (name, args, what) => async () => {
          busy(true);
          try {
            const res = await app.callServerTool({ name, arguments: args });
            const nv = res && res.structuredContent && res.structuredContent.card;
            if (nv) render(nv); else { busy(false); ra.append(el("p", "note", "Could not " + what + "."));}
          } catch (err) { busy(false); ra.append(el("p", "note", "Could not " + what + ": " + (err && err.message || err))); }
        };
        const back = v.view === "start" ? "start" : "status";
        if (r.scan) ra.append(button("Read my skills", "primary", call("${SCAN_TOOL}", {}, "scan")));
        if (r.allow) {
          ra.append(button("Allow", "primary", call("${ANSWER_SESSIONS_TOOL}", { allowed: true, view: back }, "save your answer")));
          if (r.badge && r.badge.word !== "Off") ra.append(button("Don't allow", null, call("${ANSWER_SESSIONS_TOOL}", { allowed: false, view: back }, "save your answer")));
        }
        tx.append(ra);
      }
      li.append(tx);
      if (r.aside) li.append(el("span", "aside", r.aside));
      if (r.badge) li.append(el("span", "badge " + r.badge.tone, r.badge.word));
      if (r.open) li.append(button(r.open.label + " ›", "link", () => open(r.open.view, r.open.id)));
      // Ask sends the journey's first question to Claude, as the person's own message.
      if (r.ask) li.append(button("Ask ›", "link", () => say(r.ask, li)));
      ul.append(li);
    }
    card.append(ul);
  }
  if (v.quote) card.append(el("p", "quote", v.quote));
  if (v.pair) {
    const sides = el("div", "sides");
    for (const [label, items] of [["Side A", v.pair.a], ["Side B", v.pair.b]]) {
      const box = el("div", "side");
      box.append(el("p", "name", label));
      for (const t of items) box.append(el("p", null, t));
      sides.append(box);
    }
    card.append(sides);
  }
  if (v.facts) {
    const f = el("p", "facts");
    f.append(el("span", "badge " + v.facts.badge.tone, v.facts.badge.word));
    if (v.facts.rest) f.append(el("span", "sub", v.facts.rest));
    card.append(f);
  }
  if (v.proof) card.append(el("p", "proof", v.proof));
  if (v.verdict) card.append(el("p", "verdict " + v.verdict.tone, v.verdict.text));
  if (v.total) {
    const t = el("p", "total");
    t.append(el("span", "big", v.total.big), el("span", "sub", v.total.sub));
    card.append(t);
  }
  if (v.notChecked.length) {
    const nc = el("ul", "nc");
    for (const n of v.notChecked) nc.append(el("li", null, "Not checked: " + n));
    card.append(nc);
  }
  const acts = el("div", "acts");
  if (v.flag) {
    if (v.flag.at) acts.append(el("span", "badge neutral", "Flagged on " + new Date(v.flag.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })));
    else acts.append(button("Flag this line", "primary", async (e) => {
      e.target.disabled = true;
      try {
        const r = await app.callServerTool({ name: "${FLAG_LINE_TOOL}", arguments: { skill: v.flag.skill, line: v.flag.line } });
        const nv = r && r.structuredContent && r.structuredContent.card;
        if (nv) render(nv); else e.target.disabled = false;
      } catch (err) { e.target.disabled = false; card.append(el("p", "note", "Could not flag the line: " + (err && err.message || err))); }
    }));
  }
  if (v.pair && v.pair.canRate) {
    const words = { A: "Side A is better", B: "Side B is better", same: "About the same" };
    if (v.pair.chosen) acts.append(el("span", "badge neutral", "You rated: " + words[v.pair.chosen]));
    else for (const side of ["A", "B", "same"]) acts.append(button(words[side], null, async (e) => {
      for (const b of acts.querySelectorAll("button")) b.disabled = true;
      try {
        const r = await app.callServerTool({ name: "${RATE_PAIR_TOOL}", arguments: { job: v.pair.job, pair: v.pair.pair, side } });
        const nv = r && r.structuredContent && r.structuredContent.card;
        if (nv) render(nv); else for (const b of acts.querySelectorAll("button")) b.disabled = false;
      } catch (err) { for (const b of acts.querySelectorAll("button")) b.disabled = false; card.append(el("p", "note", "Could not save the rating: " + (err && err.message || err))); }
    }));
  }
  const steps = el("div", "steps");
  // The hand-off only shows what to run. It calls nothing: the run starts where the person sends it.
  if (v.handoff) acts.append(button(v.handoff.where, "primary", async (e) => {
    if (v.handoff.ask) { e.target.disabled = true; if (await say(v.handoff.ask, steps)) steps.replaceChildren(el("p", "sub", v.handoff.note)); else e.target.disabled = false; return; }
    steps.replaceChildren(el("p", "sub", v.handoff.note));
    for (const st of v.handoff.steps) steps.append(el("p", "quote", st));
  }));
  // Opens the page in the Rerunix app. When the app is not running, the server starts it first, then opens the page.
  if (v.appUrl || v.appPath) acts.append(button(v.appLabel || "Open in the app", null, async (e) => {
    if (v.appUrl) return void app.openLink({ url: v.appUrl });
    e.target.disabled = true;
    steps.replaceChildren(el("p", "sub", "Starting the Rerunix app on your computer…"));
    try {
      const r = await app.callServerTool({ name: "${OPEN_APP_TOOL}", arguments: { path: v.appPath } });
      const got = r && r.structuredContent;
      if (got && got.url) { steps.replaceChildren(); await app.openLink({ url: got.url }); }
      else steps.replaceChildren(el("p", "note", (got && got.error) || "The Rerunix app did not start."));
    } catch (err) { steps.replaceChildren(el("p", "note", "The Rerunix app did not start: " + (err && err.message || err))); }
    e.target.disabled = false;
  }));
  // "Not now" calls nothing. It only closes the ask on this card.
  if (v.decline) acts.append(button("Not now", null, () => { acts.replaceChildren(el("p", "note", v.decline)); steps.replaceChildren(); }));
  if (acts.childNodes.length) card.append(acts);
  card.append(steps);
  if (v.footer) card.append(el("p", "note", v.footer));
  if (!v.appUrl && !v.appPath && v.appNote) card.append(el("p", "note", v.appNote));
}
app.ontoolresult = (r) => { const v = r && r.structuredContent && r.structuredContent.card; if (v) render(v); };
app.onhostcontextchanged = (ctx) => { theme(ctx); if (current) render(current); };
await app.connect();
theme(app.getHostContext && app.getHostContext());
}`;

let cached: string | null = null;

/** The card page. Built once per process. */
/** The unicorn on its light tile, the brand file itself, for the card's header. It reads well in light and in dark. */
export function cardLogo(): string | null {
  const dir = brandDir();
  return dir ? fs.readFileSync(path.join(dir, ICON_FILES.dark), "utf8").trim() : null;
}

export function cardHtml(): string {
  const logo = cardLogo();
  cached ??= `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${STYLE}</style></head><body>${logo ? `<template id="logo">${logo}</template>` : ""}<main id="card" aria-live="polite"><p class="note">Loading…</p></main><script type="module">\n${appClient()}\n${SCRIPT}</script></body></html>`;
  return cached;
}
