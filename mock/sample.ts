/**
 * Sample data for Phase 1: one repo, 5 skills, 9 jobs, through the base flow.
 * Everything here is labelled "Sample data" in the app and in MCP answers. Skill lines quoted
 * from pdes-ux-writing are real (90n Claude for Product Designers pack); every run, score, use
 * and PR number is made up to show the screens.
 */
import type {
  Anatomy,
  Check,
  Draft,
  Impact,
  Job,
  Promises,
  RatingLoop,
  ObservedUse,
  Skill,
  Source,
  TestRunSummary,
} from "../src/api/schema";

export const SAMPLE_REPO = "~/code/acme-checkout";
export const SAMPLE_SCAN = "2026-12-08T09:58:00Z";

export const sources: Source[] = [
  { id: "repo", kind: "repo", label: "This repo", path: "~/code/acme-checkout/.claude/skills", builtIn: true, skillCount: 4 },
  { id: "design-pack", kind: "folder", label: "Design pack", path: "~/skills/product-designers-pack", builtIn: false, skillCount: 1 },
];

export const skills: Skill[] = [
  {
    id: "pdes-ux-writing",
    name: "pdes-ux-writing",
    maker: "90n",
    sourceId: "design-pack",
    path: ".claude/skills/pdes-ux-writing",
    description:
      'Write every string for one flow in a single copy deck, with labels, buttons, helper text, errors that say what happened and what to do next, empty states, length limits, a glossary check and the approvals still needed. Use for "fix my error messages", "copy deck for this flow", "better button labels".',
    purpose: "Writes every string of a flow into one copy deck: buttons, errors, empty states.",
    tokens: 6200,
    uses: 19,
    state: "needs-rating",
    version: "e81b2c4",
    jobIds: ["fix-error-messages", "write-copy-deck", "better-button-labels"],
    addedAt: "2026-12-01",
  },
  {
    id: "ux-copy",
    name: "ux-copy",
    maker: "Anthropic",
    sourceId: "repo",
    path: ".claude/skills/ux-copy",
    description: "Review and rewrite interface copy. Use when error messages are vague or empty states say nothing.",
    purpose: "Reviews interface copy and rewrites vague errors and empty states.",
    tokens: 3900,
    uses: 8,
    state: "needs-rating",
    version: "91fa03d",
    jobIds: ["fix-error-messages", "write-empty-states"],
    addedAt: "2026-11-20",
  },
  {
    id: "shadcn",
    name: "shadcn",
    maker: "shadcn",
    sourceId: "repo",
    path: ".claude/skills/shadcn",
    description: "Add shadcn/ui components to a project, build forms with them, and verify the result in a browser.",
    purpose: "Adds shadcn/ui components and builds forms with them.",
    tokens: 11400,
    uses: 23,
    state: "changed",
    version: "e4734c7",
    jobIds: ["add-ui-component", "build-form", "review-before-handoff"],
    addedAt: "2026-11-02",
  },
  {
    id: "web-design-guidelines",
    name: "web-design-guidelines",
    maker: "Vercel Labs",
    sourceId: "repo",
    path: ".claude/skills/web-design-guidelines",
    description: "100+ usability rules, colour contrast checks and a pre-handoff check for web interfaces.",
    purpose: "Checks a screen against 100+ usability rules before handoff.",
    tokens: 10800,
    uses: 11,
    state: "proven",
    version: "3c0d9a1",
    jobIds: ["review-before-handoff", "check-colour-contrast"],
    addedAt: "2026-11-14",
  },
  {
    id: "hue",
    name: "hue",
    maker: "dominikmartn",
    sourceId: "repo",
    path: ".claude/skills/hue",
    description: "Turn a brand into a design system: colours, type and tokens from a logo or a site.",
    purpose: "Turns a brand into colours, type and tokens.",
    tokens: 8300,
    uses: 4,
    state: "not-run",
    version: "7a62e10",
    jobIds: ["brand-to-design-system"],
    addedAt: "2026-12-06",
  },
];

const copyChecks: Check[] = [
  { id: "c-buttons", label: 'No button reads "Submit", "OK" or "Click here"', by: "script", kind: "Banned words", fromLine: "Done When, line 56" },
  { id: "c-next-step", label: "Every error names what happened and offers a next step", by: "script", kind: "Columns filled", fromLine: "Done When, line 55" },
  { id: "c-codes", label: "No error codes or system names in a message", by: "script", kind: "Pattern", fromLine: "Quality Bar, line 60" },
  { id: "c-rows", label: "Every string in the flow has a row", by: "script", kind: "String coverage", fromLine: "Done When, line 54" },
  { id: "c-limits", label: "Every row has a limit and a longest version", by: "script", kind: "Columns filled", fromLine: "Done When, line 57" },
  { id: "c-glossary", label: "Labels match the glossary word for word", by: "script", kind: "Fixed value", fromLine: "Workflow, line 27" },
];

const componentChecks: Check[] = [
  { id: "k-import", label: "New components import from components/ui", by: "script", kind: "Code pattern" },
  { id: "k-tokens", label: "No raw colours or pixel sizes in the new code", by: "script", kind: "Token use" },
  { id: "k-lint", label: "The repo's lint passes", by: "script", kind: "Repo check" },
  { id: "k-types", label: "The repo's type check passes", by: "script", kind: "Repo check" },
  { id: "k-render", label: "The page renders with no console errors", by: "script", kind: "Page behaves" },
  { id: "k-cn", label: "Class names are merged with cn()", by: "script", kind: "Code pattern" },
];

const contrastChecks: Check[] = [
  { id: "x-text", label: "Body text is at least 4.5:1 on its background", by: "script", kind: "Contrast" },
  { id: "x-large", label: "Large text is at least 3:1", by: "script", kind: "Contrast" },
  { id: "x-ui", label: "Borders of inputs are at least 3:1", by: "script", kind: "Contrast" },
  { id: "x-states", label: "Hover and focus states are checked too", by: "script", kind: "Page behaves" },
  { id: "x-line", label: "Every issue points to a real line of code", by: "script", kind: "Trace" },
];

