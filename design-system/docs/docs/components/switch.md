---
composite_data: "./switch.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 34
title: "Switch"
description: "Switch in Rerunix."
---

# Switch

An on or off setting that applies at once, with no submit.

:label[In Rerunix]{tone="info"}

## See it live

::preview{id="switch/live"}

## When to use it

**In Rerunix:** A setting that applies at once, such as emailing the weekly letter. Not for a choice that waits for a form.

- **Use it when:** A setting that should take effect as soon as it is flipped.
- **Not when:** A choice that waits for a form (checkbox).

Instead:

- [Checkbox](./checkbox.md): Waits for the form.
- Toggle: A pressed button in a toolbar.

::card-grid{id="anatomy-link/switch"}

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
| undefined | Space flips it. | undefined |

Test before you ship:

- [ ] It is a switch with a visible label; on and off are announced. undefined

## Use it in code

```bash
npx open-ds add switch
```

The component reads only component keys and semantic tokens, so it follows the brand and mode on `<html>`.

## Tokens it reads

Switch reads 15 tokens of its own, each an alias of a semantic token. Each row is one part: its own token, the semantic it aliases, and the value it ends at. Change a semantic and every component that reads it follows; override one of Switch's tokens to change Switch alone.

::token-table{component="switch"}
