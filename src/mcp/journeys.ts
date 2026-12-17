/**
 * The first answer: what Rerunix is, what it never does, and the journeys a person can start, each with the tools
 * Claude calls in order and the step only the person takes. get_started answers with it and its card shows it.
 * The engine is not touched: this only names its tools.
 */
import type { AgentStatus } from "../core/agent-status";

/** Where Rerunix can see what Claude really did. Said the same on the card, to Claude, and in the skill. */
export const REAL_USE_WHERE =
  "Rerunix sees what Claude really did only where Claude keeps a record of its work: Claude Code and Cowork. A plain chat keeps none, so work done in chat is not shown. Ask in Claude Code, in a project, to see it.";

export const WHAT = "Your skills say what they do. Rerunix shows whether Claude does it.";

export const NEVER = ["It sends nothing off this machine.", "It never reads what you type.", "It never spends tokens on its own."];

export interface Journey {
  id: string;
  title: string;
  /** What the card's button sends to the chat, as the person's own message. */
  ask: string;
  /** The tools Claude calls, in order. */
  tools: string[];
  /** The step only the person takes, if any. Claude never takes it for them. */
  person?: string;
  /** Where the journey finishes. */
  finishes: string;
}

export const JOURNEYS: Journey[] = [
  {
    id: "pick",
    title: "Pick a skill for a job",
    ask: "Which of my skills should I use for a job? Show me the jobs my skills say they do.",
    tools: ["list_jobs", "get_job", "check_draft"],
    finishes: "In Claude, on the job card. Where there is not enough proof, the next journey is Prove a job.",
  },
  {
    id: "check",
    title: "Check a skill before you rely on it",
    ask: "I want to check one of my skills before I rely on it. Which skills do I have?",
    tools: ["list_skills", "get_check", "get_anatomy"],
    finishes: "In Claude. Every line in full is on the skill's Anatomy page in the app.",
  },
  {
    id: "real-use",
    title: "See what Claude really did with a skill",
    ask: "Does Claude follow my skills? Show me which lines it skipped.",
    tools: ["list_skills", "get_real_use"],
    person: "Allow reading past sessions, with the Allow button on the Rerunix card.",
    finishes: "Only in Claude Code and Cowork, which keep a record of what Claude did. One line at a time on the card, with Flag this line.",
  },
  {
    id: "prove",
    title: "Prove which skill does a job better",
    ask: "Which of my skills does a job better? Show me what proving it would cost first.",
    tools: ["list_jobs", "estimate_job", "record_pair", "get_results"],
    person: "Say yes to the estimate before anything runs, then rate each pair on the card.",
    finishes: "In chat, Claude does the job with and without each skill and you rate each pair on the card. In Claude Code, it runs the eval commands, which judge the runs too.",
  },
  {
    id: "watch",
    title: "Keep watch after every session",
    ask: "Can Rerunix check my skills after every session? Are its hooks on here?",
    tools: ["get_hooks"],
    person: "Say yes when Claude asks to install the hooks. They change Claude Code's settings, so Claude asks first.",
    finishes: "In Claude Code only. Chat has no hooks.",
  },
];

export const GUIDE =
  "Show the person this card first. When they pick a journey, call its tools in the order given. Run every step yourself; never send the person to a terminal. A step under person is theirs: point them to the button on the card, or ask them and wait for a yes. Never allow reading past sessions for them.";

/** What get_started answers. */
export function startAnswer(status: AgentStatus) {
  return {
    what: WHAT,
    never: NEVER,
    ready: status.scanned && !status.sample,
    status,
    journeys: JOURNEYS,
    guide: GUIDE,
  };
}
