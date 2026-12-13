/**
 * The Rerunix icon in the connector's server info, so a host can show the unicorn logo next to the connector.
 * The pictures travel inside the answer as data, so the host fetches nothing from the network.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ICON_FILES = { light: "rerunix-logo.svg", dark: "rerunix-icon-dark.svg" } as const;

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

/** The light and dark icons, or none when the files are missing. */
export function serverIcons(): Icon[] {
  const dir = brandDir();
  if (!dir) return [];
  return (Object.keys(ICON_FILES) as (keyof typeof ICON_FILES)[]).map((theme) => ({
    src: `data:image/svg+xml;base64,${fs.readFileSync(path.join(dir, ICON_FILES[theme])).toString("base64")}`,
    mimeType: "image/svg+xml",
    sizes: ["any"],
    theme,
  }));
}
