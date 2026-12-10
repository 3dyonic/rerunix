#!/usr/bin/env node
// Writes the CHANGELOG.md section for a release and the notes of its GitHub release.
//
//   node scripts/changelog.mjs <version> [--notes <file>] [--readme] [--check]
//
// The release workflow runs it once per new version, before the package is built,
// so the CHANGELOG.md inside the package already lists that version.
// Where the section comes from, first match wins:
//   1. CHANGELOG.md already has "## [<version>]": it is kept as written.
//   2. "## [Unreleased]" has text: that text becomes the version's section.
//   3. Otherwise git-cliff writes it from the squash-merge titles since the last
//      release tag (cliff.toml says how).
// --notes writes the section body, plus a link to the full diff, for the GitHub release.
// --readme puts the section in README.md as "What's new in <version>", above its first "##" heading.
//   The release runs it before the build, so the npm and GitHub Packages pages, which show only the
//   README, show what changed in that version. The README in the repository is not changed.
// --check prints what would change and writes nothing.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REPO_URL = "https://github.com/3dyonic/rerunix";

// The repository is public. Whatever the source, these never reach the changelog.
const SCRUB = [
  [/\s*\((?:RER-\d+(?:,\s*)?)+\)/g, ""],
  [/\bRER-\d+\b:?,?\s*/g, ""],
  [/https?:\/\/(?:claude\.ai|(?:www\.)?figma\.com)\S*/g, ""],
  [/\b\d{4}-\d{2}-\d{2}\b/g, ""],
];

export function scrub(text) {
  let out = text;
  for (const [pattern, replacement] of SCRUB) out = out.replace(pattern, replacement);
  return out
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n");
}

const HEADING = /^## \[([^\]]+)\][^\n]*$/gm;

/** Splits CHANGELOG.md into the text before the first version heading, the sections, and the link lines. */
export function parse(text) {
  const linkStart = text.search(/^\[[^\]]+\]: \S+$/m);
  const body = linkStart === -1 ? text : text.slice(0, linkStart);
  const links = linkStart === -1 ? "" : text.slice(linkStart);
  const heads = [...body.matchAll(HEADING)];
  const head = heads.length ? body.slice(0, heads[0].index) : body;
  const sections = heads.map((m, i) => {
    const start = m.index + m[0].length;
    const end = i + 1 < heads.length ? heads[i + 1].index : body.length;
    return { name: m[1], heading: m[0], content: body.slice(start, end).trim() };
  });
  return { head, sections, links };
}

function render({ head, sections, links }) {
  const parts = sections.map((s) => (s.content ? `${s.heading}\n\n${s.content}\n` : `${s.heading}\n`));
  return `${head.trimEnd()}\n\n${parts.join("\n")}\n${links.trim()}\n`;
}

function linkLines(sections) {
  const versions = sections.filter((s) => s.name !== "Unreleased").map((s) => s.name);
  const lines = [];
  if (versions.length) lines.push(`[Unreleased]: ${REPO_URL}/compare/v${versions[0]}...HEAD`);
  versions.forEach((v, i) => {
    const prev = versions[i + 1];
    lines.push(prev ? `[${v}]: ${REPO_URL}/compare/v${prev}...v${v}` : `[${v}]: ${REPO_URL}/releases/tag/v${v}`);
  });
  return lines.join("\n");
}

/**
 * Returns the new CHANGELOG.md text and the section body for <version>.
 * `generate` is called only when neither CHANGELOG.md nor [Unreleased] has the text.
 */
export function release(text, version, generate) {
  const doc = parse(text);
  let source;
  let section = doc.sections.find((s) => s.name === version);
  if (section) {
    source = "kept";
  } else {
    let unreleased = doc.sections.find((s) => s.name === "Unreleased");
    if (!unreleased) {
      unreleased = { name: "Unreleased", heading: "## [Unreleased]", content: "" };
      doc.sections.unshift(unreleased);
    }
    let content = unreleased.content;
    source = "unreleased";
    if (!content) {
      content = generate().trim();
      source = "generated";
    }
    if (!content) content = "Maintenance only. Nothing changes for people who use Rerunix.";
    section = { name: version, heading: `## [${version}]`, content };
    unreleased.content = "";
    doc.sections.splice(doc.sections.indexOf(unreleased) + 1, 0, section);
  }
  section.content = scrub(section.content).trim();
  const idx = doc.sections.indexOf(section);
  const prev = doc.sections.slice(idx + 1).find((s) => s.name !== "Unreleased");
  const diff = prev
    ? `${REPO_URL}/compare/v${prev.name}...v${version}`
    : `${REPO_URL}/releases/tag/v${version}`;
  doc.links = linkLines(doc.sections);
  return {
    changelog: render(doc),
    notes: `${section.content}\n\n**Full list of changes:** ${diff}\n`,
    source,
  };
}

/**
 * The README with a "What's new in <version>" section above its first "##" heading. A section from an
 * earlier run is replaced, so running it twice gives the same file.
 */
export function whatsNew(readme, version, content) {
  const without = readme.replace(/^## What's new in [^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/m, "");
  const block = `## What's new in ${version}\n\n${content.trim()}\n\nEvery version: [CHANGELOG.md](${REPO_URL}/blob/main/CHANGELOG.md).\n\n`;
  const at = without.search(/^## /m);
  return at === -1 ? `${without.trimEnd()}\n\n${block.trimEnd()}\n` : without.slice(0, at) + block + without.slice(at);
}

function gitCliff(version) {
  return execFileSync(
    "npx",
    ["--no-install", "git-cliff", "--config", "cliff.toml", "--unreleased", "--tag", `v${version}`, "--strip", "all"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
}

function main(argv) {
  const version = argv[0];
  if (!version || !/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(version)) {
    console.error("Usage: node scripts/changelog.mjs <version> [--notes <file>] [--check]");
    process.exit(2);
  }
  const notesAt = argv.indexOf("--notes");
  const notesFile = notesAt === -1 ? undefined : argv[notesAt + 1];
  const check = argv.includes("--check");
  const readme = argv.includes("--readme");
  const before = readFileSync("CHANGELOG.md", "utf8");
  const { changelog, notes, source } = release(before, version, () => gitCliff(version));
  const said = {
    kept: "CHANGELOG.md already had it",
    unreleased: "moved from [Unreleased]",
    generated: "written from the merged PR titles",
  };
  console.log(`Changelog for ${version}: ${said[source]}.\n\n${notes}`);
  if (check) return;
  if (changelog !== before) writeFileSync("CHANGELOG.md", changelog);
  if (notesFile) writeFileSync(notesFile, notes);
  if (readme) {
    const section = parse(changelog).sections.find((s) => s.name === version);
    writeFileSync("README.md", whatsNew(readFileSync("README.md", "utf8"), version, section.content));
    console.log(`README.md now opens with what's new in ${version}.`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
