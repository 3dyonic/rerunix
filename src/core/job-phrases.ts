/**
 * Finding the jobs a skill names, in the ways people really write them. Fixed rules and
 * fixed word lists only: no model reads the text. A job is a short phrase that starts with a verb of
 * doing, such as "Write release notes".
 */

/** Verbs of doing. A phrase is a job only when it starts with one of these, in any of its forms. */
export const DOING = new Set(
  `add analyze animate apply audit automate benchmark build calculate capture change check choose clean combine compare compile compose
  compute configure convert create debug define deploy design detect develop diagnose document draft draw edit encrypt decrypt evaluate
  explain export extract fill find fix format generate implement import improve inspect install integrate interpret launch lint make manage
  manipulate measure merge migrate model modify monitor name open optimize organize parse plan polish prepare present prioritize produce
  profile publish read refactor refine render rename reorganize repair replace report research reshape resize restructure restyle review
  rewrite rotate run scaffold schedule scrape search set ship simplify sketch split structure style summarize summarise test tighten
  track transform translate triage troubleshoot tune update upgrade validate verify visualize watermark write`.split(/\s+/),
);

/** Words that are as often a thing as a deed ("style guidelines", "test plan"). They start a job only after "to", in an -ing form, or in a list of deeds. */
const ALSO_A_THING = new Set(
  "style design document model test report name plan format profile schedule structure research review benchmark sketch set track watermark draft change search monitor measure audit import export run launch present".split(" "),
);

/** Words that add nothing to what the job is. Dropped from titles and from the key two jobs are matched on. */
const FILLER = new Set(["a", "an", "the", "my", "your", "our", "their", "this", "that", "these", "those", "some", "any", "me", "us", "please", "new", "existing"]);

/** The plain form of a verb: "creating", "creates" and "created" give "create". Null when it is not a verb of doing. */
export function doingVerb(word: string): string | null {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (DOING.has(w)) return w;
  const tries: string[] = [];
  if (w.endsWith("ing")) {
    const stem = w.slice(0, -3);
    tries.push(stem, stem + "e", stem.replace(/(.)\1$/, "$1"));
  }
  if (w.endsWith("ies")) tries.push(w.slice(0, -3) + "y");
  if (w.endsWith("es")) tries.push(w.slice(0, -2));
  if (w.endsWith("s")) tries.push(w.slice(0, -1));
  // A past form ("generated code", "prioritized steps") describes a thing; it is not a deed.
  return tries.find((t) => DOING.has(t)) ?? null;
}

