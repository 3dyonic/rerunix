import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "..");

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return files(p);
    return /\.(tsx|ts)$/.test(e.name) ? [p] : [];
  });
}

// Proofs run on the person's own Claude plan, so the screens count tokens. A dollar amount or a money field
// on a screen would show a price the person does not pay.
const MONEY = [/\$\$\{/, /\.usd\b/, /\bUSD\b/, /[€£]/, /\$\d/];

describe("the screens show tokens, never money", () => {
  it("has no currency symbol or money field in the app's pages and components", () => {
    const found: string[] = [];
    for (const f of [...files(path.join(root, "app")), ...files(path.join(root, "components"))]) {
      fs.readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (MONEY.some((m) => m.test(line))) found.push(`${path.relative(root, f)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(found).toEqual([]);
  });
});
