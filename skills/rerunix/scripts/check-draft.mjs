#!/usr/bin/env node
// Checks a drafted answer against the Rerunix tool answers it came from, before it goes to the person.
// It lists every number in the draft that no tool answer holds, so no count is made up.
// Usage: node check-draft.mjs <draft.txt> <tool-answer.json> [more.json ...]
// Reads only the files it is given. Sends nothing anywhere, runs no model, spends no tokens.
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export function numbersIn(text) {
  return [...String(text).matchAll(/(?<![\w.])\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![\w.])\d+(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, ""));
}

export function numbersFrom(values) {
  const out = new Set();
  const walk = (v) => {
    if (typeof v === "number") out.add(String(v));
    else if (typeof v === "string") for (const n of numbersIn(v)) out.add(n);
    else if (Array.isArray(v)) {
      out.add(String(v.length));
      v.forEach(walk);
    } else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  values.forEach(walk);
  return out;
}

export function checkAnswer(draft, answers) {
  const known = numbersFrom(answers);
  const all = [...new Set(numbersIn(draft))];
  const unknown = all.filter((n) => !known.has(n));
  return { ok: unknown.length === 0, unknown, checked: all.length };
}

/** True when this file is the one node was asked to run, even through a link such as /tmp. */
const runDirectly = () => {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (runDirectly()) {
  const [draftFile, ...answerFiles] = process.argv.slice(2);
  if (!draftFile || !answerFiles.length) {
    console.error("Usage: node check-draft.mjs <draft.txt> <tool-answer.json> [more.json ...]");
    process.exit(2);
  }
  const r = checkAnswer(fs.readFileSync(draftFile, "utf8"), answerFiles.map((f) => JSON.parse(fs.readFileSync(f, "utf8"))));
  if (r.ok) console.log(`All ${r.checked} numbers in the draft are in a tool answer.`);
  else console.log(`Not in any tool answer: ${r.unknown.join(", ")}. Take them out, or quote the tool answer they come from.`);
  process.exitCode = r.ok ? 0 : 1;
}
