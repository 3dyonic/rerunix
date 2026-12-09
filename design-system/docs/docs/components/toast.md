---
composite_data: "./toast.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 37
title: "Toast"
description: "Toast in Rerunix."
---

# Toast

A short message that confirms an action and goes away.

:label[In Rerunix]{tone="info"}

## See it live

::preview{id="toast/live"}

## When to use it

**In Rerunix:** Confirms a saved article.

- **Use it when:** Saved, sent, exported: something people should notice without stopping.
- **Not when:** A failure people must understand (alert or dialog), or a notice that stays (alert).

Instead:

- [Alert](./alert.md): Stays on the page.
- [Dialog](./dialog.md): Needs an answer.

## Variants

What each variant is for in any design system, then what Rerunix decided and why. Each sample is the live story with that variant set.

:::panel{title="neutral" note="tone" label="Used in Rerunix" tone="success"}
::preview{id="toast/tone/neutral"}

**What it is for**

A plain confirmation.

- ✓ Something changed: cleared, copied, moved.
- ✕ Something failed.

**In Rerunix**

A calm note: You're all caught up.

**Because**

- [How does it sound? **Plain and direct**](#why-voice-values) · `voice.values`
:::

:::panel{title="success" note="tone" label="Used in Rerunix" tone="success"}
::preview{id="toast/tone/success"}

**What it is for**

Confirms that something people care about worked.

- ✓ Exported, paid, joined.
- ✕ A routine change that needs no celebration.

**In Rerunix**

Warm and brief, with what happens next.

**Because**

- [How does it sound? **Plain and direct**](#why-voice-values) · `voice.values`
:::

:::panel{title="danger" note="tone" label="Used in Rerunix" tone="success"}
::preview{id="toast/tone/danger"}

**What it is for**

Something failed in the background.

- ✓ What failed and how to fix it, when it can wait for people's attention.
- ✕ A failure that blocks the task: use an alert or a dialog.

**In Rerunix**

Calm and helpful: take the blame, offer the way forward.

**Because**

- [How many tones does it use? **One**](#why-voice-count) · `voice.count`
- [How does it sound? **Plain and direct**](#why-voice-values) · `voice.values`
:::

::card-grid{id="anatomy-link/toast"}

## How Rerunix uses it

::::grid{columns="2"}
:::panel{title="The words of an error"}
**Use** Say what failed, in which run, and the next step

**Not** An apology with no detail

People need the failing run to decide; the detail is the help. Example: “Run 42 failed the lock check on task 2. Re-run task 2.”
:::
:::panel{title="A success message"}
**Use** Name what passed and the check that passed it

**Not** Praise

A pass is only worth what checked it. Example: “Pass: 9 of 9 checks, by the lock and data-loss checks.”
:::
::::

## Why it works this way

Toast looks the way it does because of 2 answers about this product. Each card is one answer, in three steps: the answer, what it decided for Toast, and what would move if it changed.

::reason-chain{id="toast/voice.values"}

::reason-chain{id="toast/voice.count"}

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

- [ ] It is announced politely without taking focus, and stays long enough to read. undefined
- [ ] Nothing people must act on lives only in a toast. undefined

## Use it in code

```bash
npx open-ds add toast
```

The component reads only component keys and semantic tokens, so it follows the brand and mode on `<html>`.

## Tokens it reads

Toast reads 18 tokens of its own, each an alias of a semantic token. Each row is one part: its own token, the semantic it aliases, and the value it ends at. Change a semantic and every component that reads it follows; override one of Toast's tokens to change Toast alone.

::token-table{component="toast"}
