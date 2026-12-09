# Component keys

One file per component. Each key is one part of a component, and it reads a semantic key.

## Rules

- A component reads only its own keys. A key reads a semantic, never a primitive or the theme.
- These ship as CSS variables: the path with dots as dashes and the `@` dropped, so `button.primary.background.@` is `--button-primary-background`.