export const jobs: Job[] = [
  {
    id: "fix-error-messages",
    title: "Fix error messages",
    category: "Copy",
    uses: 14,
    state: "needs-rating",
    claims: [
      { skillId: "pdes-ux-writing", quote: '"fix my error messages"', line: 3 },
      { skillId: "ux-copy", quote: "Use when error messages are vague", line: 3 },
    ],
    checks: copyChecks,
    sampleInput: "5 files from this repo with user-facing errors: signup, payment, settings, upload and invite. Every skill gets the same files.",
    estimate: {
      runs: 9,
      runsPerSide: 3,
      tokens: 219000,
      minutes: 9,
      model: "Claude Sonnet 5.5 · your Claude Code plan",
      parallel: 3,
      perSide: [
        { skillId: "pdes-ux-writing", perRun: 31000, total: 93000 },
        { skillId: "ux-copy", perRun: 24000, total: 72000 },
        { skillId: null, perRun: 18000, total: 54000 },
      ],
    },
    result: {
      ranAt: "2026-12-08T09:40:00Z",
      runs: 9,
      tokens: 214000,
      title: "Use pdes-ux-writing for this job",
      summary:
        "pdes-ux-writing passes 5 of 6 checks in all 3 runs. With no skill, 3 of 6 pass. ux-copy does worse than no skill: it leaves error codes like ERR_402 in the message.",
      sides: [
        { skillId: "pdes-ux-writing", passed: 5, total: 6, runsAgree: 3, runs: 3, tokensPerRun: 31000, verdict: "best", runIds: ["r-101", "r-102", "r-103"] },
        { skillId: "ux-copy", passed: 2, total: 6, runsAgree: 3, runs: 3, tokensPerRun: 24000, verdict: "no-benefit", runIds: ["r-104", "r-105", "r-106"] },
        { skillId: null, passed: 3, total: 6, runsAgree: 3, runs: 3, tokensPerRun: 18000, verdict: "baseline", runIds: ["r-107", "r-108", "r-109"] },
      ],
      byCheck: [
        { checkId: "c-buttons", results: { "pdes-ux-writing": "pass", "ux-copy": "pass", none: "fail" } },
        { checkId: "c-next-step", results: { "pdes-ux-writing": "pass", "ux-copy": "pass", none: "pass" } },
        { checkId: "c-codes", results: { "pdes-ux-writing": "pass", "ux-copy": "fail", none: "fail" } },
        { checkId: "c-rows", results: { "pdes-ux-writing": "pass", "ux-copy": "fail", none: "pass" } },
        { checkId: "c-limits", results: { "pdes-ux-writing": "pass", "ux-copy": "fail", none: "fail" } },
        { checkId: "c-glossary", results: { "pdes-ux-writing": "fail", "ux-copy": "fail", none: "pass" } },
      ],
      checkNote: "What the scripts found, the same in all 3 runs. With no skill, Claude writes \"Submit\" on two buttons and leaves error codes in.",
    },
    pendingRatings: 3,
  },
  {
    id: "add-ui-component",
    title: "Add a UI component",
    category: "Code",
    uses: 21,
    state: "proven",
    claims: [{ skillId: "shadcn", quote: "Add shadcn/ui components to a project", line: 3 }],
    checks: componentChecks,
    sampleInput: "3 tasks from this repo's issues: a date picker on /checkout, a toast after save, a tabs control on /settings.",
    estimate: {
      runs: 6, runsPerSide: 3, tokens: 96000, minutes: 7, model: "Claude Sonnet 5.5 · your Claude Code plan", parallel: 3,
      perSide: [{ skillId: "shadcn", perRun: 21000, total: 63000 }, { skillId: null, perRun: 11000, total: 33000 }],
    },
    result: {
      ranAt: "2026-12-05T15:12:00Z",
      runs: 6,
      tokens: 93000,
      title: "Use shadcn for this job",
      summary: "With shadcn, 5 of 6 checks pass in every run. With no skill, Claude writes raw colours and its own button, and 2 of 6 pass.",
      sides: [
        { skillId: "shadcn", passed: 5, total: 6, runsAgree: 3, runs: 3, tokensPerRun: 21000, verdict: "best", runIds: ["r-061", "r-062", "r-063"] },
        { skillId: null, passed: 2, total: 6, runsAgree: 2, runs: 3, tokensPerRun: 11000, verdict: "baseline", runIds: ["r-064", "r-065", "r-066"] },
      ],
      byCheck: [
        { checkId: "k-import", results: { shadcn: "pass", none: "fail" } },
        { checkId: "k-tokens", results: { shadcn: "pass", none: "fail" } },
        { checkId: "k-lint", results: { shadcn: "pass", none: "pass" } },
        { checkId: "k-types", results: { shadcn: "pass", none: "pass" } },
        { checkId: "k-render", results: { shadcn: "fail", none: "fail" } },
        { checkId: "k-cn", results: { shadcn: "pass", none: "fail" } },
      ],
      checkNote: "Neither side passes the browser check: the date picker throws a hydration warning on /checkout.",
    },
    pendingRatings: 0,
  },
  {
    id: "better-button-labels",
    title: "Better button labels",
    category: "Copy",
    uses: 9,
    state: "proven",
    claims: [{ skillId: "pdes-ux-writing", quote: '"better button labels"', line: 3 }],
    checks: copyChecks.slice(0, 1).concat(copyChecks.slice(5)),
    sampleInput: "Every button in src/: 41 labels across 12 files.",
    estimate: null,
    result: {
      ranAt: "2026-12-07T11:02:00Z",
      runs: 6,
      tokens: 61000,
      title: "Use pdes-ux-writing for this job",
      summary: "Both checks pass with the skill in all 3 runs. With no skill, \"Submit\" stays on 3 buttons.",
      sides: [
        { skillId: "pdes-ux-writing", passed: 2, total: 2, runsAgree: 3, runs: 3, tokensPerRun: 14000, verdict: "best", runIds: ["r-081", "r-082", "r-083"] },
        { skillId: null, passed: 1, total: 2, runsAgree: 3, runs: 3, tokensPerRun: 6000, verdict: "baseline", runIds: ["r-084", "r-085", "r-086"] },
      ],
      byCheck: [
        { checkId: "c-buttons", results: { "pdes-ux-writing": "pass", none: "fail" } },
        { checkId: "c-glossary", results: { "pdes-ux-writing": "pass", none: "pass" } },
      ],
      checkNote: "The glossary check passes on both sides: this repo's labels already match.",
    },
    pendingRatings: 0,
  },
  {
    id: "check-colour-contrast",
    title: "Check colour contrast",
    category: "Review",
    uses: 6,
    state: "proven",
    claims: [{ skillId: "web-design-guidelines", quote: "colour contrast checks", line: 3 }],
    checks: contrastChecks,
    sampleInput: "3 pages from this repo: /checkout, /settings and /signup.",
    estimate: null,
    result: {
      ranAt: "2026-12-04T10:30:00Z",
      runs: 6,
      tokens: 66000,
      title: "web-design-guidelines helps a little",
      summary: "With the skill, 4 of 5 checks pass; with no skill, 3 of 5. It finds the input borders, but doesn't point to the line of code.",
      sides: [
        { skillId: "web-design-guidelines", passed: 4, total: 5, runsAgree: 3, runs: 3, tokensPerRun: 11000, verdict: "helps", runIds: ["r-041", "r-042", "r-043"] },
        { skillId: null, passed: 3, total: 5, runsAgree: 3, runs: 3, tokensPerRun: 4000, verdict: "baseline", runIds: ["r-044", "r-045", "r-046"] },
      ],
      byCheck: [
        { checkId: "x-text", results: { "web-design-guidelines": "pass", none: "pass" } },
        { checkId: "x-large", results: { "web-design-guidelines": "pass", none: "pass" } },
        { checkId: "x-ui", results: { "web-design-guidelines": "pass", none: "fail" } },
        { checkId: "x-states", results: { "web-design-guidelines": "pass", none: "pass" } },
        { checkId: "x-line", results: { "web-design-guidelines": "fail", none: "fail" } },
      ],
      checkNote: "Neither side names the file and line of the colour it flags.",
    },
    pendingRatings: 0,
  },
  {
    id: "build-form",
    title: "Build a form with validation",
    category: "Code",
    uses: 7,
    state: "changed",
    claims: [{ skillId: "shadcn", quote: "build forms with them", line: 3 }],
    checks: componentChecks.slice(0, 4),
    sampleInput: "The address form on /checkout, rebuilt with validation on every field.",
    estimate: {
      runs: 6, runsPerSide: 3, tokens: 84000, minutes: 6, model: "Claude Sonnet 5.5 · your Claude Code plan", parallel: 3,
      perSide: [{ skillId: "shadcn", perRun: 18000, total: 54000 }, { skillId: null, perRun: 10000, total: 30000 }],
    },
    result: null,
    pendingRatings: 0,
  },
  {
    id: "review-before-handoff",
    title: "Review a screen before handoff",
    category: "Review",
    uses: 5,
    state: "not-run",
    claims: [
      { skillId: "web-design-guidelines", quote: "a pre-handoff check", line: 3 },
      { skillId: "shadcn", quote: "verify the result in a browser", line: 3 },
    ],
    checks: [
      { id: "h-render", label: "The screen renders with no console errors", by: "script", kind: "Page behaves" },
      { id: "h-states", label: "Every list has an empty state", by: "script", kind: "Code pattern" },
      { id: "h-line", label: "Every issue points to a real line of code", by: "script", kind: "Trace" },
      { id: "h-twice", label: "No issue is reported twice", by: "script", kind: "Trace" },
      { id: "h-done", label: "Did this get the job done?", by: "rating" },
    ],
    sampleInput: "The /settings screen and its 4 components.",
    estimate: {
      runs: 9, runsPerSide: 3, tokens: 132000, minutes: 10, model: "Claude Sonnet 5.5 · your Claude Code plan", parallel: 3,
      perSide: [
        { skillId: "web-design-guidelines", perRun: 16000, total: 48000 },
        { skillId: "shadcn", perRun: 19000, total: 57000 },
        { skillId: null, perRun: 9000, total: 27000 },
      ],
    },
    result: null,
    pendingRatings: 0,
  },
  {
    id: "write-copy-deck",
    title: "Write the copy deck for a flow",
    category: "Copy",
    uses: 4,
    state: "not-run",
    claims: [{ skillId: "pdes-ux-writing", quote: '"copy deck for this flow"', line: 3 }],
    checks: copyChecks,
    sampleInput: "The invite flow: 4 screens, no copy yet.",
    estimate: {
      runs: 6, runsPerSide: 3, tokens: 108000, minutes: 8, model: "Claude Sonnet 5.5 · your Claude Code plan", parallel: 3,
      perSide: [{ skillId: "pdes-ux-writing", perRun: 26000, total: 78000 }, { skillId: null, perRun: 10000, total: 30000 }],
    },
    result: null,
    pendingRatings: 0,
  },
  {
    id: "write-empty-states",
    title: "Write empty states",
    category: "Copy",
    uses: 3,
    state: "not-run",
    claims: [{ skillId: "ux-copy", quote: "empty states say nothing", line: 3 }],
    checks: [
      { id: "e-start", label: "Every empty state says how to start", by: "script", kind: "Columns filled" },
      { id: "e-what", label: "Every empty state says what goes here", by: "script", kind: "Columns filled" },
      { id: "e-done", label: "Did this get the job done?", by: "rating" },
    ],
    sampleInput: "The 6 lists in /dashboard and /settings.",
    estimate: {
      runs: 6, runsPerSide: 3, tokens: 54000, minutes: 5, model: "Claude Sonnet 5.5 · your Claude Code plan", parallel: 3,
      perSide: [{ skillId: "ux-copy", perRun: 12000, total: 36000 }, { skillId: null, perRun: 6000, total: 18000 }],
    },
    result: null,
    pendingRatings: 0,
  },
  {
    id: "brand-to-design-system",
    title: "Turn a brand into a design system",
    category: "Design",
    uses: 4,
    state: "not-run",
    claims: [{ skillId: "hue", quote: "Turn a brand into a design system", line: 3 }],
    checks: [{ id: "b-done", label: "Did this get the job done?", by: "rating" }],
    sampleInput: "No checks fit this job yet: no script can tell whether a palette suits a brand. It goes to your rating list.",
    estimate: null,
    result: null,
    pendingRatings: 0,
  },
];

