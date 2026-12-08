---
composite_data: "./dropdown-menu-anatomy.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 15.5
slug: "dropdown-menu/anatomy"
sidebar_label: "Anatomy reference"
sidebar_class_name: "ods-anatomy"
hide_table_of_contents: true
title: "Anatomy reference"
description: "How the design decisions reach each part of Dropdown menu in Rerunix."
---

:::intro{title="Look closer, when you want to"}
This page takes the menu apart to show how design decisions become the parts you see. You don't need it to use the menu: [its own page](../dropdown-menu) has everything you need to build.

**Three easy ways in**

- Start with the drawing. Each number is one part, and the legend beside it names it.
- Want to know why a part looks the way it does? Its card follows the decision from the answer about the product, through the rule and the token, to what you see.
- Or start from a job, like Focus or Emphasis, and find every part that does it in the legend.

Come back whenever a part makes you wonder why.
:::

## Design roles

Each part does a job for the person. These are the jobs, as questions the part answers.

- **Containment** What holds this?
- **Layering** What sits on top?
- **Hierarchy** What do you read first?
- **Readability** Can you read it?
- **Emphasis** Where does the eye go?
- **Meaning** What state is it in?
- **Affordance** Can you act on it?
- **Feedback** Did it respond?
- **Focus** Where is the keyboard?
- **Grouping** What belongs together?
- **Reach** Can you hit it?

## The parts

::anatomy-drawing{id="dropdown-menu/stage"}

*Rerunix, light, drawn from the scheme's tokens: 44px items, 16px side padding, 16px text, a 8px corner and its shadow.*

Legend: every part and its roles. The numbers match the drawing; a part without one isn't in this example.

:label[By scheme]{tone="info"} Its value changes by scheme. The part is the same in every scheme.

::anatomy-legend{id="dropdown-menu"}

## How the decisions reach each part

Each part follows a chain: an answer about the product, the rule it set, the token that carries it, and the value you see. The numbers match the drawing.

:::panel{id="part-1-2" title="Surface and shadow" note="Parts 1, 2"}
::anatomy-drawing{id="dropdown-menu/card-1"}

:label[Containment] :label[Layering]

::anatomy-steps{id="dropdown-menu/card-1"}
:::

:::panel{id="part-3-4-5" title="Item" note="Parts 3, 4, 5"}
::anatomy-drawing{id="dropdown-menu/card-2"}

:label[Readability] :label[Reach] :label[Affordance]

::anatomy-steps{id="dropdown-menu/card-2"}
:::

:::panel{id="part-7" title="Highlight fill" note="Parts 7"}
::anatomy-drawing{id="dropdown-menu/card-3"}

:label[Feedback]

::anatomy-steps{id="dropdown-menu/card-3"}
:::

:::panel{id="part-8" title="Focus ring" note="Parts 8"}
::anatomy-drawing{id="dropdown-menu/card-4"}

:label[Focus]

::anatomy-steps{id="dropdown-menu/card-4"}
:::

:::panel{id="part-9" title="Disabled item" note="Parts 9"}
::anatomy-drawing{id="dropdown-menu/card-5"}

:label[Feedback]

::anatomy-steps{id="dropdown-menu/card-5"}
:::

:::panel{id="part-10" title="Destructive item" note="Parts 10"}
::anatomy-drawing{id="dropdown-menu/card-6"}

:label[Meaning] :label[Emphasis]

::anatomy-steps{id="dropdown-menu/card-6"}
:::

:::panel{id="part-11" title="Separator" note="Parts 11"}
::anatomy-drawing{id="dropdown-menu/card-7"}

:label[Grouping]

::anatomy-steps{id="dropdown-menu/card-7"}
:::

## For agents

Agents get this same anatomy: every part, its roles, whether it is required, the tokens it reads and the decisions behind them.

- **From an AI agent:** call the `get_anatomy` tool on the Open DS MCP server, with this scheme and `dropdown-menu`.
- **From a terminal:** `npx open-ds anatomy [object Object] dropdown-menu`
