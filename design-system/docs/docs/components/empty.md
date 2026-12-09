---
composite_data: "./empty.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 16
title: "Empty"
description: "Empty in Rerunix."
---

# Empty

What a region shows when it loaded and has nothing: why, and what to do next.

:label[In Rerunix]{tone="info"}

## See it live

::preview{id="empty/live"}

## When to use it

**In Rerunix:** An empty reading list, as an invitation to save an article. Not while article text is loading.

- **Use it when:** An empty list, a search with no results, or a first visit with no items yet.
- **Not when:** Still loading (skeleton or spinner), or a load that failed (alert).

Instead:

- [Skeleton](./skeleton.md): Still loading.
- [Alert](./alert.md): Something went wrong.

## Variants

What each variant is for in any design system, then what Rerunix decided and why. Each sample is the live story with that variant set.

:::panel{title="default" note="variant" label="Not used in Rerunix" tone="neutral"}
::preview{id="empty/variant/default"}

**What it is for**

The picture shown as it is: an image or illustration.

- ✓ A larger empty area where a picture helps.
- ✕ A small region where the picture would push the words away.

**In Rerunix**

Attention belongs to the text: the invitation is in words, not a picture.

**Because**

- [What must the interface protect? **Low effort to understand**](#why-human-q1) · `human.q1`
- [How visible is the brand in the interface? **Quiet**](#why-brand-q2) · `brand.q2`
:::

:::panel{title="icon" note="variant" label="Used in Rerunix" tone="success"}
::preview{id="empty/variant/icon"}

**What it is for**

The picture as an icon in a small tile.

- ✓ A compact empty state next to data.
- ✕ A first visit that needs more warmth than an icon.

**In Rerunix**

A quiet outline icon in a small tile, above a warm invitation to save an article.

**Because**

- [What icon style and stroke? **Outline**](#why-iconography-definition) · `iconography.definition`
- [How does it sound? **Plain and direct**](#why-voice-values) · `voice.values`
:::

::card-grid{id="anatomy-link/empty"}

## How Rerunix uses it

::::grid{columns="2"}
:::panel{title="An empty state"}
**Use** Say what is missing and the one step that fills it

**Not** An invitation with no next step

Plain and useful: a gap in evidence is a fact, not a mood. Example: “No runs yet. Run the four checks.”
:::
::::

## Why it works this way

Empty looks the way it does because of 4 answers about this product. Each card is one answer, in three steps: the answer, what it decided for Empty, and what would move if it changed.

::reason-chain{id="empty/human.q1"}

::reason-chain{id="empty/brand.q2"}

::reason-chain{id="empty/iconography.definition"}

::reason-chain{id="empty/voice.values"}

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
npx open-ds add empty
```

The component reads only component keys and semantic tokens, so it follows the brand and mode on `<html>`.

## Tokens it reads

Empty reads 16 tokens of its own, each an alias of a semantic token. Each row is one part: its own token, the semantic it aliases, and the value it ends at. Change a semantic and every component that reads it follows; override one of Empty's tokens to change Empty alone.

::token-table{component="empty"}
