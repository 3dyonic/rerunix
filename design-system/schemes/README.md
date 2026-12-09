# Your scheme: rerunix

Edit here, then run `npm run tokens`. Do not edit `tokens/src/` or `build/`: the build writes them.

| To change | Edit |
| --- | --- |
| A primitive (color, radius, font, duration, shadow), or add one | `rerunix/scheme.json`, under `tokens.primitive`. A new one needs `$extensions["open-ds"]` with a `why` and a `because`. |
| A hue's color curve | The hue's `key` colors in `rerunix/scheme.json`. |
| Type sizes and their steps | The record on `type` in `rerunix/scopes/typography.json`. |
| Control heights | The record on `size` in the scope file that holds it. |
| Spacing | The record on `space` in `rerunix/scopes/spacing.json`. |
| What a brand picks (a font, a color, a radius) | `rerunix/brands/<brand>.json`. |
| An answer | The `answers` of the scope file it belongs to, or of `rerunix/scheme.json`. |
| A new question, option or situation | `grammar.json` and `grammar/`. Add only: an existing rule cannot change. |
| A new brand | `rerunix/brands/<brand>.json`, `tokens.brands` and a light and a dark entry in `themes`, both in `rerunix/scheme.json`. |

Decision token names (semantic, theme and component) stay as they are: do not rename, add or remove one.
`overlay.json` still works on top of this scheme. Commit `.open-ds/`: the build checks your scheme against it.