const pdesCriteria = [
  { id: "p-rows", text: "Every string in the flow has a row, including helper text" },
  { id: "p-plain", text: "Plain words a user would say" },
  { id: "p-unknown", text: 'An error whose real cause is unknown reads "cause not confirmed"' },
  { id: "p-clarity", text: "Voice rules bend for errors: clarity first" },
  { id: "p-done", text: "Did this get the job done?" },
];
const uxCriteria = [
  { id: "u-plain", text: "Plain words a user would say" },
  { id: "u-what", text: "Every error says what happened" },
  { id: "u-useful", text: "Useful: the user knows what to do next" },
  { id: "u-done", text: "Did this get the job done?" },
];

export const ratingLoops: RatingLoop[] = [
  {
    jobId: "fix-error-messages",
    ranAt: "2026-12-08T09:40:00Z",
    runs: 9,
    title: "Use pdes-ux-writing for this job",
    summary: "Its general score beats no skill on every run. ux-copy shows no benefit: its scripts found error codes left in 2 of 5 files.",
    pairs: [
      {
        id: "pair-1", jobId: "fix-error-messages", skillId: "pdes-ux-writing", file: "src/forms/signup.tsx", index: 1, of: 3,
        withSkill: [
          { key: "email.invalid", text: "Enter an email like name@example.com." },
          { key: "password.short", text: "Use at least 8 characters for your password." },
          { key: "server.unknown", text: "We couldn't save your details. Cause not confirmed. Try again in a minute." },
        ],
        noSkill: [
          { key: "email.invalid", text: "Please enter a valid email address." },
          { key: "password.short", text: "Password is too short." },
          { key: "server.unknown", text: "Something went wrong on our end." },
        ],
        criteria: pdesCriteria, answers: {}, done: false,
      },
      {
        id: "pair-2", jobId: "fix-error-messages", skillId: "pdes-ux-writing", file: "src/checkout/payment.tsx", index: 2, of: 3,
        withSkill: [
          { key: "card.declined", text: "Your bank declined the card. Try another card." },
          { key: "card.expired", text: "This card has expired. Check the date or use another card." },
          { key: "amount.limit", text: "Payments over $5,000 need a bank transfer. Choose Bank transfer to continue." },
        ],
        noSkill: [
          { key: "card.declined", text: "Payment failed (ERR_402). Please try again." },
          { key: "card.expired", text: "Invalid card." },
          { key: "amount.limit", text: "Amount exceeds limit." },
        ],
        criteria: pdesCriteria, answers: {}, done: false,
      },
      {
        id: "pair-3", jobId: "fix-error-messages", skillId: "ux-copy", file: "src/forms/signup.tsx", index: 3, of: 3,
        withSkill: [
          { key: "email.invalid", text: "That email doesn't look right. Check it and try again." },
          { key: "password.short", text: "Your password needs 8 or more characters." },
          { key: "server.unknown", text: "We hit a snag (ERR_SAVE_500). Please try again." },
        ],
        noSkill: [
          { key: "email.invalid", text: "Please enter a valid email address." },
          { key: "password.short", text: "Password is too short." },
          { key: "server.unknown", text: "Something went wrong on our end." },
        ],
        criteria: uxCriteria, answers: {}, done: false,
      },
    ],
    scores: [
      {
        skillId: "pdes-ux-writing",
        promises: 11,
        script: { withSkill: { passed: 5, total: 6 }, noSkill: { passed: 3, total: 6 }, tests: 6, scriptsOnly: { withSkill: 5 / 6, noSkill: 3 / 6 } },
        rating: { withSkill: { points: 0, total: 5 }, noSkill: { points: 0, total: 5 }, criteria: 5, raters: 0 },
        tokens: { withSkill: 31000, noSkill: 18000 },
        status: "scripts-only",
      },
      {
        skillId: "ux-copy",
        promises: 9,
        script: { withSkill: { passed: 2, total: 5 }, noSkill: { passed: 3, total: 5 }, tests: 5, scriptsOnly: { withSkill: 2 / 5, noSkill: 3 / 5 } },
        rating: { withSkill: { points: 0, total: 4 }, noSkill: { points: 0, total: 4 }, criteria: 4, raters: 0 },
        tokens: { withSkill: 24000, noSkill: 18000 },
        status: "scripts-only",
      },
    ],
    disagreements: [
      {
        id: "d-useful-codes",
        jobId: "fix-error-messages",
        skillId: "ux-copy",
        text: 'You marked "Useful" as Met on ux-copy, but the pattern test found an error code (ERR_SAVE_500) in the same message. Should "useful" include "no error codes"?',
        proposedTest: "Useful messages have no error codes",
        accepted: false,
        proof: { goodPass: "8 of 8 good messages pass", brokenFail: "8 of 8 fail when an error code like ERR_402 is added", twice: "Ran twice, identical result" },
      },
    ],
  },
];

