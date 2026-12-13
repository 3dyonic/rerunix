import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.join(process.cwd(), "assets", "listing");
const SHOTS = ["1-jobs-card.png", "2-rate-pair-card.png", "3-ranking.png"];
const script = fs.readFileSync(path.join(process.cwd(), "scripts", "listing.mjs"), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));

/** Width and height from a PNG's header. */
function size(file: string): { w: number; h: number } {
  const b = fs.readFileSync(path.join(dir, file));
  expect(b.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe("listing screenshots", () => {
  it("are the three images the script takes, as sharp PNGs", () => {
    expect(fs.readdirSync(dir).sort()).toEqual(SHOTS);
    for (const f of SHOTS) {
      expect(script).toContain(`"${f}"`);
      expect(size(f).w).toBeGreaterThanOrEqual(1000);
    }
  });

  it("come from the real card and app on the sample data, never drawn by hand", () => {
    expect(script).toContain('readResource({ uri: "ui://rerunix/card" })');
    expect(script).toContain('name: "card_view"');
    expect(script).toContain('RERUNIX_DATA: "sample"');
    expect(script).toContain("does not say it is sample data");
    expect(pkg.scripts.listing).toBe("node scripts/listing.mjs");
  });

  it("stay out of the published package", () => {
    expect(pkg.files.some((f: string) => f.startsWith("assets"))).toBe(false);
  });
});
