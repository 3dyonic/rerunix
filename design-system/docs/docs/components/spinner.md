---
composite_data: "./spinner.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 33
title: "Spinner"
description: "Spinner in Rerunix."
---

# Spinner

A small indicator that work is in progress when the time is unknown.

:label[In Rerunix]{tone="info"}

## See it live

::preview{id="spinner/live"}

## When to use it

**In Rerunix:** A short wait that is not article text or the button itself. Not while article text loads; skeleton keeps that layout.

- **Use it when:** Fetching a panel or syncing, a wait that is not the button itself.
- **Not when:** A layout placeholder (skeleton), or known progress (progress).

Instead:

- [Skeleton](./skeleton.md): Keeps the final layout.
- Progress: A known amount of work.

::card-grid{id="anatomy-link/spinner"}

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

Test before you ship:

- [ ] It has a name such as Loading and is announced politely. undefined

## Use it in code

```bash
npx open-ds add spinner
```

The component reads only component keys and semantic tokens, so it follows the brand and mode on `<html>`.

## Tokens it reads

Spinner reads 1 tokens of its own, each an alias of a semantic token. Each row is one part: its own token, the semantic it aliases, and the value it ends at. Change a semantic and every component that reads it follows; override one of Spinner's tokens to change Spinner alone.

::token-table{component="spinner"}

Its icons (`Loader2`) also read `icon.stroke-width`, 1.5px in Rerunix: one rule gives every Lucide icon the scheme's stroke. See [Icon](./icon.md).
