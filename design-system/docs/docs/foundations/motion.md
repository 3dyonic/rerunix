---
composite_data: "./motion.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 6
title: "Motion"
description: "Rerunix: What moves, why and how fast."
---

# Motion

What moves, why and how fast.

::token-groups{id="motion"}

## The five answers

| Question | Answer | Why |
| --- | --- | --- |
| What is motion for? | Feedback and guidance | Motion confirms actions and guides between pages. |
| How many speeds exist? | Two | One speed for feedback, one for panels. |
| How is easing defined? | Standard ease-out | A standard ease-out is calm. |
| How fast does feedback feel? | Fast | Visits are short and actions rare: feedback lands in 120ms. |
| Where does motion show? | State changes and panels | State changes and opening panels move. |

## Tokens

Each token points to another token. Values live only on primitives, below.

| Token | Points to |
| --- | --- |
| `motion.duration.feedback` | `duration.fast` |
| `motion.duration.panels` | `duration.moderate` |
| `motion.duration.exit` | `motion.duration.feedback` → `duration.fast` |
| `motion.easing.standard` | `easing.standard` |
| `motion.easing.enter` | `motion.easing.standard` → `easing.standard` |
| `motion.easing.exit` | `easing.strong-out` |
| `motion.easing.exit-offscreen` | `motion.easing.exit` → `easing.strong-out` |
| `motion.easing.emphasize` | `motion.easing.standard` → `easing.standard` |

The raw values these tokens end at are on [Primitives › Motion](../primitives/motion).

## When to use what

| Situation | Use | Not | Why |
| --- | --- | --- | --- |
| Hover and press feedback | motion.duration.feedback (moderate) | A fast flash | Moderate speed feels calm in a slow reading flow. A fast flash feels jumpy. |
| Someone asked for less motion | Fades only; nothing moves | Reduced motion | Nothing slides or zooms for people who asked for less motion. A short fade keeps the change visible to the reader. |
| A panel opens | motion.duration.panels | An instant pop | Visits are short: a panel opens at the moderate step, not the relaxed one. |
| The curve of any move | motion.easing.standard | A bounce | An ease-out settles quickly and never pulls the eye from the evidence. |
| A hero or launch moment | No hero motion: the landing stays still | An animated headline | Attention belongs to the text. A moving headline pulls the eye away from it. |
