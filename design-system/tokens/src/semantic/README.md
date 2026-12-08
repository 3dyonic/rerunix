# Semantic keys

The stable names components and products read. One file per group. A key that depends on the brand or mode points at the theme, on its own path. The build points it at the active brand and mode.

## Rules

- Never a raw value. A semantic key points at the theme or at another key.
- The name says what it is for, not what it looks like.
- These ship as CSS variables: `color.action.primary.@` is `--color-action-primary`.

## Example

```json
{
  "color": {
    "action": {
      "primary": {
        "@": {
          "$type": "color",
          "$description": "The primary action.",
          "$value": "{theme.color.action.primary.@}"
        },
        "hover": {
          "$type": "color",
          "$description": "Primary action on hover.",
          "$value": "{theme.color.action.primary.hover}"
        }
      }
    }
  }
}
```
