import type { Snapshot } from "../../src/core/data";

/** The "More" links. Impact shows only when it has data: on a real repo it has none yet, and an empty screen is no help. */
export function moreLinks(snap: Pick<Snapshot, "impact">): { href: string; label: string }[] {
  return [
    { href: "/tests", label: "Test runs" },
    ...(snap.impact ? [{ href: "/impact", label: "Impact" }] : []),
    { href: "/sources", label: "Sources" },
    { href: "/mcp", label: "Local MCP" },
  ];
}
