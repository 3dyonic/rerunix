/**
 * A made-up session log with a person's words planted in every place Claude Code's logs can hold them.
 * The places were listed from the shape of real logs (record types and field names only, never their text).
 * Each place gets its own marker, so a leak names the place it came from.
 * Claude also loads a skill in this session, so every reader really reads it.
 */

/** Where a person's own words can sit in a session log, and the marker planted there. */
export const TYPED_PLACES = {
  "user message, plain text": "typed-mark-user-string",
  "user message, text block": "typed-mark-user-block",
  "typed command arguments": "typed-mark-command-args",
  "message typed while Claude worked (queued)": "typed-mark-queued-prompt",
  "queued message, text block": "typed-mark-queued-block",
  "queue operation": "typed-mark-queue-operation",
  "last prompt": "typed-mark-last-prompt",
  "title the person gave the session": "typed-mark-custom-title",
  "copy of the request sent to the model": "typed-mark-request-copy",
  "command run from the prompt": "typed-mark-command-run",
  "message relayed from a person": "typed-mark-relayed",
  "pasted image": "dHlwZWQtbWFyay1wYXN0ZWQtaW1hZ2U",
};

export const TYPED_MARKERS = Object.values(TYPED_PLACES);

/** What a leak would look like in any output: a marker's common start, or the pasted image's data. */
export const LEAK_SIGNS = ["typed-mark", "dHlwZWQtbWFyay"];

/** The planted session as JSONL text. cwd: the repo the session ran in. skill: a skill of that repo Claude loads. */
export function typedSession(cwd, skill, id = "s-typed-everywhere") {
  const m = TYPED_PLACES;
  let n = 0;
  let last = null;
  const at = () => `2026-12-02T09:00:${String(n).padStart(2, "0")}.000Z`;
  const row = (type, extra) => {
    n += 1;
    const uuid = `${id}-u${n}`;
    const r = { type, uuid, parentUuid: last, sessionId: id, timestamp: at(), cwd, gitBranch: "main", isSidechain: false, version: "2.1.330", entrypoint: "claude-desktop", userType: "external", ...extra };
    last = uuid;
    return r;
  };
  const tool = (name, input, k) => [
    row("assistant", { requestId: `req-${k}`, message: { role: "assistant", model: "claude-sonnet-5-5", stop_reason: "tool_use", content: [{ type: "tool_use", id: `toolu_${id}_${k}`, name, input }] } }),
    row("user", { toolUseResult: { stdout: "ok", stderr: "", interrupted: false, isImage: false }, message: { role: "user", content: [{ type: "tool_result", tool_use_id: `toolu_${id}_${k}`, content: name === "Skill" ? `Launching skill: ${input.skill}` : "ok" }] } }),
  ];
  const rows = [
    { type: "custom-title", sessionId: id, customTitle: `Session about ${m["title the person gave the session"]}` },
    row("user", { promptId: `${id}-p1`, message: { role: "user", content: `Please help with this. ${m["user message, plain text"]}` } }),
    row("user", { promptId: `${id}-p2`, message: { role: "user", content: [{ type: "text", text: `And this. ${m["user message, text block"]}` }, { type: "image", source: { type: "base64", media_type: "image/png", data: m["pasted image"] } }] } }),
    row("user", { promptId: `${id}-p3`, message: { role: "user", content: `<command-message>${skill}</command-message>\n<command-name>/${skill}</command-name>\n<command-args>${m["typed command arguments"]}</command-args>` } }),
    ...tool("Skill", { skill }, 1),
    { type: "queue-operation", operation: "enqueue", sessionId: id, timestamp: at(), content: `Also this. ${m["queue operation"]}` },
    row("attachment", { attachment: { type: "queued_command", commandMode: "prompt", prompt: `Then this. ${m["message typed while Claude worked (queued)"]}` } }),
    row("attachment", { attachment: { type: "queued_command", commandMode: "prompt", prompt: [{ type: "text", text: `And then. ${m["queued message, text block"]}` }] } }),
    row("user", { hearthRelayRows: [{ author_kind: "person", author_role: "member", text: `From a teammate. ${m["message relayed from a person"]}`, where: "thread" }], message: { role: "user", content: "Relayed." } }),
    row("system", { subtype: "local_command", level: "info", commandRun: { command: "/compact", args: m["command run from the prompt"] }, content: "" }),
    { type: "api-request-blob", sessionId: id, hash: "blob-1", message: { role: "user", content: [{ type: "text", text: `Copy of the request. ${m["copy of the request sent to the model"]}` }] } },
    ...tool("Bash", { command: "ls" }, 2),
    row("assistant", { requestId: "req-3", message: { role: "assistant", model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "Done." }] } }),
    { type: "last-prompt", sessionId: id, leafUuid: last, lastPrompt: `Last thing. ${m["last prompt"]}` },
  ];
  return rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
}
