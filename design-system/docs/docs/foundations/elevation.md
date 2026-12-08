---
composite_data: "./elevation.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 5
title: "Elevation"
description: "Rerunix: When something rises above the page, which layer sits on top, and what separates groups."
---

# Elevation

When something rises above the page, which layer sits on top, and what separates groups.

::token-groups{id="elevation"}

## The five answers

| Question | Answer | Why |
| --- | --- | --- |
| What rises above the page? | Only what floats | Only menus and dialogs float. |
| How many shadow levels exist? | One | One shadow for floating things. |
| What separates groups on the page? | Space | Space separates groups; lines would interrupt reading. |
| How soft are shadows? | Soft | Only menus and dialogs float, and rarely; the one shadow step is enough. |
| Where does elevation show? | Menus and dialogs | Menus and dialogs are the only layers. |

## Tokens

Each token points to another token. Values live only on primitives, below.

| Token | Mode | Points to |
| --- | --- | --- |
| `elevation.card` | light | `rerunix.theme.light.elevation.card` → `shadow.none` |
| | dark | `rerunix.theme.dark.elevation.card` → `shadow.none` |
| `elevation.overlay` | light | `rerunix.theme.light.elevation.overlay` → `shadow.overlay` |
| | dark | `rerunix.theme.dark.elevation.overlay` → `shadow.overlay-dark` |
| `layer.sticky` | light | `z-index.100` |
| | dark | `z-index.100` |
| `layer.backdrop` | light | `z-index.1000` |
| | dark | `z-index.1000` |
| `layer.modal` | light | `z-index.1100` |
| | dark | `z-index.1100` |
| `layer.dropdown` | light | `z-index.1200` |
| | dark | `z-index.1200` |
| `layer.toast` | light | `z-index.1300` |
| | dark | `z-index.1300` |
| `layer.tooltip` | light | `z-index.1400` |
| | dark | `z-index.1400` |

The raw values these tokens end at are on [Primitives › Effects](../primitives/effects).

## When to use what

| Situation | Use | Not | Why |
| --- | --- | --- | --- |
| A card on the page | A border, no shadow | A strong shadow | Cards stay flat on the page; shadows are for floating things. |
| A menu or dialog | elevation.overlay and a dimmed page | No shadow | The dimmed page keeps attention on the one decision in the dialog. |