export const promises: Promises[] = [
  {
    skillId: "pdes-ux-writing",
    checksHash: "3f9a…c21",
    skillVersion: "e81b…",
    items: [
      { id: "pr-1", text: "Every string in the flow has a row, including helper text and confirmations", section: "Done When", by: "script", kind: "String coverage", checks: "Reads the changed code. Every user-facing string it finds must appear in the table.", proof: "Catches one toast left out · accepts the full table" },
      { id: "pr-2", text: "Every error names what happened and offers a next step", section: "Done When", by: "script", kind: "Columns filled", checks: "Every error row has \"What happened\" and \"Next step\" filled. It checks the text is there, not that the step works.", proof: "Catches an empty Next step · accepts a filled one" },
      { id: "pr-3", text: 'No button reads "Submit", "OK" or "Click here"', section: "Done When", by: "script", kind: "Banned words", checks: "No button label equals Submit, OK or Click here, in any case.", proof: 'Catches "Submit" · accepts "Save changes"' },
      { id: "pr-4", text: "Every row has a limit, a longest realistic version and an approval mark, or a placeholder for each", section: "Done When", by: "script", kind: "Columns filled", checks: "Limit, Longest version and Approval are filled or hold the placeholder.", proof: "Catches a blank limit · accepts the placeholder" },
      { id: "pr-5", text: "Internal names, error codes and system terms stay out of the message", section: "Quality Bar", by: "script", kind: "Pattern", checks: "No error codes (ERR_42, 0x1F), snake_case or names from the repo's own code appear in a message.", proof: 'Catches "ERR_TOKEN_EXPIRED" · accepts "Your session ended"' },
      { id: "pr-6", text: "Copy is a draft until the content owner approves it", section: "Quality Bar", by: "script", kind: "If-then", checks: 'Status reads "draft" on every row without an owner\'s approval.', proof: 'Catches "final" with no approval · accepts "draft"' },
      { id: "pr-7", text: "Plain words a user would say", section: "Quality Bar", by: "rating", checks: "", whyNotScript: "A script can spot codes, not whether a word is plain to a person.", question: "Would a user say these words?" },
      { id: "pr-8", text: 'An error whose real cause is unknown reads "cause not confirmed"', section: "Quality Bar", by: "rating", checks: "", whyNotScript: "Only the repo's owner knows which causes are really unknown.", question: "Is every guessed cause marked as not confirmed?" },
      { id: "pr-9", text: "Voice rules bend for errors and for anything about money, data or deletion: clarity first", section: "Quality Bar", by: "rating", checks: "", whyNotScript: "Clarity is a judgement.", question: "On money, data and deletion, is it clear before it's friendly?" },
      { id: "pr-10", text: "Every error names what happened and offers a next step (would it help?)", section: "Done When", by: "rating", checks: "", whyNotScript: "The script checks the step is written. Only you can tell if it would help.", question: "Would the next step get the user unstuck?" },
      { id: "pr-11", text: "Did this get the job done?", section: "Asked on every job", by: "rating", checks: "", whyNotScript: "The one question every job asks a person.", question: "Did this get the job done?" },
    ],
  },
];