const LEAD = [
  /^(?:and|or|also|even|just|either|then)\s+/i,
  /^(?:when(?:ever)?|if|any time)\s+/i,
  /^(?:the\s+|a\s+)?(?:users?|someone|people|you(?:'re| are)?|i|they)\s+(?:explicitly\s+)?(?:wants?|asks?|requests?|needs?|would like|is asking|are asking)(?:\s+(?:you|claude|for|about))?(?:\s+to)?\s+/i,
  /^(?:asked|requested|told|needing|wanting|trying|you need|you want|requests?)\s+to\s+/i,
  /^(?:to|for)\s+/i,
  /^(?:help(?:s|ing)?(?:\s+(?:me|you|users?|teams?))?(?:\s+to)?)\s+/i,
];

/** Takes "the user asks to", "whenever", "to help me" and the like off the front of a phrase. */
export function stripLead(text: string): string {
  let t = text.trim();
  for (let again = true; again; ) {
    again = false;
    for (const re of LEAD) {
      const next = t.replace(re, "");
      if (next !== t) {
        t = next;
        again = true;
      }
    }
  }
  return t;
}

/** Where a phrase stops being the job and starts saying how, with what or why. */
const TAIL = /\s+(?:using|with|that|which|through|via|by|so|when|whenever|while|where|whether|like|such as|including|e\.g\.|rather than|instead of|in order|as input|from scratch|based on|across|without|optimized|according)\b.*$|\s*[(:—–].*$|\s+-\s+.*$/i;

const MAX_WORDS = 6;

/**
 * Turns one piece of a sentence into a job title, or null. `before` is the verb of an earlier piece in
 * the same list: "create a poster, piece of art" gives "Create poster" and "Create piece of art".
 */
export function phraseJob(piece: string, before?: { verb: string }): { title: string; verb: string } | null {
  let t = piece
    .replace(/\([^)]*\)/g, " ")
    .replace(/['’]s\b/g, "")
    .replace(/["“”'‘’`*]/g, "")
    .replace(/\b(?:some|any|all|every|various)\s+(?:sorts?|kinds?|types?)\s+of\s+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const bare = stripLead(t);
  const led = bare !== t;
  t = bare;
  t = t.replace(TAIL, "").replace(/[.!?,;]+$/, "").trim();
  if (!t || /[<>{}[\]|\\=@#]|\/\/|^\/|\d{3,}/.test(t)) return null;
  let words = t.split(" ");
  const raw = words[0].toLowerCase();
  const own = doingVerb(raw);
  // A word that is also a thing counts as a deed only where the sentence makes it one.
  const deed = own && (!ALSO_A_THING.has(own) || led || raw.endsWith("ing") || Boolean(before));
  if (own && deed) words = [own, ...words.slice(1)];
  else if (before && !led && inherits(words)) words = [before.verb, ...words];
  else return null;
  let rest = words.slice(1).filter((w) => !FILLER.has(w.toLowerCase()));
  // Too long: keep what is done and to what, and let go of where it leads ("build tools to wrap an API").
  if (rest.length + 1 > MAX_WORDS) {
    const cut = rest.findIndex((w, i) => i >= 1 && /^(?:to|for|in|on|from|into|as)$/i.test(w));
    if (cut > 0) rest = rest.slice(0, cut);
  }
  // "create, read, edit" style lists leave a bare verb: it is not a job without what it is done to.
  if (!rest.length || rest.length + 1 > MAX_WORDS) return null;
  if (/^(?:from|to|in|on|of|it|them|other|similar|into|at|up|out|and|or)$/i.test(rest[0])) return null;
  if (rest.every((w) => /^(?:it|them|things?|stuff|anything|something|everything|tasks?|work|files?)$/i.test(w))) return null;
  const title = [words[0], ...rest].join(" ");
  return { title: title.charAt(0).toUpperCase() + title.slice(1), verb: words[0] };
}

/**
 * A piece with no verb takes the verb before it only when it is plainly a thing: short, no verb form, no file
 * ending, not a single describing word, and not led by "when", "if" or "to" (a condition or another deed).
 */
function inherits(words: string[]): boolean {
  if (words.length > 3) return false;
  // One bare word borrows the verb only as a plural thing ("forms", "PRs"), not as a describing word ("vague").
  const kept = words.filter((w) => !FILLER.has(w.toLowerCase()));
  if (kept.length === 1 && !/[a-z]s$|[A-Z]s$/.test(kept[0])) return false;
  if (/^(?:other|similar|any|some|not|no|never|dont|do|etc|more|sort|kind|whether|either|both|especially|even|as|asks?)$/i.test(words[0])) return false;
  return !words.some((w) => /ing$|^\.|\.$/.test(w) || /^(?:apply|applies|is|are|involved)$/i.test(w));
}

/** Cuts a clause into list pieces on commas, semicolons, "or" and "and", outside brackets. */
export function listPieces(clause: string): string[] {
  const flat = clause.replace(/\([^)]*\)/g, " ");
  return flat
    .split(/\s*[;,]\s*(?:or\s+|and\s+)?|\s+or\s+|\s+and\s+(?=[a-z]+(?:ing|e|te|d)?\s)/i)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** A verb that only shares one object with the verbs before it: "create, read, edit, or manipulate Word documents". */
function spreadVerbs(pieces: string[]): string[] {
  const out = [...pieces];
  for (let i = out.length - 1; i > 0; i--) {
    const obj = out[i].split(" ").slice(1).join(" ");
    if (!obj || !doingVerb(out[i].split(" ")[0])) continue;
    for (let j = i - 1; j >= 0 && out[j].split(" ").length === 1 && doingVerb(out[j]); j--) out[j] = `${out[j]} ${obj}`;
  }
  return out;
}

const TRIGGER =
  /\b(?:use|uses|used|invoke|trigger(?:s|ed)?(?: on)?)\b(?:\s+(?:this|it|the)\b)?(?:\s+skill)?[^.:]{0,24}?\b(?:when(?:ever)?|for|any time|if|to)\b\s*(.+)$|\bwhen(?:ever)?\s+(?:the\s+)?users?\s+(?:wants?|asks?|requests?|needs?)\s+(.+)$|\bwhenever asked to\s+(.+)$|^this\s+(?:includes|means|covers)\b(?:[^:]*:)?\s*(.+)$|^(?:supports|handles|covers|helps with)\s+([a-z]+ing\b.+)$/i;

/** Jobs named in plain words in a description: "Use when the user asks to write release notes, draft a changelog…". */
export function jobsInSentence(sentence: string): { title: string; quote: string }[] {
  const m = sentence.match(TRIGGER);
  if (!m) return [];
  const clause = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? "").trim();
  return jobsInList(clause);
}

export function jobsInList(clause: string): { title: string; quote: string }[] {
  const out: { title: string; quote: string }[] = [];
  let before: { verb: string } | undefined;
  // The lead-in belongs to the whole list, so it comes off first: "wants to create, read or edit decks".
  const bare = stripLead(clause);
  const led = bare !== clause.trim();
  for (const piece of spreadVerbs(listPieces(bare))) {
    const job = phraseJob(led && !before ? `to ${piece}` : piece, before);
    if (!job) continue;
    before = { verb: job.verb };
    out.push({ title: job.title, quote: piece });
  }
  return out;
}

/** What the skill says it does in its first sentence: "Toolkit for styling artifacts" gives "Style artifacts". */
export function jobInOpening(sentence: string): { title: string; quote: string } | null {
  const s = sentence.trim();
  // In an opening a comma mostly sits between describing words ("elaborate, multi-component artifacts"),
  // unless a new deed follows it ("Create new skills, modify existing ones").
  const head = (text: string) =>
    text
      .split(/\s*,\s*/)
      .reduce<string[]>((kept, part, i) => (i > 0 && (kept.length > 1 || doingVerb(part.split(" ")[0]) || /^(?:and|or|in|on|with|for|to|using|that|which|so|as|by|from)\b/i.test(part)) ? (kept.push("\u0000"), kept) : (kept.push(part), kept)), [])
      .join(" ")
      .split("\u0000")[0]
      .split(/\s+(?:and|or)\s+/i)[0];
  const direct = phraseJob(head(s));
  if (direct) return { title: direct.title, quote: s };
  // Otherwise the first deed in it: an -ing form ("for styling artifacts") or a verb after "to" or "help me".
  const words = s.split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    const w = words[i].toLowerCase();
    const after = /^(?:to|me|you|users?|teams?)$/i.test(words[i - 1]);
    if (!doingVerb(w) || !(w.endsWith("ing") || after)) continue;
    const rest = head(words.slice(i).join(" "));
    const job = phraseJob(w.endsWith("ing") ? rest : `to ${rest}`);
    if (job) return { title: job.title, quote: rest };
  }
  return null;
}

export function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z"“(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A quote that states something ("Nobody remembers why") is a complaint in the skill's pitch, not a job. */
export function isStatement(quote: string): boolean {
  const words = quote.trim().split(/\s+/);
  if (doingVerb(words[0])) return false;
  return /\b(?:is|are|was|were|isn't|aren't|remembers?|don't|doesn't|can't|won't|never|nobody|everyone)\b/i.test(quote);
}

/** The key two jobs are matched on: verb in its plain form, filler words dropped, plurals folded. */
export function jobKey(title: string): string {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w && !FILLER.has(w));
  if (!words.length) return "";
  const first = doingVerb(words[0]) ?? words[0];
  const fold = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
  return [first, ...words.slice(1).map(fold)].join("-");
}

const QUOTED = /["“]([^"”]{3,80})["”]/g;

/** Turns a quoted "Use for" phrase into a job title, or null when it only names the skill. */
export function jobTitle(phrase: string, skillName: string): string | null {
  let t = phrase.trim().replace(/[.!?]+$/, "");
  if (/^run\s/i.test(t) || t.toLowerCase() === skillName.toLowerCase()) return null;
  t = t.replace(/\b(my|this|the|our)\s+/gi, "").replace(/\s+/g, " ").trim();
  if (t.length < 3) return null;
  // Template slots and code ("<scene> - bad", "{name}", "a|b") are examples in the skill, not jobs.
  if (/[<>{}[\]|`\\=]/.test(t)) return null;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * The jobs a skill claims, by fixed rules only:
 * 1. plain "Use when the user asks to …" lists in its description (quoted trigger lists are not jobs);
 * 2. bullets under a "Use for" or "When to use" heading in its body.
 * "Done when" attaches a check to a job; it does not name one.
 */
export function claimedJobs(description: string, body: string, name: string): { title: string; quote: string; line?: number }[] {
  const out: { title: string; quote: string; line?: number }[] = [];
  const plain = description.replace(QUOTED, " ");
  for (const s of sentences(plain)) {
    for (const j of jobsInSentence(s)) {
      const titled = jobTitle(j.title, name);
      if (titled) out.push({ ...j, title: titled });
    }
  }
  const lines = body.split("\n");
  let under: "use-for" | "when" | null = null;
  lines.forEach((line, i) => {
    if (/^#{1,4}\s/.test(line)) under = /^#{1,4}\s+use (for|it for)\b/i.test(line) ? "use-for" : /^#{1,4}\s+(when to use|use (this skill |it |this )?when)\b/i.test(line) ? "when" : null;
    else if (under) {
      const m = line.match(/^\s*[-*]\s+(.+)$/);
      if (!m) return;
      if (under === "use-for") {
        const title = jobTitle(m[1].replace(/["“”]/g, ""), name);
        if (title) out.push({ title, quote: m[1], line: i + 1 });
      } else for (const j of jobsInList(m[1].replace(QUOTED, "$1"))) out.push({ ...j, quote: m[1], line: i + 1 });
    }
  });
  const seen = new Set<string>();
  return out
    .filter((j) => {
      const id = jobKey(j.title);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, MAX_JOBS);
}

/** A skill that lists twenty things is describing itself, not naming jobs. The first ones are kept. */
export const MAX_JOBS = 6;

/**
 * Trigger phrases: what the description quotes as a person's words ("check my survey for bias"). Only the
 * description counts, since it is all Claude Code sees before it loads a skill. A template slot or code
 * ("<scene> - bad", "{name}") is not something a person types.
 */
export function triggerPhrases(description: string): string[] {
  const out = new Map<string, string>();
  const re = /["“]([^"”\n]{3,80})["”]|(?:^|[\s(,:])'([^'\n]{3,80})'(?=[\s,.;:)!?]|$)/g;
  for (const m of description.matchAll(re)) {
    const p = (m[1] ?? m[2]).trim().replace(/[\s.,;:\\]+$/, "");
    if (p.length < 3 || /[<>{}|`=]/.test(p)) continue;
    if (!out.has(p.toLowerCase())) out.set(p.toLowerCase(), p);
  }
  return [...out.values()];
}
