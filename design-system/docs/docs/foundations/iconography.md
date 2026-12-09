---
composite_data: "./iconography.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 7
title: "Iconography"
description: "Rerunix: When icons appear and how they look."
---

# Iconography

When icons appear and how they look.

::token-groups{id="iconography"}

## The five answers

| Question | Answer | Why |
| --- | --- | --- |
| What do icons do? | Actions, status and navigation | Occasional readers need icons for save, share and navigation. |
| How many icon sizes exist? | One | One size next to text. |
| What icon style and stroke? | Outline | Outline icons stay quiet beside text, at a 1.5px stroke. |
| How big are icons next to text? | Match the text | Icons match the text size. |
| Where do icons work hardest? | Navigation | Icons help most in navigation. |

## Tokens

Each token points to another token. Values live only on primitives, below.

| Token | Points to |
| --- | --- |
| `size.icon.@` | `size.18` |
| `icon.stroke-width` | `stroke-width.1_5` |

The raw values these tokens end at are on [Primitives › all kinds](../primitives/).

## The icons

Open DS draws every icon with one open-source set, Lucide. In Rerunix:

- **Style:** Outline
- **Stroke:** 1.5px on Lucide's 24px grid
- **Size next to text:** Match the text

The components draw their own icons; in content, use [Icon](../components/icon.md).

::preview{id="icon/live"}

## Icons in the components

| Icon | Drawn by |
| --- | --- |
| `ArrowLeft` | [Carousel](../components/carousel.md) |
| `ArrowRight` | [Carousel](../components/carousel.md) |
| `Check` | [Checkbox](../components/checkbox.md), [Select](../components/select.md) |
| `ChevronDown` | [Accordion](../components/accordion.md), [Native select](../components/native-select.md), [Navigation menu](../components/navigation-menu.md), [Select](../components/select.md) |
| `ChevronLeft` | [Pagination](../components/pagination.md) |
| `ChevronRight` | [Breadcrumb](../components/breadcrumb.md), [Pagination](../components/pagination.md) |
| `Circle` | [Radio group](../components/radio-group.md) |
| `Loader2` | [Spinner](../components/spinner.md) |
| `MoreHorizontal` | [Breadcrumb](../components/breadcrumb.md), [Pagination](../components/pagination.md) |
| `X` | [Dialog](../components/dialog.md), [Sheet](../components/sheet.md) |

## When to use what

| Situation | Use | Not | Why |
| --- | --- | --- | --- |
| An icon with no label | Not used: always add a word | An icon button | Occasional visitors do not know icons. |
| An action on one row or item | Button ghost with a word | An icon on its own | Occasional visitors need the word. |
| An icon beside text | size.icon and icon.stroke-width | A filled or colored icon | Quiet outline icons sit beside the words and never outshine the text. |
