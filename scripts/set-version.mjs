// Sets one version in every file that carries it: the package, the plugin, the marketplace entry and the skill.
// A test fails when these differ, and the pack check refuses a plugin that starts another version of the server.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const json = (dir, file, change) => {
  const p = join(dir, file);
  const data = JSON.parse(readFileSync(p, "utf8"));
  change(data);
  writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
};

/** Writes `version` into each place under `dir` that names the package version. */
export function setVersion(dir, version) {
  json(dir, "package.json", (d) => {
    d.version = version;
  });
  json(dir, ".claude-plugin/plugin.json", (d) => {
    d.version = version;
    d.mcpServers.rerunix.args = d.mcpServers.rerunix.args.map((a) => (/^rerunix@/.test(a) ? `rerunix@${version}` : a));
  });
  json(dir, ".claude-plugin/marketplace.json", (d) => {
    for (const p of d.plugins.filter((x) => x.name === "rerunix")) {
      p.version = version;
      p.source.version = version;
    }
  });
  const skill = join(dir, "skills/rerunix/SKILL.md");
  const text = readFileSync(skill, "utf8");
  const next = text.replace(/^(  version: ).+$/m, `$1${version}`);
  if (next === text) throw new Error("The skill has no version line to change.");
  writeFileSync(skill, next);
}
