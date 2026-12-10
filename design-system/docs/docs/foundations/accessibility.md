---
composite_data: "./accessibility.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 9
title: "Accessibility"
description: "Rerunix: Floors the system must hold."
---

# Accessibility

Floors the system must hold.

::token-groups{id="accessibility"}

## The five answers

| Question | Answer | Why |
| --- | --- | --- |
| Which states get their own visible value? | Those and pressed | A press on Re-run or Copy must show it landed; pressed keeps its own value. |
| How many signals carry each meaning? | Three: color, icon and word | A verdict decides trust. Pass, Fail and Flaky each show a color, an icon and a word, so no one reads a verdict from color alone. |
| What contrast floor do we hold? | AAA for text | Evidence is read closely and once: text holds 7:1, which this palette already reaches at little cost (people.q2 aa-plus). |
| What is the smallest target? | Compact, for a pointer | At a desk with a mouse or trackpad: 40px controls, with a 44px hit area kept for small ones. |
| Where are the floors hardest to hold? | Long text | Long text needs steady contrast and line length. |

## Tokens

Each token points to another token. Values live only on primitives, below.

| Token | Mode | Points to |
| --- | --- | --- |
| `size.control.default` | light | `size.44` |
| | dark | `size.44` |
| `size.control.compact` | light | `size.40` |
| | dark | `size.40` |
| `size.control.large` | light | `size.52` |
| | dark | `size.52` |
| `color.border.focus` | light | `rerunix.theme.light.color.border.focus` → `color.navy.light.600` |
| | dark | `rerunix.theme.dark.color.border.focus` → `color.navy.dark.600` |
| `focus.ring.width` | light | `border-width.2` |
| | dark | `border-width.2` |
| `focus.ring.offset` | light | `border-width.2` |
| | dark | `border-width.2` |
| `size.hit-area` | light | `size.44` |
| | dark | `size.44` |

The raw values these tokens end at are on [Primitives › all kinds](../primitives/).

## When to use what

| Situation | Use | Not | Why |
| --- | --- | --- | --- |
| Keyboard focus | button/focus-ring at focus.ring.width | Removing the outline | Keyboard users must always see where they are. |
| The smallest clickable thing | size.control.default (touch) | A compact control | The stored control size is touch size; it only helps people using a trackpad. |
| Most buttons and inputs | size.control.default | size.control.compact | One control height keeps actions in line; at a desk 48px is generous, never too small. |
| The main action on a screen | size.control.large | A taller button for the main action | It is the same height as the default here. Actions are rare and calm. Color marks the main one; a bigger button would shout over the text. |
| A button inside a field | size.control.compact | size.control.default | A clear or show button must fit inside the field around it. |
| A control that is not available yet | color.disabled.*, never opacity | Hiding the control | Muted colors keep a blocked action in place, with its reason readable next to it. |