const SEVEN = ["2026-12-09T11:40:00+02:00", "2026-12-09T09:12:00+02:00", "2026-12-08T16:30:00+02:00", "2026-12-08T10:05:00+02:00", "2026-12-07T14:48:00+02:00", "2026-12-05T12:20:00+02:00", "2026-12-04T09:30:00+02:00"];

/** Sample of what Observe finds: five lines a check fits, in 7 sessions. The rest of the skill only says it. */
export const observed: ObservedUse[] = [
  {
    skillId: "pdes-ux-writing",
    state: "seen",
    sessionsRead: 20,
    listedIn: 14,
    loadedIn: 9,
    judged: 7,
    notJudged: [
      { reason: "skill changed since", sessions: 1 },
      { reason: "loaded after a compaction", sessions: 1 },
    ],
    instructionLines: 37,
    lines: [
      {
        lineId: "l56", n: 56, kind: "Rule", text: 'No button reads "Submit", "OK" or "Click here"', check: "never-written", conditional: false,
        counts: { followed: 6, broken: 1, skipped: 0, "did-not-come-up": 0 },
        sessions: SEVEN.map((date, i) => (i === 2 ? { date, state: "broken" as const, proof: '+ <Button type="submit">Submit</Button>', turn: 14, file: "src/signup/Form.tsx" } : { date, state: "followed" as const })),
      },
      {
        lineId: "o21", n: 21, kind: "Step", text: "Run scripts/lint-copy.mjs before you finish.", check: "step-happened", conditional: false,
        counts: { followed: 5, broken: 0, skipped: 2, "did-not-come-up": 0 },
        sessions: SEVEN.map((date, i) => (i === 2 || i === 4 ? { date, state: "skipped" as const } : { date, state: "followed" as const, proof: "$ node scripts/lint-copy.mjs src/errors", turn: 12 + i * 3 })),
      },
      {
        lineId: "o9", n: 9, kind: "Step", text: "Run scripts/check-length.mjs on every changed file.", check: "step-happened", conditional: false,
        counts: { followed: 7, broken: 0, skipped: 0, "did-not-come-up": 0 },
        sessions: SEVEN.map((date, i) => ({ date, state: "followed" as const, proof: "$ node scripts/check-length.mjs", turn: 9 + i * 2 })),
      },
      {
        lineId: "o17", n: 17, kind: "Rule", text: 'Never use "please" in a button label.', check: "never-written", conditional: false,
        counts: { followed: 7, broken: 0, skipped: 0, "did-not-come-up": 0 },
        sessions: SEVEN.map((date) => ({ date, state: "followed" as const })),
      },
      {
        lineId: "o23", n: 23, kind: "Step", text: "If a string has a placeholder, run scripts/check-vars.mjs.", check: "step-happened", conditional: true,
        counts: { followed: 0, broken: 0, skipped: 0, "did-not-come-up": 7 },
        sessions: SEVEN.map((date) => ({ date, state: "did-not-come-up" as const })),
      },
    ],
    onlySaysIt: [],
    skillSide: [
      { where: "Line 55", kind: "Rule", text: "“Every error must name the next step.” The line says “must”, but no script or tool in the skill checks it." },
      { where: "Whole file", kind: "Size", text: "The skill is about 6,200 tokens. After a session is compacted only the first 5,000 are put back, so its last 6 instruction lines can be lost." },
    ],
  },
];

