---
composite_data: "./aspect-ratio.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 4
title: "Aspect ratio"
description: "Aspect ratio in Rerunix."
---

# Aspect ratio

Keeps an image or video at a fixed shape while the layout resizes.

:label[In Rerunix]{tone="info"}

## See it live

::preview{id="aspect-ratio/live"}

## When to use it

**In Rerunix:** Keeps images in shape.

- **Use it when:** Media in cards, galleries and heroes that must not stretch or jump while it loads.
- **Not when:** Text content, or media that should keep its own natural shape.

Instead:

- [Skeleton](./skeleton.md): The placeholder shown while the media loads.

::card-grid{id="anatomy-link/aspect-ratio"}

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

## Use it in code

```bash
npx open-ds add aspect-ratio
```

The component reads only component keys and semantic tokens, so it follows the brand and mode on `<html>`.

## Tokens it reads

Aspect ratio sets no colors, corners or shadows of its own; it takes them from the components inside it.
