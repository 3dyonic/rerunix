---
composite_data: "./navigation-menu-anatomy.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 25.5
slug: "navigation-menu/anatomy"
sidebar_label: "Anatomy reference"
sidebar_class_name: "ods-anatomy"
hide_table_of_contents: true
title: "Anatomy reference"
description: "How the design decisions reach each part of Navigation menu in Rerunix."
---

:::intro{title="Look closer, when you want to"}
This page takes the navigation menu apart to show how design decisions become the parts you see. You don't need it to use the navigation menu: [its own page](../navigation-menu) has everything you need to build.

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

:::panel{media="wide"}
Drawn in Figma by the Open DS anatomy plugin; the image is not exported yet.
*Rerunix, light, drawn in Figma from the scheme's tokens.*

Legend: every part and its roles. The numbers match the drawing; a part without one isn't in this example.

:label[By scheme]{tone="info"} Its value changes by scheme. The part is the same in every scheme.

::anatomy-legend{id="navigation-menu"}
:::

## How the decisions reach each part

Each part follows a chain: an answer about the product, the rule it set, the token that carries it, and the value you see. The numbers match the drawing.

:::panel{id="part-1-3" title="Trigger" note="Parts 1, 3" media="side"}
Drawn in Figma by the Open DS anatomy plugin; the image is not exported yet.

:label[Readability] :label[Affordance] :label[Reach]

::anatomy-steps{id="navigation-menu/card-1"}
:::

:::panel{id="part-2" title="Open trigger" note="Parts 2" media="side"}
Drawn in Figma by the Open DS anatomy plugin; the image is not exported yet.

:label[Feedback]

::anatomy-steps{id="navigation-menu/card-2"}
:::

:::panel{id="part-4-5" title="Panel surface and shadow" note="Parts 4, 5" media="side"}
Drawn in Figma by the Open DS anatomy plugin; the image is not exported yet.

:label[Containment] :label[Layering]

::anatomy-steps{id="navigation-menu/card-3"}
:::

:::panel{id="part-6" title="Link" note="Parts 6" media="side"}
Drawn in Figma by the Open DS anatomy plugin; the image is not exported yet.

:label[Readability] :label[Reach]

::anatomy-steps{id="navigation-menu/card-4"}
:::

:::panel{id="part-7" title="Current link" note="Parts 7" media="side"}
Drawn in Figma by the Open DS anatomy plugin; the image is not exported yet.

:label[Meaning] :label[Emphasis]

::anatomy-steps{id="navigation-menu/card-5"}
:::

:::panel{id="part-8" title="Hover fill" note="Parts 8" media="side"}
Drawn in Figma by the Open DS anatomy plugin; the image is not exported yet.

:label[Feedback]

::anatomy-steps{id="navigation-menu/card-6"}
:::

:::panel{id="part-9" title="Focus ring" note="Parts 9" media="side"}
Drawn in Figma by the Open DS anatomy plugin; the image is not exported yet.

:label[Focus]

::anatomy-steps{id="navigation-menu/card-7"}
:::

## For agents

Agents get this same anatomy: every part, its roles, whether it is required, the tokens it reads and the decisions behind them.

- **From an AI agent:** call the `get_anatomy` tool on the Open DS MCP server, with this scheme and `navigation-menu`.
- **From a terminal:** `npx open-ds anatomy [object Object] navigation-menu`
