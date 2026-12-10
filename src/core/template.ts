/**
 * A skill's output template: the shape the result must have. Read from the output part of SKILL.md (a
 * fenced block or a table) and from template files in the skill folder. For each template: where it is,
 * its format, the headings it requires, the columns of its tables, its labelled fields, and the
 * placeholders left to fill. Fixed rules only.
 */
import fs from "node:fs";
import path from "node:path";
import { partsOf } from "./parts";
import { readTables, unfence } from "./tables";

export interface TemplateShape {
  /** "SKILL.md" or the file's path in the skill folder. */
  source: string;
  /** For a template inside SKILL.md: the lines it spans. */
  lines?: { start: number; end: number };
  /** The fence's language (markdown, json, yaml …), "table" for a bare table, or the file's extension. */
  format: string;
  headings: string[];
  tables: { columns: string[] }[];
  /** "Label:" lines, the fields every result fills. */
  fields: string[];
  /** Placeholders left to fill: [name], {name}, {{name}}, <name>. */
  placeholders: string[];
}

const TEMPLATE_FILE = /(?:^|\/)templates?\/[^/]+\.(?:md|markdown|txt|json|ya?ml|html|csv)$|(?:^|\/)[^/]*template[^/]*\.(?:md|markdown|txt|json|ya?ml|html|csv)$/i;
const PLACEHOLDER = /\{\{\s*[\w .-]{1,40}\s*\}\}|\{[A-Za-z_][\w .-]{0,40}\}|\[[A-Za-z][\w .,'/-]{0,60}\](?!\()|<[A-Za-z][\w .-]{0,40}>/g;
const HTML_TAG = /^<\/?(?:html|head|body|title|meta|link|style|script|br|hr|p|div|span|section|header|footer|main|nav|article|b|i|u|em|strong|small|a|ul|ol|li|table|thead|tbody|tr|td|th|img|svg|path|code|pre|h[1-6]|details|summary|button|input|label|form|select|option|textarea|canvas)\b/i;

const uniq = (xs: string[]) => [...new Set(xs)];

/** The shape of one template's text. */
export function shapeOf(text: string, format: string): Omit<TemplateShape, "source" | "lines"> {
  const body = unfence(text);
  const lines = body.split("\n");
  const structured = /^(?:json|ya?ml|toml|xml)$/i.test(format);
  const headings = structured ? [] : lines.map((l) => l.match(/^#{1,6}\s+(.+?)\s*#*$/)?.[1]).filter((h): h is string => !!h).map((h) => h.replace(/[*_`]/g, "").trim());
  const tables = structured ? [] : readTables(body).map((t) => ({ columns: t.columns }));
  const fields: string[] = structured
    ? []
    : uniq(
        lines
          .map((l) => l.match(/^\s*(?:[-*]\s+)?(?:\*\*([^*:]{1,40}?):?\*\*:?|([A-Z][\w /&()'-]{0,38}?)):\s*(?:\S|$)/))
          .filter((m): m is RegExpMatchArray => !!m && !/^https?$/i.test((m[1] ?? m[2] ?? "").trim()))
          .map((m) => (m[1] ?? m[2]).trim()),
      );
  // Structured text and a front matter block name their fields by top-level key.
  const keys = (block: string) => uniq(block.split("\n").map((l) => l.match(/^([A-Za-z_][\w-]*)\s*:/)?.[1]).filter((k): k is string => !!k));
  const fm = body.match(/^---\n([\s\S]*?)\n---/);
  if (/^ya?ml$/i.test(format)) fields.push(...keys(body));
  else if (fm) fields.unshift(...keys(fm[1]).filter((k) => !fields.includes(k)));
  if (/^json$/i.test(format)) {
    try {
      const v: unknown = JSON.parse(body);
      const top = Array.isArray(v) ? v[0] : v;
      if (top && typeof top === "object") fields.push(...Object.keys(top));
    } catch {
      /* A JSON template with blanks in it does not parse; its fields stay unread. */
    }
  }
  // In markup, <name> is a tag, not a blank to fill.
  const markup = /^(?:html|xml|svg|jsx|tsx|vue)$/i.test(format);
  const placeholders = uniq((body.match(PLACEHOLDER) ?? []).filter((p) => !HTML_TAG.test(p) && !(markup && p.startsWith("<"))).filter((p) => !/^\[[ xX]\]$/.test(p)));
  return { format, headings, tables, fields, placeholders };
}

/** Every output template of a skill: those inside SKILL.md, then template files in its folder. */
export function skillTemplates(markdown: string, dir?: string, files: string[] = []): TemplateShape[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const out: TemplateShape[] = [];
  const output = partsOf(markdown).find((p) => p.name === "output")!;
  for (const span of output.spans) {
    let i = span.start;
    while (i < span.end) {
      const l = lines[i];
      const fence = l.match(/^\s*(`{3,}|~{3,})\s*([\w+-]*)/);
      if (fence) {
        let j = i + 1;
        while (j < span.end && !lines[j].trim().startsWith(fence[1])) j++;
        out.push({ source: "SKILL.md", lines: { start: i + 1, end: j + 1 }, ...shapeOf(lines.slice(i, j + 1).join("\n"), (fence[2] || "text").toLowerCase()) });
        i = j + 1;
        continue;
      }
      if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
        let j = i + 1;
        while (j + 1 < span.end && /^\s*\|.*\|\s*$/.test(lines[j + 1])) j++;
        out.push({ source: "SKILL.md", lines: { start: i + 1, end: j + 1 }, ...shapeOf(lines.slice(i, j + 1).join("\n"), "table") });
        i = j + 1;
        continue;
      }
      i++;
    }
  }
  if (dir) {
    for (const f of files.map((x) => x.replace(/^\.\//, "")).filter((x) => TEMPLATE_FILE.test(x)).sort()) {
      let text = "";
      try {
        text = fs.readFileSync(path.join(dir, f), "utf8");
      } catch {
        continue;
      }
      out.push({ source: f, ...shapeOf(text, path.extname(f).slice(1).toLowerCase()) });
    }
  }
  return out;
}
