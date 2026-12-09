---
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 6
title: "For agents"
description: "How an AI agent builds with this design system."
---

# For agents

This design system ships an agent layer, so an AI builds the way the system would and can say why.

- **AGENTS.md** in the project root: the rules that always apply. In a design system project it is short, and `context/` holds one booklet per component, color and task, with a router (`context/index.json`) that says what to load for a file.
- **The agent skill** in `.claude/skills/open-ds/SKILL.md`: how to pick, read and follow the scheme.
- **The full scheme** in `build/scheme.json`: every answer with its reason.
- **llms.txt** next to these docs: an index of these pages for agents.

Ask the open-ds CLI or MCP server:

```bash
open-ds why . typography.definition
open-ds when . "a number in a table"
```
