/**
 * Reads the tables of a Markdown text: the heading each sits under, its column names and its rows.
 * The reading is done by a Markdown parser, so a cell with a pipe in code or an escaped pipe is read right.
 */
import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** The exact parser versions. Part of every test pack hash: an upgrade makes a new pack. */
export const TABLE_READER = "unified@11.0.5 remark-parse@11.0.0 remark-gfm@4.0.1 mdast-util-to-string@4.0.0";

export interface ReadTable {
  /** The nearest heading above the table, or "" when there is none. */
  heading: string;
  columns: string[];
  rows: string[][];
}

const parser = unified().use(remarkParse).use(remarkGfm);

export function readTables(markdown: string): ReadTable[] {
  const out: ReadTable[] = [];
  let heading = "";
  for (const node of parser.parse(markdown).children) {
    if (node.type === "heading") heading = toString(node).trim();
    // A table shown inside a fenced block is still a table of the output.
    if (node.type === "code") for (const t of readTables(node.value)) out.push({ ...t, heading: t.heading || heading });
    if (node.type !== "table") continue;
    const cells = node.children.map((row) => row.children.map((cell) => toString(cell).trim()));
    if (cells.length) out.push({ heading, columns: cells[0], rows: cells.slice(1) });
  }
  return out;
}

/** A fenced block without its fence lines, so the tables inside it can be read. */
export function unfence(text: string): string {
  return text.replace(/^\s*(```|~~~)[^\n]*\n/, "").replace(/\n\s*(```|~~~)\s*$/, "");
}

/**
 * Words that name something to write rather than a value to pick: a cell listing one of them asks for its
 * parts. Fixed list, the same for every skill.
 */
const SLOT = /^(?:(?:a |the )?(?:date|dates|time|source|sources|reason|role|roles|owner|name|id|ids|n|who|link|project|period|figure|minutes|cadence|screen|step|method|sample|count|quote|theme|insight|finding|evidence|need|ask|choice|level|order|data|duration|trigger|easing|options|gap|flag|note)|.*\b(?:if any|by whom|with ids|by role|per control|to verify|to confirm|set by you|until agreed)\b.*|.*[[\]/].*)$/i;

/** The values a template cell lists, such as [yes, no]. Null when the cell is a free placeholder. */
export function listedValues(cell: string): string[] | null {
  const m = cell.match(/^\[(.+)\]$/);
  if (!m) return null;
  const options = m[1].split(",").map((o) => o.trim().toLowerCase());
  if (options.length < 2 || options.some((o) => !o || /^or\b/.test(o) || o.split(/\s+/).length > 3)) return null;
  // "[finding, source, date]" and "[n, who]" say what to write in the cell, not which values it may hold.
  if (options.some((o) => SLOT.test(o))) return null;
  return options;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The table that has every one of these columns, whatever their order or letter case. */
export function tableWith(tables: ReadTable[], columns: string[]): ReadTable | null {
  return tables.find((t) => columns.every((c) => t.columns.some((x) => same(x, c)))) ?? null;
}

export const columnIndex = (t: ReadTable, column: string) => t.columns.findIndex((x) => same(x, column));
