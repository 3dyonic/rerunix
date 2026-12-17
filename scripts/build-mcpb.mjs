#!/usr/bin/env node
// Builds rerunix-<version>.mcpb: the Claude Desktop extension a person installs with one click.
// It holds exactly what the npm package holds, plus the extension's manifest and icon, so Desktop starts the same
// bundled server with its own Node. Nothing is downloaded when it starts.
//
//   node scripts/build-mcpb.mjs [rerunix-<version>.tgz]
//
// With no tarball it packs this folder first (npm pack, no scripts). Run it after npm run build.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const out = path.join(root, `rerunix-${pkg.version}.mcpb`);
const work = fs.mkdtempSync(path.join(os.tmpdir(), "rx-mcpb-"));

let tgz = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (!tgz) {
  const [{ filename }] = JSON.parse(execFileSync("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", work], { cwd: root, encoding: "utf8" }));
  tgz = path.join(work, filename);
}
execFileSync("tar", ["-xzf", tgz, "-C", work]);
const dir = path.join(work, "package");
if (!fs.existsSync(path.join(dir, "dist", "server.mjs"))) throw new Error("dist/server.mjs is missing: run npm run build first.");

/** The manifest Claude Desktop reads. The words are the package's own, so they never drift. */
export function manifest(p) {
  return {
    manifest_version: "0.3",
    name: "rerunix",
    display_name: "Rerunix",
    version: p.version,
    description: "Your skills say what they do. Rerunix shows whether Claude does it.",
    long_description:
      "Rerunix reads the skills you have in Claude and shows which skill does a job, whether a skill holds up, and what Claude really did with it. Everything stays on your computer: it sends nothing anywhere, never reads what you type and never spends tokens on its own.",
    author: { name: "Rerunix", url: p.homepage },
    homepage: p.homepage,
    repository: { type: "git", url: "https://github.com/3dyonic/rerunix" },
    license: p.license,
    icon: "icon.png",
    keywords: ["skills", "claude", "check", "proof"],
    server: {
      type: "node",
      entry_point: "dist/server.mjs",
      mcp_config: { command: "node", args: ["${__dirname}/dist/server.mjs", "mcp"] },
    },
    compatibility: { platforms: ["darwin", "win32", "linux"], runtimes: { node: p.engines.node } },
  };
}

fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest(pkg), null, 2) + "\n");
fs.copyFileSync(path.join(dir, "public", "brand", "rerunix-icon-dark.png"), path.join(dir, "icon.png"));
// The official tool, pinned. It is fetched only here, not installed with the project: its own dependencies carry
// advisories that would fail the project's audit, and nothing it brings ends up in the extension.
const mcpb = (args, stdio) => execFileSync("npx", ["--yes", "@anthropic-ai/mcpb@2.1.2", ...args], { stdio, cwd: work });
mcpb(["validate", path.join(dir, "manifest.json")], "inherit");
fs.rmSync(out, { force: true });
mcpb(["pack", dir, out], ["ignore", "ignore", "inherit"]);
fs.rmSync(work, { recursive: true, force: true });
process.stdout.write(`✓ ${path.basename(out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)\n`);
