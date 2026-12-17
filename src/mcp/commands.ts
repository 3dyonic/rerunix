/**
 * The engine's next steps, said again for the agent: Claude takes every step itself, and the person is never sent to a
 * terminal. The one step that stays the person's is their yes to reading past sessions, on the card's Allow button.
 * The engine's own words stay as they are; this layer only replaces them in what the agent reads.
 */
import { NOT_SCANNED, SESSIONS_NOT_ASKED, type AgentStatus } from "../core/agent-status";

export const SCAN_STEP = "The person's skills are not read yet. Call read_skills: it reads them and changes nothing.";
export const SESSIONS_STEP =
  "Reading past sessions is not allowed yet. Only the person can allow it: point them to the Allow button on the Rerunix card. Do not run a command for it or allow it another way.";

const FOR_STEP: Record<string, string> = { [NOT_SCANNED]: SCAN_STEP, [SESSIONS_NOT_ASKED]: SESSIONS_STEP };

/** The status with each next step in words for the agent. */
export function withSteps(st: AgentStatus): AgentStatus {
  return { ...st, next: st.next.map((n) => FOR_STEP[n] ?? n) };
}