export const testRuns: TestRunSummary[] = [
  {
    skillId: "pdes-ux-writing",
    benefit: { withSkill: 0.83, noSkill: 0.5 },
    clearUse: { loaded: 6, of: 6 },
    consistency: { agree: 6, of: 6 },
    cleanOutput: { invented: 0 },
    coverage: { checked: 6, of: 11 },
    lastRun: "2026-12-08T09:40:00Z",
    state: "done",
    tasks: [
      { id: "t1", jobId: "fix-error-messages", input: "src/forms/signup.tsx", withSkill: [true, true, true], noSkill: [false, false, true], triggered: { yes: 3, of: 3, nearMissLoaded: 0 }, invented: [] },
      { id: "t2", jobId: "fix-error-messages", input: "src/checkout/payment.tsx", withSkill: [true, true, true], noSkill: [false, true, false], triggered: { yes: 3, of: 3, nearMissLoaded: 0 }, invented: [] },
      { id: "t3", jobId: "better-button-labels", input: "41 button labels in src/", withSkill: [true, true, true], noSkill: [false, false, false], triggered: { yes: 3, of: 3, nearMissLoaded: 1 }, invented: [] },
    ],
  },
  {
    skillId: "ux-copy",
    benefit: { withSkill: 0.4, noSkill: 0.6 },
    clearUse: { loaded: 3, of: 3 },
    consistency: { agree: 3, of: 3 },
    cleanOutput: { invented: 1 },
    coverage: { checked: 5, of: 9 },
    lastRun: "2026-12-08T09:40:00Z",
    state: "done",
    tasks: [
      {
        id: "t4", jobId: "fix-error-messages", input: "src/forms/signup.tsx", withSkill: [false, false, false], noSkill: [true, true, true], triggered: { yes: 3, of: 3, nearMissLoaded: 0 },
        invented: [{ text: "ERR_SAVE_500", why: "No error code with this name exists in the repo or in the input." }],
      },
    ],
  },
  {
    skillId: "shadcn",
    benefit: { withSkill: 0.83, noSkill: 0.33 },
    clearUse: { loaded: 3, of: 3 },
    consistency: { agree: 3, of: 3 },
    cleanOutput: { invented: 0 },
    coverage: { checked: 6, of: 9 },
    lastRun: "2026-12-05T15:12:00Z",
    state: "running",
    progress: "Run 2 of 3 in progress",
    tasks: [
      { id: "t5", jobId: "add-ui-component", input: "Date picker on /checkout", withSkill: [true, true, true], noSkill: [false, false, true], triggered: { yes: 3, of: 3, nearMissLoaded: 0 }, invented: [] },
      { id: "t6", jobId: "add-ui-component", input: "Toast after save", withSkill: [true, true], noSkill: [false, false], triggered: { yes: 2, of: 2, nearMissLoaded: 0 }, invented: [] },
    ],
  },
  {
    skillId: "web-design-guidelines",
    benefit: { withSkill: 0.8, noSkill: 0.6 },
    clearUse: { loaded: 2, of: 3 },
    consistency: { agree: 3, of: 3 },
    cleanOutput: { invented: 0 },
    coverage: { checked: 5, of: 7 },
    lastRun: "2026-12-04T10:30:00Z",
    state: "done",
    tasks: [
      { id: "t7", jobId: "check-colour-contrast", input: "/checkout, /settings, /signup", withSkill: [true, true, true], noSkill: [true, false, true], triggered: { yes: 2, of: 3, nearMissLoaded: 1 }, invented: [] },
    ],
  },
  {
    skillId: "hue",
    benefit: { withSkill: 0, noSkill: 0 },
    clearUse: { loaded: 0, of: 0 },
    consistency: { agree: 0, of: 0 },
    cleanOutput: { invented: 0 },
    coverage: { checked: 0, of: 1 },
    lastRun: null,
    state: "not-run",
    tasks: [],
  },
];

export const impact: Impact = {
  window: "last 30 days",
  rule: "High: 4 or more blocked problems on linked PRs. Medium: 1 to 3. Low: none. Fewer than 5 linked PRs: not enough data.",
  minPrs: 5,
  rows: [
    { skillId: "pdes-ux-writing", grade: "high", prs: 14, blocks: 6, merged: 12, reverted: 1, weekly: [2, 4, 3, 5], sources: { prs: "git log, Skill trailer, 30 days", blocks: "check results on those PRs (run r-101 to r-109)", merged: "12 of 14 PRs", reverted: "1 of 12 merged" } },
    { skillId: "shadcn", grade: "medium", prs: 18, blocks: 3, merged: 16, reverted: 0, weekly: [5, 3, 6, 4], sources: { prs: "git log, Skill trailer, 30 days", blocks: "lint and type check on those PRs", merged: "16 of 18 PRs", reverted: "0 of 16 merged" } },
    { skillId: "web-design-guidelines", grade: "low", prs: 7, blocks: 0, merged: 7, reverted: 0, weekly: [1, 2, 2, 2], sources: { prs: "git log, Skill trailer, 30 days", blocks: "check results on those PRs", merged: "7 of 7 PRs", reverted: "0 of 7 merged" } },
    { skillId: "ux-copy", grade: "not-enough-data", prs: 3, blocks: 0, merged: 2, reverted: 1, weekly: [1, 0, 2, 0], sources: { prs: "git log, Skill trailer, 30 days", blocks: "check results on those PRs", merged: "2 of 3 PRs", reverted: "1 of 2 merged" } },
    { skillId: "hue", grade: "not-enough-data", prs: 1, blocks: 0, merged: 1, reverted: 0, weekly: [0, 0, 0, 1], sources: { prs: "git log, Skill trailer, 30 days", blocks: "no checks fit this skill yet", merged: "1 of 1 PR", reverted: "0 of 1 merged" } },
  ],
};

const L = (id: string, n: number, section: string, kind: Anatomy["lines"][number]["kind"], text: string, heldBy: Anatomy["lines"][number]["heldBy"] = "words", extra: Partial<Anatomy["lines"][number]> = {}) => ({ id, n, section, kind, text, heldBy, ...extra });

