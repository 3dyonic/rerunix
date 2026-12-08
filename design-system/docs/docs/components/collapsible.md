---
composite_data: "./collapsible.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 13
title: "Collapsible"
description: "Collapsible in Rerunix."
---

# Collapsible

One section that opens and closes.

:label[In Rerunix]{tone="info"}

## See it live

::preview{id="collapsible/live"}

## When to use it

**In Rerunix:** A long aside the reader can open.

- **Use it when:** A single block of extra detail people may want: more filters, advanced options.
- **Not when:** Several stacked sections (accordion), or content everyone needs.

Instead:

- [Accordion](./accordion.md): A stack of sections.

::card-grid{id="anatomy-link/collapsible"}

## Words

- Write to one person: "you", not "users".
- Short sentences with room to breathe.
- Explain why before asking for anything.
- A button label stays on one line: it never breaks onto two.
- Use: Read, Save for later, You, Next issue. Avoid: Click here, Submit, Users, Content.

The labels components use, from the voice tokens:

- `content.action.commit`: Save
- `content.action.cancel`: Not now
- `content.action.destroy`: Remove
- `content.action.retry`: Try again
- `content.action.empty-action`: Browse guides

See [Voice and tone](../voice.md) for the whole voice.

## Accessibility and keyboard

| Keyboard | What happens | Not |
| --- | --- | --- |
| undefined | Enter or Space opens and closes. | undefined |

Test before you ship:

- [ ] The trigger is a button that says whether it is open. undefined

## Use it in code

```bash
npx open-ds add collapsible
```

The component reads only component keys and semantic tokens, so it follows the brand and mode on `<html>`.

## Tokens it reads

Collapsible sets no colors, corners or shadows of its own; it takes them from the components inside it.
