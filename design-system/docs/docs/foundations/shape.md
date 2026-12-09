---
composite_data: "./shape.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 4
title: "Shape"
description: "Rerunix: Corners and borders."
---

# Shape

Corners and borders.

::token-groups{id="shape"}

## The five answers

| Question | Answer | Why |
| --- | --- | --- |
| Which shape roles does it need? | Controls, badges and containers | Pill badges differ from controls. |
| How many corner sizes exist? | Three | Control, badge and container corners differ. |
| How are corners set? | Fixed for the product | One brand, one set of corners. |
| What should control corners say? | Slightly rounded | Precise: 4px corners on controls read as a tool, not as a magazine. |
| Where does shape show most? | Controls and cards | Corners show on buttons and article cards. |

## Tokens

Each token points to another token. Values live only on primitives, below.

| Token | Points to |
| --- | --- |
| `radius.control` | `rerunix.theme.base.radius.control` → `radius.4` |
| `radius.badge` | `rerunix.theme.base.radius.badge` → `radius.pill` |
| `radius.option` | `rerunix.theme.base.radius.option` → `radius.4` |
| `radius.element` | `rerunix.theme.base.radius.element` → `radius.4` |
| `radius.surface` | `rerunix.theme.base.radius.surface` → `radius.8` |
| `border-width.default` | `border-width.1` |

The raw values these tokens end at are on [Primitives › Shape](../primitives/shape).

## When to use what

| Situation | Use | Not | Why |
| --- | --- | --- | --- |
| Corners of buttons and inputs | radius.control (rounded) | Sharp corners | 8px is the smallest corner on the scale; controls keep it so they read as one family. |
| Shape of a status badge | radius.badge (pill) | A rectangle | A pill sets a verdict apart from the 8px controls beside it. |
| An option in a menu or list | radius.option | radius.control | The option corner nests inside the menu corner, so menus read as one object. |
| Something that grows past one line | radius.element | radius.surface | Text areas and list items share the control corner, so a form reads as one family. |
| Corners of cards, menus and dialogs | radius.surface | radius.control | A larger corner than controls marks a card or menu as a separate object. |
| Edges and dividers | border-width.default | A heavy rule | A thin edge stays quiet beside long text. The words carry the page, not the lines. |
| The gap around a focus ring | focus.ring.offset | A ring that touches the control | The ring stands clear of the control, so keyboard users see focus on any fill. |
