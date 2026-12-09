---
composite_data: "./how-type-is-built.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 1
title: "How type is built"
description: "How the type sizes and line heights of Rerunix follow from its answers."
---

# How type is built

:::info[Look closer, when you want to]
This page shows how the type sizes and line heights of Rerunix are built. You don't need it to set text: the [Type](./index.md) page has every style ready to use. Come back when a size or a line makes you wonder why.
:::

## Four ideas

1. **One base and one ratio make every size.** The body size is the base. Each step up multiplies it by the ratio, and each step down divides it. Headings and larger snap to the 4px grid; text that wraps rounds to whole pixels.
2. **Two kinds of line.** Headings and labels use tight lines, so their lines hold together. Text that wraps (body, captions, data) uses open lines, so the eye finds the next line.
3. **Weight shows rank.** Heavier text is read first. The weights come from the ones the typeface really draws.
4. **Text grows with the reader.** Sizes and line heights are in rem, so they follow the reader's text setting.

## Rerunix's specimen

::type-roles{id="how-type-is-built"}

## Rerunix's numbers

The base is **16px** and the ratio is **1.125**. Display, Title and Heading snap to the 4px grid; the other sizes round to whole pixels. Tight lines are 1.15 × the size, for display, title, heading and label. Snug lines are 1.45 × the size, for caption. Open lines are 1.65 × the size, for body and data.

| Role | Step | Size | Line |
| --- | --- | --- | --- |
| Display | 6 | 32px | 36.8px |
| Title | 4 | 24px | 27.6px |
| Heading | 2 | 20px | 23px |
| Body | 0 | 16px | 26.4px |
| Data | -1 | 14px | 23.1px |
| Label | -1 | 14px | 16.1px |
| Caption | -2 | 13px | 18.8px |

## Why Rerunix sits where it does

A 16px body for desk reading (typography.values regular) and a 1.125 ratio, two steps between heading levels. Data sits one step down, in mono. Labels are one line (buttons, navigation, badges), so they take the tight line height.
