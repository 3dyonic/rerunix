#!/usr/bin/env node
// One-time port of the Dec 6 `rerunix` scheme edits onto the scheme written by
//   npx open-ds@0.4.2 scheme new rerunix --from content-first --overlay rerunix-overlay.json
// rerunix-overlay.json carries the answers, picks and usage rules. This script carries what an
// overlay cannot hold (README: "a new radius or a new brand"): new primitives (IBM Plex Mono, a 4px
// radius, a fast duration, the slate neutral borrowed from dense-data), the type and control-size
// records, and the brand's font and corner picks. Each change keeps a why and a because.
// It mirrors rerunix-design/rerunix-scheme/make-rerunix-scheme.mjs, the script that built the
// Figma kit, so the code and the kit start from the same values.
// Run once from design-system/: node schemes/port-rerunix.mjs, then npm run tokens.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = join(dirname(fileURLToPath(import.meta.url)), "rerunix");
const read = (p) => JSON.parse(readFileSync(join(here, p), "utf8"));
const write = (p, d) => writeFileSync(join(here, p), JSON.stringify(d, null, 2) + "\n");
const require = createRequire(import.meta.url);
const odsRoot = dirname(require.resolve("open-ds/package.json"));
const dense = JSON.parse(readFileSync(join(odsRoot, "assets/schemes/dense-data/scheme.json"), "utf8"));

const why = (w, b) => ({ "open-ds": { why: w, because: b } });
const files = ["scheme.json", ...readdirSync(join(here, "scopes")).map((f) => `scopes/${f}`), "brands/default.json"];
const docs = Object.fromEntries(files.map((f) => [f, read(f)]));

// 1. Answers that differ from content-first. Each lives in scheme.json or in its scope file.
const answers = {
  "typography.values": ["regular", "Developers read at a desk, next to the editor: a 16px body, not the 18px of a long article."],
  "brand.q3": ["grotesque-mono", "Inter for text and interface; IBM Plex Mono for commands, versions, hashes and counts, which are code."],
  "shape.values": ["slightly-rounded", "Precise: 4px corners on controls read as a tool, not as a magazine."],
  "accessibility.values": ["pointer", "At a desk with a mouse or trackpad: 40px controls, with a 44px hit area kept for small ones."],
  "motion.values": ["fast", "Visits are short and actions rare: feedback lands in 120ms."],
  "color.definition": ["neutral-brand", "A cool slate neutral and one navy ink ramp. Slate is borrowed from dense-data, not invented."],
};
for (const [q, [option, w]] of Object.entries(answers)) {
  const hit = Object.values(docs).flatMap((d) => d.answers ?? []).find((a) => a.question === q);
  if (!hit) throw new Error(`answer ${q} not found`);
  hit.option = option;
  hit.why = w;
}

// 2. Primitives (scheme.json).
const s = docs["scheme.json"];
const P = s.tokens.primitive;
P.font.family["ibm-plex-mono"] = {
  $type: "fontFamily",
  $value: '"IBM Plex Mono", ui-monospace, monospace',
  $extensions: why("Commands, versions, hashes and counts are code: a mono face people know from their editor.", ["brand.q3"]),
};
P.radius["4"] = { $type: "dimension", $value: "0.25rem", $extensions: why("A slight corner for a precise tool.", ["shape.values"]) };
P.duration.fast = {
  $type: "duration",
  $value: "120ms",
  $description: "Fast: quick feedback, about 120ms.",
  $extensions: why("Short visits and rare actions want quick feedback.", ["motion.values"]),
};
P.color.slate = structuredClone(dense.tokens.primitive.color.slate);
P.color.slate.$description = "The slate hue, borrowed from dense-data: a cool neutral for a precise tool.";
for (const mode of ["light", "dark"]) {
  for (const [step, leaf] of Object.entries(P.color.slate[mode])) {
    if (step.startsWith("$")) continue;
    leaf.$extensions = why(
      `Slate ${mode} ${step}, copied from dense-data's slate: the cool neutral that color.definition (neutral-brand) asks for, so surfaces and text stay quiet next to the navy ink.`,
      ["color.definition"],
    );
  }
}
delete P.color.stone;

// 3. Records: type (typography scope) and control size (scheme.json).
const typeRec = docs["scopes/typography.json"].tokens.semantic.type.$extensions["open-ds"];
Object.assign(typeRec, {
  base: 16,
  ratio: 1.125,
  steps: { display: 6, title: 4, heading: 2, body: 0, label: -1, caption: -2, data: -1 },
  why: "A 16px body for desk reading (typography.values regular) and a 1.125 ratio, two steps between heading levels. Data sits one step down, in mono.",
});
const sizeRec = s.tokens.semantic.size.$extensions["open-ds"];
Object.assign(sizeRec, {
  default: 44,
  why: "Pointer use (accessibility.values pointer), but a row takes the default and must hold the 44px hit area, so the default is 44px. Compact is one 4px step below, 40px, for buttons beside text.",
});

