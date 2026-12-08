# Token source

The DTCG token source of this design system. Write changes in `overlay.json`, not here, then run `npm run tokens`. A value that `overlay.json` sets wins over the one here, and an edit here is not checked against the scheme's rules. In a project with a `schemes/` folder, edit there: the build writes these files.

| Folder | What it holds | Ships as CSS variables |
| --- | --- | --- |
| `primitive/` | The raw options: steps only. | No |
| `theme/` | Each brand's decisions, per mode. | No |
| `semantic/` | The plain keys components and products read. | Yes |
| `component/` | One key per part of a component. | Yes |

How a value travels: a component key reads a semantic key, the semantic key reads the brand's theme, and the theme picks a primitive. Only semantic and component keys become CSS variables. The build resolves primitives and themes to values.

## The base, @

A concept with variants has a base, `@`, beside them: `color.action.primary.@` and `color.action.primary.hover`. A reference names it: `{color.action.primary.@}`. The build drops the `@` from the name, so it becomes `--color-action-primary`.
