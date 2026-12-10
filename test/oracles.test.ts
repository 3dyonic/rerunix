import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SENTENCE_READER } from "../src/core/sentences";
import { TABLE_READER } from "../src/core/tables";

const pkgVer = (name: string) => JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../node_modules", name, "package.json"), "utf8")).version as string;

describe("oracle reader strings match installed versions", () => {
  it("TABLE_READER", () => {
    expect(TABLE_READER).toBe(
      `unified@${pkgVer("unified")} remark-parse@${pkgVer("remark-parse")} remark-gfm@${pkgVer("remark-gfm")} mdast-util-to-string@${pkgVer("mdast-util-to-string")}`,
    );
  });

  it("SENTENCE_READER", () => {
    expect(SENTENCE_READER).toBe(`compromise@${pkgVer("compromise")}`);
  });
});