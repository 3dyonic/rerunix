// Checks app/ and components/ against Rerunix's own scheme (design-system/schemes/rerunix),
// so the variants that scheme records (such as the compact card button) count as decided.
// Same engine and rules as `open-ds check`; that command only knows the published schemes.
import { assetRoots, grammar, loadScheme } from "open-ds";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const pkgDir = resolve(require.resolve("open-ds/package.json"), "..");
const { checkUi } = await import(pathToFileURL(join(pkgDir, "src", "tools.mjs")).href);

const roots = { ...assetRoots(), schemes: resolve("design-system/schemes") };
const scheme = loadScheme("rerunix", roots);
const g = grammar(roots);

let failed = 0;
for (const dir of ["app", "components"]) {
  const files = [];
  const walk = (rel) => {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx|jsx|ts|js|css)$/.test(e.name)) files.push({ path: p, content: readFileSync(join(dir, p), "utf8") });
    }
  };
  walk("");
  const r = checkUi(scheme, g, files);
  if (r.pass) console.log(`Clean: ${files.length} files in ${dir}/ follow ${scheme.name}.`);
  for (const f of r.findings) {
    failed++;
    console.log(`${dir}/${f.file}:${f.line}  ${f.rule}  ${f.message}\n    fix: ${f.fix}`);
  }
}
process.exit(failed ? 1 : 0);
