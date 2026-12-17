// Puts the app in one folder that runs with no npm install: Next.js's standalone build, holding only the files the
// app uses. Run after `next build`. Writes standalone/: the built pages, the trimmed Next.js runtime, the browser
// files and public/. The CLI starts the app from here (npx rerunix), so the package needs no libraries of its own.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = path.join(root, ".next", "standalone");
const out = path.join(root, "standalone");
if (!fs.existsSync(path.join(from, ".next", "BUILD_ID"))) throw new Error("No standalone build: run next build with output standalone first.");

// Images are not optimised (images.unoptimized), so the image library Next.js traces is never loaded.
const NOT_USED = new Set(["@img", "sharp"]);
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(from, ".next"), path.join(out, ".next"), { recursive: true });
fs.cpSync(path.join(from, "node_modules"), path.join(out, "node_modules"), {
  recursive: true,
  filter: (src) => !NOT_USED.has(path.relative(path.join(from, "node_modules"), src).split(path.sep)[0]),
});
fs.cpSync(path.join(root, ".next", "static"), path.join(out, ".next", "static"), { recursive: true });
fs.cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true });

const size = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + size(path.join(p, f)), 0) : fs.statSync(p).size);
console.log(`standalone app: standalone/ ${(size(out) / 1048576).toFixed(1)} MB`);
