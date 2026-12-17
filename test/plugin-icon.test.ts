import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildMcp } from "../src/mcp/server";
import { ICON_FILES, PNG_FILES } from "../src/mcp/icons";

const dir = path.join(process.cwd(), "public", "brand");
const file = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");
type Icon = { src: string; mimeType: string; sizes: string[]; theme: string };
const icons = () => (buildMcp("real", "0.0.0").server as unknown as { _serverInfo: { icons?: Icon[] } })._serverInfo.icons ?? [];

/** WCAG contrast ratio between two #RRGGBB colors. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("the plugin icon", () => {
  it("the server info carries the light and dark icon, byte for byte the brand files", () => {
    const got = icons().filter((i) => i.mimeType === "image/svg+xml");
    expect(got.map((i) => i.theme)).toEqual(["light", "dark"]);
    for (const i of got) {
      const name = ICON_FILES[i.theme as keyof typeof ICON_FILES];
      expect(Buffer.from(i.src.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8")).toBe(file(name));
    }
  });

  it("PNG comes first, as hosts must show PNG and may skip SVG: light and dark, 256 by 256, byte for byte the brand files", () => {
    const got = icons();
    expect(got.map((i) => `${i.mimeType} ${i.theme}`)).toEqual(["image/png light", "image/png dark", "image/svg+xml light", "image/svg+xml dark"]);
    for (const i of got.slice(0, 2)) {
      const bytes = Buffer.from(i.src.replace("data:image/png;base64,", ""), "base64");
      expect(bytes.equals(fs.readFileSync(path.join(dir, PNG_FILES[i.theme as keyof typeof PNG_FILES])))).toBe(true);
      expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([256, 256]);
      expect(i.sizes).toEqual(["256x256"]);
    }
  });

  it("the PNG icons come from the SVGs through the drawing script", () => {
    const script = fs.readFileSync(path.join(process.cwd(), "scripts", "icon-png.mjs"), "utf8");
    for (const t of ["light", "dark"] as const) expect(script).toContain(`["${ICON_FILES[t]}", "${PNG_FILES[t]}"]`);
  });

  it("the icons load nothing: no script, no link, no picture from elsewhere", () => {
    for (const i of icons()) expect(i.src.startsWith("data:")).toBe(true);
    for (const f of Object.values(ICON_FILES)) expect(file(f)).not.toMatch(/<script|<image|<use|href=|url\(|<foreignObject/i);
  });

  it("the dark icon holds the unicorn unchanged, on a light tile", () => {
    const logo = file(ICON_FILES.light);
    const paths = logo.match(/<path [^>]*\/>/g) ?? [];
    expect(paths.length).toBeGreaterThan(30);
    const dark = file(ICON_FILES.dark);
    for (const p of paths) expect(dark).toContain(p);
    expect(dark).toMatch(/<rect [^>]*fill="#F7F8FA"/);
  });

  it("the outline stands out: against white in light mode, and against its tile in dark mode", () => {
    const outline = "#21242F";
    expect(file(ICON_FILES.light)).toContain(`fill="${outline}"`);
    expect(contrast(outline, "#FFFFFF")).toBeGreaterThanOrEqual(3);
    expect(contrast(outline, "#F7F8FA")).toBeGreaterThanOrEqual(3);
    // The tile itself against a dark host background.
    expect(contrast("#F7F8FA", "#181A20")).toBeGreaterThanOrEqual(3);
  });
});