// 4. Motion: feedback uses the fast duration.
for (const d of Object.values(docs)) {
  const fb = d.tokens?.semantic?.motion?.duration?.feedback;
  if (fb) {
    fb.$value = "{duration.fast}";
    fb.$extensions = why("120ms: quick feedback for rare actions in a short visit.", ["motion.values", "scenarios.q2"]);
  }
}

// 5. Every stone reference becomes slate (brands and anything else that points at it).
for (const f of files) {
  docs[f] = JSON.parse(JSON.stringify(docs[f]).replaceAll("{color.stone.", "{color.slate."));
}

// 6. The brand: fonts and corners.
const b = docs["brands/default.json"].tokens.brands.default;
b.label = "Rerunix";
b.description = "Navy ink on cool slate; Inter with IBM Plex Mono for code.";
const base = b.theme.base;
for (const r of Object.keys(base.type)) {
  base.type[r]["font-family"] = {
    $type: "fontFamily",
    $value: r === "data" ? "{font.family.ibm-plex-mono}" : "{font.family.inter}",
    $extensions: why(
      r === "data" ? "IBM Plex Mono: counts, versions, hashes and commands are code." : "Inter: one plain sans for text and interface.",
      ["brand.q3"],
    ),
  };
}
for (const r of ["control", "element", "option"]) {
  base.radius[r] = { $type: "dimension", $value: "{radius.4}", $extensions: why("4px: a slight corner that reads as a precise tool.", ["shape.values", "brand.q1"]) };
}
base.radius.surface = { $type: "dimension", $value: "{radius.8}", $extensions: why("8px: one step above controls, so cards and menus read as objects.", ["shape.values"]) };

// 7. Fixes the 0.4.2 build asks for (its rules, not taste). people.q2 is aa-plus, so text on a fill
// needs 7:1. The navy, status and secondary-text picks move one step deeper; rows hold the 44px
// hit area; icons fill one label line.
const dark = b.theme.dark.color;
const pick = (node, value, w) => {
  node.$value = value;
  const keep = node.$extensions?.["open-ds"] ?? {};
  delete keep.generated;
  node.$extensions = { "open-ds": { ...keep, why: w, because: ["people.q2", "color.definition"] } };
};
const P2 = docs["scheme.json"].tokens.primitive;
pick(dark.text.secondary, "{color.neutral.700}", "Dark slate 700: secondary text keeps 7:1 on every dark surface, pressed included (people.q2 aa-plus).");
pick(dark.action.primary["@"], "{color.navy.dark.700}", "Dark navy 700: the dark label on the primary button reaches 7:1 (people.q2 aa-plus).");
pick(dark.action.primary.hover, "{color.navy.dark.800}", "Dark navy 800: one step lighter than the button, so hover reads as a change.");
pick(dark.text.link, "{color.navy.dark.800}", "Dark navy 800: links keep 7:1 on floating surfaces too (people.q2 aa-plus).");
const light = b.theme.light.color;
for (const [tone, hue] of [["success", "green"], ["warning", "amber"], ["danger", "red"]]) {
  pick(light.status[tone]["@"], `{color.${hue}.light.700}`, `Step 700: Rerunix writes verdicts (Helps, No benefit shown) in the ${tone} colour on the canvas, so it keeps 7:1 (people.q2 aa-plus).`);
}
// Labels sit on one line (buttons, nav, badges), so they take the tight line; icons then fill one label line.
const typeRec2 = docs["scopes/typography.json"].tokens.semantic.type.$extensions["open-ds"];
const lh = typeRec2["line-height"];
lh.snug.roles = lh.snug.roles.filter((r) => r !== "label");
lh.tight.roles = [...lh.tight.roles, "label"];
typeRec2.why += " Labels are one line (buttons, navigation, badges), so they take the tight line height.";

P2.size["18"] = { $type: "dimension", $value: "1.125rem", $extensions: why("18px: one label line, so an icon sits the height of the words beside it.", ["iconography.values"]) };
const icon = docs["scopes/iconography.json"].tokens.semantic.size.icon["@"];
icon.$value = "{size.18}";
icon.$extensions = why("18px fills one label line (14px label on the tight line) that icons sit beside in navigation and buttons.", ["iconography.values", "iconography.count", "iconography.lands"]);

for (const f of files) write(f, docs[f]);
console.log("Ported the rerunix edits into schemes/rerunix. Next: npm run tokens");
