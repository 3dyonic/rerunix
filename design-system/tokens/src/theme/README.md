# Themes

One file per brand: the decision layer. It holds a `base` part (mode-free picks such as fonts and corners), a `light` part and a `dark` part. Each part has the same paths as the semantic keys it serves, and each token picks a primitive.

## Rules

- Each mode decides its own base (`@`) for every concept with variants.
- Light and dark have the same keys.
- Themes are build-time only. Semantics resolve through them, and they never ship as CSS variables.

## Example, content-first light

```json
{
  "content-first": {
    "theme": {
      "light": {
        "color": {
          "action": {
            "primary": {
              "@": {
                "$type": "color",
                "$value": "{color.navy.light.600}",
                "$extensions": {
                  "open-ds": {
                    "tone": "dark",
                    "why": "navy.light.600: the primary action's fill, and its label reads 11.5:1 on it, above the 4.5:1 floor.",
                    "because": [
                      "color.values",
                      "accessibility.definition"
                    ],
                    "generated": true
                  }
                }
              },
              "hover": {
                "$type": "color",
                "$value": "{color.navy.light.700}",
                "$extensions": {
                  "open-ds": {
                    "tone": "dark",
                    "why": "navy.light.700: one step from the primary action (navy.light.600), so the pointer shows; its label still reads 14.62:1, above the 4.5:1 floor.",
                    "because": [
                      "color.definition",
                      "accessibility.definition"
                    ],
                    "generated": true
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
```