export const anatomies: Anatomy[] = [
  {
    skillId: "pdes-ux-writing",
    totalLines: 72,
    instructionLines: 38,
    headline: "38 lines ask Claude to do something. Nothing in the skill makes sure they happen.",
    summary:
      "Rerunix read all 72 lines of SKILL.md and asked two things of each one: what does it tell Claude to do, and what makes it happen? This skill has no scripts and calls no tools. One template shapes the output, but nothing checks that it is filled.",
    ladder: { script: 0, tool: 0, template: 1, words: 37 },
    parts: [
      { part: "When to use", lines: 3, tells: "Load me for \"fix my error messages\" or \"copy deck for this flow\". Not for marketing pages or long help articles.", heldBy: "Words only" },
      { part: "Inputs", lines: 5, tells: "The flow, voice rules and glossary, real error causes, limits and who approves. Without them, mark the deck as a first draft.", heldBy: "Words only" },
      { part: "Steps", lines: 7, tells: "Ask up to three questions, build the deck, then buttons, errors, empty states, the glossary check and the longest-version pass.", heldBy: "Words only" },
      { part: "Rules", lines: 12, tells: "\"A button names its action, never 'Submit' or 'OK'.\" \"No error blames the user.\" \"I will say so instead of polishing it.\"", heldBy: "Words only" },
      { part: "Output", lines: 1, tells: "The copy deck template: Strings, Errors, Glossary check, Over the limit, Decision.", heldBy: "Template" },
      { part: "Promises", lines: 10, tells: "4 Done When lines and 6 Quality Bar lines: what finished looks like.", heldBy: "Words only" },
    ],
    notInstructions: "Not read as instructions: the Approach cites NN/g (2023) and GOV.UK, Next points to pdes-ui-states-and-edge-cases, and About the makers is a sales note.",
    comparison: "For comparison: a skill that runs scripts/lint_strings.py and fails on any hard-coded string sits on Script for that line.",
    focusLine: "l56",
    lines: [
      L("l3", 3, "Front matter", "when", 'Use for "fix my error messages", "copy deck for this flow", "better button labels"…'),
      L("l9", 9, "When To Use", "when", "This skill answers one question: what does every string in this flow say, and who still has to approve it?"),
      L("l12", 12, "When Not To Use", "when", "Not for marketing pages or long help articles."),
      L("l15", 15, "Inputs", "input", "The flow, as screens, a frame list or a user flow table"),
      L("l16", 16, "Inputs", "input", "Voice rules and the product glossary"),
      L("l17", 17, "Inputs", "input", "The errors that can happen, with their real causes from engineering"),
      L("l18", 18, "Inputs", "input", "Character limits per element, the languages you ship in, and who approves copy"),
      L("l19", 19, "Inputs", "input", "If you have none of this, mark the output as a first draft"),
      L("l25", 25, "Workflow", "step", "1. I ask up to three questions: which flow, the limits and languages, and who approves copy."),
      L("l26", 26, "Workflow", "step", "2. I build the deck with one row per string."),
      L("l27a", 27, "Workflow", "step", "3. Buttons and labels."),
      L("l27b", 27, "Workflow", "rule", "A button names its action (\"Send invite\"), never \"Submit\" or \"OK\".", "words", { asks: "A rule for every button label. Line 56 promises the same thing.", holdsToday: "Words only. Claude may follow it or skip it.", canCheck: "Banned words: one test covers lines 27 and 56." }),
      L("l27c", 27, "Workflow", "rule", "Labels match the glossary word for word.", "words", { asks: "Every label uses the glossary's word.", holdsToday: "Words only.", canCheck: "Fixed value: reads the glossary and every label." }),
      L("l28a", 28, "Workflow", "step", "4. Errors, by the two sources."),
      L("l28b", 28, "Workflow", "rule", "Each one says what happened and how to fix it.", "words", { asks: "Every error has a cause and a next step.", holdsToday: "Words only.", canCheck: "Columns filled: What happened and Next step are not empty." }),
      L("l28c", 28, "Workflow", "rule", "An empty field gets an instruction; a wrong entry gets a description."),
      L("l28d", 28, "Workflow", "rule", "The same message appears beside the field and in any summary."),
      L("l28e", 28, "Workflow", "rule", "No error blames the user.", "words", { asks: "A tone rule for errors.", holdsToday: "Words only.", canCheck: "No script can tell. It goes to your rating list." }),
      L("l29", 29, "Workflow", "step", "5. Empty states say what goes here and how to start."),
      L("l29b", 29, "Workflow", "rule", "Confirmations say what just happened, in the past tense."),
      L("l30", 30, "Workflow", "step", "6. Glossary check: each product term used one way."),
      L("l31", 31, "Workflow", "step", "7. Longest-version pass and approvals."),
      L("l22a", 22, "Approach", "rule", "A message shown near its cause, in plain words."),
      L("l22b", 22, "Approach", "rule", "Specific about what went wrong, with a constructive next step."),
      L("l22c", 22, "Approach", "rule", "The user's input is kept."),
      L("l22d", 22, "Approach", "rule", "If a flow causes the same error for most people, I will say so instead of polishing it."),
      L("l34", 34, "Output Format", "output", "# UX Writing Copy Deck · Strings · Errors · Glossary check · Over the limit · Decision", "template", { asks: "The shape of the output.", holdsToday: "Template: a fixed shape. Nothing checks it is filled.", canCheck: "Columns filled: every table has its columns." }),
      L("l54", 54, "Done When", "promise", "Every string in the flow has a row, including helper text and confirmations", "words", { asks: "Coverage of the flow.", holdsToday: "Words only.", canCheck: "String coverage: reads the changed code and the table." }),
      L("l55", 55, "Done When", "promise", "Every error names what happened and offers a next step"),
      L("l56", 56, "Done When", "promise", 'No button reads "Submit", "OK" or "Click here"', "words", {
        asks: "A promise about the finished copy deck. Line 27 asks for the same thing as a rule.",
        holdsToday: "Words only. Nothing in the skill checks it. Claude reads it as a goal and may skip it.",
        canCheck: "Banned words. Reads every button row in the deck's Strings table and fails on \"Submit\", \"OK\" or \"Click here\". One test covers lines 27 and 56.",
      }),
      L("l57", 57, "Done When", "promise", "Every row has a limit, a longest realistic version and an approval mark, or a placeholder for each"),
      L("l60a", 60, "Quality Bar", "promise", "Plain words a user would say."),
      L("l60b", 60, "Quality Bar", "promise", "Internal names, error codes and system terms stay out of the message."),
      L("l61", 61, "Quality Bar", "promise", 'An error whose real cause is unknown reads "cause not confirmed".'),
      L("l62", 62, "Quality Bar", "promise", "The longest-version column is a prompt to check with a translator."),
      L("l63", 63, "Quality Bar", "promise", "Voice rules bend for errors and for money, data or deletion: clarity first."),
      L("l64", 64, "Quality Bar", "promise", "The words that carry the task belong in your next round of testing."),
      L("l65", 65, "Quality Bar", "promise", "Copy is a draft until the content owner approves it."),
    ],
    runs: {
      job: "Fix error messages",
      withSkill: [
        { run: 1, kept: true, note: "12 button rows, none banned" },
        { run: 2, kept: true, note: "12 button rows, none banned" },
        { run: 3, kept: true, note: "11 button rows, none banned" },
      ],
      noSkill: [
        { run: 1, kept: true, note: "9 button labels, none banned" },
        { run: 2, kept: false, note: "\"Submit\" on Sign up, \"OK\" on Settings" },
        { run: 3, kept: false, note: "\"Submit\" on Sign up" },
      ],
      sampleWith: [["S04", "Sign up", "button", "Create account"], ["S09", "Payment", "button", "Pay $24"], ["S12", "Settings", "button", "Save changes"]],
      sampleWithout: [["S04", "Sign up", "button", "Submit"], ["S09", "Payment", "button", "Pay now"], ["S12", "Settings", "button", "OK"]],
    },
    lineChecks: [
      { lineId: "l56", n: 56, text: 'No button reads "Submit", "OK" or "Click here"', withSkill: "3 of 3", noSkill: "1 of 3", meaning: "makes-difference" },
      { lineId: "l55", n: 55, text: "Every error names what happened and offers a next step", withSkill: "2 of 3", noSkill: "0 of 3", meaning: "makes-difference" },
      { lineId: "l27c", n: 27, text: "Labels match the glossary word for word", withSkill: "3 of 3", noSkill: "3 of 3", meaning: "kept-anyway" },
      { lineId: "l61", n: 61, text: 'An unknown cause reads "cause not confirmed"', withSkill: "–", noSkill: "–", meaning: "does-not-apply" },
      { lineId: "l28e", n: 28, text: "No error blames the user", withSkill: "–", noSkill: "–", meaning: "no-script" },
    ],
    heldByScript: {
      file: ".claude/skills/pdes-ux-writing/scripts/check_buttons.mjs",
      before: '- No button reads "Submit", "OK" or "Click here"',
      after: '- No button reads "Submit", "OK" or "Click here". Run scripts/check_buttons.mjs on the deck and fix every row it lists before you finish.',
      versionFrom: "e81b…",
      versionTo: "4c07…",
    },
  },
];

