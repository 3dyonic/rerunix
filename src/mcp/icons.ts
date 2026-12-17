/**
 * The Rerunix icon in the connector's server info, so a host can show the unicorn logo next to the connector.
 * The pictures travel inside the answer as data, so the host fetches nothing from the network.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ICON_FILES = { light: "rerunix-logo.svg", dark: "rerunix-icon-dark.svg" } as const;
/** The same icons drawn as 256 by 256 PNG by scripts/icon-png.mjs. Hosts must show PNG; SVG is optional for them. */
export const PNG_FILES = { light: "rerunix-logo.png", dark: "rerunix-icon-dark.png" } as const;

type Icon = { src: string; mimeType: string; sizes: string[]; theme: "light" | "dark" };

/** The folder with the brand files, in the source tree or in the built package. */
export function brandDir(): string | null {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    const d = path.join(dir, "public", "brand");
    if (fs.existsSync(path.join(d, ICON_FILES.light))) return d;
    dir = path.dirname(dir);
  }
  return null;
}

const THEMES = ["light", "dark"] as const;
const icon = (dir: string, file: string, mimeType: string, size: string, theme: Icon["theme"]): Icon => ({
  src: `data:${mimeType};base64,${fs.readFileSync(path.join(dir, file)).toString("base64")}`,
  mimeType,
  sizes: [size],
  theme,
});

/** The light and dark icons, PNG first and then SVG, or none when the files are missing. */
export function serverIcons(): Icon[] {
  const dir = brandDir();
  if (!dir) return [];
  return [
    ...THEMES.map((t) => icon(dir, PNG_FILES[t], "image/png", "256x256", t)),
    ...THEMES.map((t) => icon(dir, ICON_FILES[t], "image/svg+xml", "any", t)),
  ];
}
