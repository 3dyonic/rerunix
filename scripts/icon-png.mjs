#!/usr/bin/env node
// Draws the connector icons as PNG from the brand SVGs, for hosts that do not show SVG icons.
//   node scripts/icon-png.mjs
// Each SVG is drawn centered on a 256 by 256 transparent square and saved next to it in public/brand.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const SIZE = 256;
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "brand");
const pairs = [["rerunix-logo.svg", "rerunix-logo.png"], ["rerunix-icon-dark.svg", "rerunix-icon-dark.png"]];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
  for (const [svg, png] of pairs) {
    const src = `data:image/svg+xml;base64,${fs.readFileSync(path.join(dir, svg)).toString("base64")}`;
    await page.setContent(`<html><body style="margin:0;background:transparent"><img src="${src}" style="display:block;width:${SIZE}px;height:${SIZE}px;object-fit:contain"></body></html>`);
    await page.waitForFunction(() => document.images[0]?.complete);
    await page.screenshot({ path: path.join(dir, png), omitBackground: true, clip: { x: 0, y: 0, width: SIZE, height: SIZE } });
    console.log(`${png}: ${SIZE} by ${SIZE}`);
  }
} finally {
  await browser.close();
}
