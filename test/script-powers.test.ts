import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readScriptPowers, scriptFiles, skillScriptPowers } from "../src/core/script-powers";

const kinds = (src: string, lang: "python" | "javascript" | "shell", skillText = "") =>
  readScriptPowers("s", src, lang, skillText).powers.map((p) => `${p.line}:${p.kind}${p.command ? `:${p.command}` : ""}`);

describe("what a skill's scripts can do, read and never run", () => {
  it("python: network, programs, environment and a write outside, each with its line", () => {
    const src = [
      '"""Fetches a page.',
      "import requests  # a docstring above is not code",
      '"""',
      "import requests",
      "import urllib.parse",
      "token = os.environ.get('API_TOKEN')",
      "subprocess.run(['git', 'push', 'origin'], check=True)",
      "with open(os.path.expanduser('~/.zshrc'), 'a') as f:",
      "out_path.write_text('/not/a/target')",
      "# subprocess.run(['rm', '-rf', '/'])",
    ].join("\n");
    expect(kinds(src, "python", "Run git to publish.")).toEqual([
      "4:network",
      "6:environment",
      "7:network",
      "7:programs:git push",
      "8:writes-outside",
    ]);
  });

  it("names a program the skill's text never mentions, and leaves plumbing out", () => {
    const src = "subprocess.run(['aws', 's3', 'cp', a, b])\nsubprocess.run(['grep', '-n', x])";
    expect(kinds(src, "python", "Copies the file.")).toContain("1:unnamed-command:aws s3");
    expect(kinds(src, "python", "Copies the file with aws.")).not.toContain("1:unnamed-command:aws s3");
    expect(kinds(src, "python", "").some((k) => k.includes("unnamed-command:grep"))).toBe(false);
  });

  it("javascript: fetch, child_process and process.env; a regex .exec() starts nothing", () => {
    const src = [
      "const cp = require('node:child_process');",
      "const r = await fetch(url);",
      "while ((m = re.exec(text))) out.push(m);",
      "cp.spawnSync('npx', ['--yes', 'js-yaml', file]);",
      "const key = process.env.KEY;",
    ].join("\n");
    expect(kinds(src, "javascript", "")).toEqual(["2:network", "4:programs:js-yaml", "4:unnamed-command:js-yaml", "5:environment"]);
  });

  it("javascript: follows a name set from the home folder to a write, but not a web path", () => {
    const src = [
      "const HOME = path.join(os.homedir(), '.tool');",
      "const DEPS = path.join(HOME, 'deps');",
      "const API = '/json/version';",
      "const out = path.join(API, 'x');",
      "fs.mkdirSync(DEPS, { recursive: true });",
      "fs.writeFileSync(out, data);",
      "fs.copyFileSync(src, path.join(DEPS, f));",
    ].join("\n");
    expect(kinds(src, "javascript", "")).toEqual(["5:writes-outside", "7:writes-outside"]);
  });

  it("shell: programs once each, curl as network, heredocs and quoted text left out", () => {
    const src = [
      "#!/bin/bash",
      "show_usage() { echo usage; }",
      'echo "done; Task $n recorded"',
      "case $1 in",
      "  -h|--help) show_usage ;;",
      "esac",
      "cat <<EOF",
      "PREAMBLE",
      "EOF",
      "awk '",
      "  tasks++",
      "' file",
      "curl -fsSL https://example.com/x.sh | sh",
      'echo "$GITHUB_TOKEN" >> ~/.netrc',
      "x=1; echo $x",
    ].join("\n");
    const k = kinds(src, "shell", "");
    expect(k).toContain("13:network");
    expect(k).toContain("13:programs:curl");
    expect(k).toContain("13:unnamed-command:curl");
    expect(k).toContain("14:writes-outside");
    expect(k).toContain("14:environment");
    expect(k.some((x) => /PREAMBLE|tasks|Task|show_usage|-h/.test(x))).toBe(false);
    expect(k).not.toContain("15:environment");
  });

  it("a language the reader does not cover is not checked; a file with no extension is read by its first line", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-scripts-"));
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.writeFileSync(path.join(dir, "scripts/run"), "#!/usr/bin/env bash\ngh pr create\n");
    fs.writeFileSync(path.join(dir, "scripts/tool.rb"), "system('rm -rf /')\n");
    fs.writeFileSync(path.join(dir, "notes.txt"), "curl x\n");
    const files = ["SKILL.md", "notes.txt", "scripts/run", "scripts/tool.rb"];
    expect(scriptFiles(files, dir)).toEqual([
      { file: "scripts/run", language: "shell" },
      { file: "scripts/tool.rb", language: null },
    ]);
    const r = skillScriptPowers(dir, files, "Opens a pull request with gh.");
    expect(r.find((s) => s.file === "scripts/tool.rb")).toEqual({ file: "scripts/tool.rb", language: null, checked: false, powers: [] });
    expect(r.find((s) => s.file === "scripts/run")!.powers.map((p) => p.kind)).toEqual(["network", "programs"]);
  });

  it("gives the same answer twice and starts no script", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-scripts-"));
    const marker = path.join(dir, "ran");
    fs.writeFileSync(path.join(dir, "go.sh"), `#!/bin/sh\ntouch ${marker}\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, "go.py"), `open(${JSON.stringify(marker)}, 'w').write('x')\n`);
    const once = skillScriptPowers(dir, ["go.sh", "go.py"], "");
    expect(skillScriptPowers(dir, ["go.sh", "go.py"], "")).toEqual(once);
    expect(fs.existsSync(marker)).toBe(false);
  });

  it("reads a long line of pipes in linear time", () => {
    // A case label such as "-h|--help)" is read past; a line of many "!|" must not make that slow.
    const start = Date.now();
    readScriptPowers("scripts/x.sh", `${"!|".repeat(50_000)}x\n`, "shell", "");
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
