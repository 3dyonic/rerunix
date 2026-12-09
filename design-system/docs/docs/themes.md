---
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 5
title: "Themes"
description: "Brands and modes in Rerunix."
---

# Themes

Rerunix ships 2 themes: light, dark. Only semantic tokens change between themes; components never do.

## How to switch

- Dark mode: add the class `dark` to `<html>`.

## Brands

- **Rerunix** (`default`): Navy ink on cool slate; Inter with IBM Plex Mono for code.

## Key colors in each theme

The page, its main surface and text, the main action at rest and on hover, and the focus ring: the colors that show a theme at a glance. Each shows the primitive it points at, then its value.

- the neutral is `stone` (warm). A warm gray is calm, like paper, for long reading.

| Token | light | dark |
| --- | --- | --- |
| `color.surface.canvas` | :sample{kind="tone" value="#F7F8FA" ink="#000000"} `slate.light.50` via neutral.50 · #F7F8FA | :sample{kind="tone" value="#0D1117" ink="#FFFFFF"} `slate.dark.0` via neutral.0 · #0D1117 |
| `color.surface.default` | :sample{kind="tone" value="#FFFFFF" ink="#000000"} `slate.light.0` via neutral.0 · #FFFFFF | :sample{kind="tone" value="#161B23" ink="#FFFFFF"} `slate.dark.50` via neutral.50 · #161B23 |
| `color.text.primary` | :sample{kind="tone" value="#161B23" ink="#FFFFFF"} `slate.light.900` via neutral.900 · #161B23 | :sample{kind="tone" value="#F7F8FA" ink="#000000"} `slate.dark.900` via neutral.900 · #F7F8FA |
| `color.action.primary` | :sample{kind="tone" value="#1E3A5F" ink="#FFFFFF"} `navy.light.600` #1E3A5F | :sample{kind="tone" value="#ACBDD5" ink="#000000"} `navy.dark.700` #ACBDD5 |
| `color.action.primary.hover` | :sample{kind="tone" value="#152D4E" ink="#FFFFFF"} `navy.light.700` #152D4E | :sample{kind="tone" value="#C8D5E5" ink="#000000"} `navy.dark.800` #C8D5E5 |
| `color.border.focus` | :sample{kind="tone" value="#1E3A5F" ink="#FFFFFF"} `navy.light.600` #1E3A5F | :sample{kind="tone" value="#8FA6C4" ink="#FFFFFF"} `navy.dark.600` #8FA6C4 |
