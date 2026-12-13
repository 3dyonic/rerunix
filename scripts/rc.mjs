#!/usr/bin/env node
// Builds a release candidate tag into a tarball to install on this machine. Publishes nothing.
//   node scripts/rc.mjs rc1-1
// The tag is checked out in a temporary folder, so the working tree is not touched.
// There the version, in every file that carries it, becomes the next minor version marked as a candidate (0.8.0 and rc1-2 give 0.9.0-rc1.2),
// so the installed command says which build it is. The change stays in the temporary folder.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setVersion } from "./set-version.mjs";

const tag = process.argv[2] ?? "";
const match = /^rc(\d+)-(\d+)$/.exec(tag);
if (!match) {
  console.error("Give a release candidate tag, like this: node scripts/rc.mjs rc1-1");
  process.exit(1);
}

const out = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit" });

const repo = out("git", ["rev-parse", "--show-toplevel"]);
try {
  out("git", ["rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`], repo);
} catch {
  console.error(`There is no tag ${tag} here. Make it on RC1 first: git tag ${tag} RC1`);
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), "rerunix-rc-"));
run("git", ["worktree", "add", "--detach", dir, tag], repo);
try {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const [major, minor] = pkg.version.split(".").map(Number);
  pkg.version = `${major}.${minor + 1}.0-rc${match[1]}.${match[2]}`;
  // The plugin, the marketplace entry and the skill name the version too, so all of them change together.
  setVersion(dir, pkg.version);

  run("npm", ["ci"], dir);
  run("npm", ["run", "build"], dir);
  run("npm", ["run", "pack:check"], dir);
  const file = out("npm", ["pack", "--silent"], dir).split("\n").pop();
  const dest = join(repo, file);
  copyFileSync(join(dir, file), dest);
  console.log(`\nBuilt ${pkg.version} from ${tag}: ${dest}`);
  console.log(`Run it with: npx --yes --package ${dest} rerunix`);
} finally {
  run("git", ["worktree", "remove", "--force", dir], repo);
}
