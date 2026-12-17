import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cardHtml, cardLogo } from "../src/mcp/card";
import { ICON_FILES } from "../src/mcp/icons";

// The card's header shows the unicorn logo, as the approved card design does, not a letter.
const brand = fs.readFileSync(path.join(process.cwd(), "public", "brand", ICON_FILES.dark), "utf8").trim();

describe("the card's logo", () => {
  it("is the unicorn on its light tile, the brand file itself, written into the page once", () => {
    expect(cardLogo()).toBe(brand);
    const html = cardHtml();
    expect(html).toContain(`<template id="logo">${brand}</template>`);
    expect(html.split("<template id=\"logo\">").length).toBe(2);
  });

  it("the header puts the logo in the mark, named Rerunix for screen readers", () => {
    const html = cardHtml();
    expect(html).toContain('document.getElementById("logo")');
    expect(html).toContain('mark.append(logo.content.cloneNode(true))');
    expect(html).toContain('mark.setAttribute("aria-label", "Rerunix")');
    expect(html).not.toContain('el("span", "mark", "R")');
  });

  it("the logo loads nothing and runs nothing", () => {
    expect(brand).not.toMatch(/<script|<image|<use|href=|url\(|<foreignObject|on[a-z]+=/i);
  });
});
