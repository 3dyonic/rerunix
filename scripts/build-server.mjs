// Builds the slim MCP server the plugin starts: the CLI and every library it needs in one minified file, with the
// MCP Apps client the card page reads beside it. Next.js is left out: it is only for the app (npx rerunix).
// Writes dist/server.mjs and dist/mcp-app-client.js; bin/rerunix.js runs dist/server.mjs, so every command uses it.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });

await build({
  entryPoints: [path.join(root, "cli/main.ts")],
  outfile: path.join(dist, "server.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  minify: true,
  legalComments: "none",
  logLevel: "warning",
  external: ["next", "readline/promises"],
  // Bundled libraries that call require() still find Node's own modules.
  banner: { js: "import{createRequire as __rxRequire}from'node:module';const require=__rxRequire(import.meta.url);" },
});

const req = createRequire(path.join(root, "package.json"));
fs.copyFileSync(req.resolve("@modelcontextprotocol/ext-apps/app-with-deps"), path.join(dist, "mcp-app-client.js"));
const kb = (f) => Math.round(fs.statSync(path.join(dist, f)).size / 1024);
console.log(`slim server: dist/server.mjs ${kb("server.mjs")} KB, dist/mcp-app-client.js ${kb("mcp-app-client.js")} KB`);
