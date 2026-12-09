---
composite_data: "./how-the-scale-is-built.json"
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 1
hide_table_of_contents: true
title: "How the scale is built"
description: "How Rerunix spaces the steps of its navy scale, and why."
---

# How the scale is built

Rerunix builds each color scale from one key color. The navy scale has eleven steps, from step 50 to step 950. This page shows how the steps are spaced, and why.

::scale-strip{id="key"}

## The shape: open in the middle, close at the ends

Each dot is one step in its own color, and higher means lighter. The solid line is the curve that Rerunix chose, and the dashed line is linear.

::scale-curve{id="key"}

## Why this shape

:::scale-why{id="key"}
We use a light ease for the navy scale, to keep the soft page tints close together. The curve holds the ends a little closer and keeps the middle steps nearly even. So backgrounds stay quiet behind long text, and buttons keep a clear navy. We chose it because the content is long-form text.
:::

## What it gives you

Three uses of the navy scale, with the contrast of the text on its fill. AA needs 4.5 to 1 for body text, and AAA needs 7 to 1.

::scale-uses{id="key"}

## If the answer were different

The same navy key color, built with other answers. Step 600 never moves; the steps around it do. The strips show each curve alone, without held steps.

::scale-options{id="key"}