export const drafts: Draft[] = [
  {
    id: "start-from-open-ds",
    name: "start-from-open-ds",
    scheme: "Gate",
    questions: [
      { id: "reasons.q1", group: "reasons", text: "What job does this skill do?", options: [{ id: "gate", label: "Stops work that breaks a rule", creates: "a gate test" }, { id: "build", label: "Builds something new", creates: "an output schema" }, { id: "write", label: "Writes words", creates: "a voice check" }], answer: "gate", why: "Every mock must start from the Open DS scheme, so the skill stops a mock that starts anywhere else.", preloaded: false, check: { ok: true, says: "Picks the Gate scheme by rule: the job stops work." } },
      { id: "reasons.q2", group: "reasons", text: "Who reads what it makes?", options: [{ id: "claude", label: "Claude, before it builds", creates: "a trigger list" }, { id: "person", label: "A person reviewing", creates: "a review step" }], answer: "claude", why: "Claude reads it before drawing a mock.", preloaded: true, check: { ok: true, says: "Preloaded by Gate." } },
      { id: "scopes.q1", group: "scopes", text: "What must be true before it says done?", options: [{ id: "tool", label: "A named tool answered", creates: "a tool test" }, { id: "file", label: "A file exists", creates: "a file test" }], answer: "tool", why: "open-ds check_ui must run on the mock's code and pass.", preloaded: false, check: { ok: true, says: "check_ui is a strong oracle: it reads code and exits 1 on a finding." } },
      { id: "scopes.q2", group: "scopes", text: "Which tools may it call?", options: [{ id: "ods", label: "Open DS only", creates: "a tools allowlist" }, { id: "any", label: "Any tool", creates: "no allowlist" }], answer: null, why: "", preloaded: false, check: null },
    ],
    trace: [
      { field: "name", value: "start-from-open-ds", from: ["reasons.q1"] },
      { field: "tests.gate", value: "mock starts from a scheme answer", from: ["reasons.q1", "scopes.q1"] },
      { field: "tools", value: "open-ds check_ui", from: ["scopes.q1"] },
      { field: "triggers", value: "\"mock a screen\", \"draw the page\"", from: ["reasons.q2"] },
    ],
    duplicates: [
      { skill: "open-ds-build", maker: "Open DS", overlap: "3 of 5 promises", shared: ["runs check_ui before done", "uses the scheme's components only", "no raw colours"] },
    ],
    board: [
      { row: "Shape gate", kind: "gate", strength: "n/a", state: "green", note: "Front matter, Use when, sections present" },
      { row: "Tests frozen before the body", kind: "script", strength: "n/a", state: "green", note: "Hash 51c2… written before SKILL.md" },
      { row: "open-ds check_ui", kind: "oracle", strength: "strong", state: "red", note: "2 raw colours in the sample mock" },
      { row: "open-ds find_token", kind: "oracle", strength: "advisory", state: "green", note: "Advisory: keyword rank only" },
      { row: "You review the first mock", kind: "human", strength: "n/a", state: "waiting", note: "Waits for the first draft" },
    ],
  },
];

// The sample skill's other instruction lines: no check fits them, so they only say it.
{
  const o = observed[0];
  const checked = new Set(o.lines.map((l) => l.lineId));
  o.onlySaysIt = anatomies[0].lines.filter((l) => l.kind !== "when" && l.kind !== "input" && !checked.has(l.id)).map((l) => ({ lineId: l.id, n: l.n, text: l.text }));
  o.instructionLines = o.lines.length + o.onlySaysIt.length;
}
