---
composite_data: "./typography.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 1
title: "Typography"
description: "Rerunix: How text is set: roles, sizes and line height."
---

# Typography

How text is set: roles, sizes and line height.

::token-groups{id="typography"}

## The five answers

| Question | Answer | Why |
| --- | --- | --- |
| Which text roles does it need? | Core and editorial display | A lead and a display role open articles. |
| How many steps does the type scale take? | Fine steps, so pages can set their own rhythm | Long pages need a clear hierarchy of headings, with fine steps between them. |
| How are sizes and line heights defined? | A ratio, line heights in proportion | Line height is a ratio, so it grows with the text. |
| How large is body text? | Regular | Developers read at a desk, next to the editor: a 16px body, not the 18px of a long article. |
| Where does type do the most work? | Articles and long text | Type does its work in articles. |

## Tokens

Each token points to another token. Values live only on primitives, below.

| Token | Points to |
| --- | --- |
| `type.display.font-family` | `rerunix.theme.base.type.display.font-family` → `font.family.inter` |
| `type.display.font-size` | `font.size.32` |
| `type.display.line-height` | `font.line-height.1_15` |
| `type.display.font-weight` | `font.weight.600` |
| `type.title.font-family` | `rerunix.theme.base.type.title.font-family` → `font.family.inter` |
| `type.title.font-size` | `font.size.24` |
| `type.title.line-height` | `font.line-height.1_15` |
| `type.title.font-weight` | `font.weight.600` |
| `type.heading.font-family` | `rerunix.theme.base.type.heading.font-family` → `font.family.inter` |
| `type.heading.font-size` | `font.size.20` |
| `type.heading.line-height` | `font.line-height.1_15` |
| `type.heading.font-weight` | `font.weight.600` |
| `type.body.font-family` | `rerunix.theme.base.type.body.font-family` → `font.family.inter` |
| `type.body.font-size` | `font.size.16` |
| `type.body.line-height` | `font.line-height.1_65` |
| `type.body.font-weight` | `font.weight.400` |
| `type.label.font-family` | `rerunix.theme.base.type.label.font-family` → `font.family.inter` |
| `type.label.font-size` | `font.size.14` |
| `type.label.line-height` | `font.line-height.1_15` |
| `type.label.font-weight` | `font.weight.600` |
| `type.caption.font-family` | `rerunix.theme.base.type.caption.font-family` → `font.family.inter` |
| `type.caption.font-size` | `font.size.13` |
| `type.caption.line-height` | `font.line-height.1_45` |
| `type.caption.font-weight` | `font.weight.400` |
| `type.data.font-family` | `rerunix.theme.base.type.data.font-family` → `font.family.ibm-plex-mono` |
| `type.data.font-size` | `font.size.14` |
| `type.data.line-height` | `font.line-height.1_65` |
| `type.data.font-weight` | `font.weight.400` |

The raw values these tokens end at are on [Primitives › Type](../primitives/type).

## When to use what

| Situation | Use | Not | Why |
| --- | --- | --- | --- |
| Page title | type.title | type.display (landing only) | Display is kept for the landing moment; article titles stay calm. |
| A number in a table | type.data, linked to the run that produced it | A number with no source | Every number is evidence; people must be able to open the run behind it. Example: “9 of 9 (run 43)” |
| Paragraph or help text | type.body, at most 65 characters a line | type.caption | A large size and short lines make long text easy on the eyes. |
| Field label or column header | type.label | type.caption | Caption is too faint for a label people must read. |
| Hero line or key number | type.title for the skill name; no hero line | type.display or a landing headline | The page serves one decision; the skill name is enough of a top. Example: “sql-migration-guard” |
| Section heading | type.heading | Bold body text | Headings split a skill page into Claim, Measures and Runs, so people find the part they need. |
| Supporting text | type.caption | type.body | Captions use the quiet interface face. Dates and notes never compete with the article. |
| Text in a table cell | type.data | A mono font | It equals body here. Tables are rare and read row by row. Cells use the reading face, so a row reads like a sentence. |
| Title of a form page | type.title | type.display | Settings pages share the skill page title; there is no separate brand moment. |
