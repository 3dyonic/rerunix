# AGENTS.md: Rerunix design system

Open DS scheme **Rerunix** (rerunix 1.0.0). Large, calm type and generous space, for people who come to read.
Use when: Publications, documentation, blogs, guides and help centers. Avoid when: Data-heavy tools or screens with many actions.

How to use Open DS
1. Start with AGENTS.md. It holds the rules that always apply.
2. For the file you edit, load what context/index.json lists, or call get_context file=<path>.
3. Each answer is short. It ends with sections you can ask for, their size and the exact call. Ask only if you need more.
4. One thing (a component, a color, a task) has sections. A long list has pages.
5. Write token names and components, never values. Every decision is an answered question: ask why before you change it.
6. Before you finish, run check_ui. Each finding names the booklet section that answers it.

## Never

- A raw value: a hex or rgb color, a px size, a Tailwind palette class. Use a token or a component key.
- A spacing as a number (p-6, gap-1.5, p-[10px]). Between things use a role (gap-section, p-container); inside a component, a map step (p-map-x6). See context/tasks/build.md, section spacing.
- A component that is not listed below. If none fits, compose from these; see context/tasks/build.md.
- A variant this scheme does not use. Each component's booklet says which variants it uses.
- A status color one level up the urgency order to get attention.

## Components (37)

accordion, alert, alert-dialog, aspect-ratio, avatar, badge, breadcrumb, button, card, carousel, chart, checkbox, collapsible, dialog, dropdown-menu, empty, field, form, icon, input, input-group, item, label, native-select, navigation-menu, pagination, radio-group, scroll-area, select, separator, sheet, skeleton, spinner, switch, table, tabs, toast

## Colors

One booklet each in context/colors/. By group:
- color.surface: canvas, default, raised, floating, sunken, highlight, pressed, selected, inverse, scrim
- color.text: primary, secondary, muted, inverse, on-light, on-dark, info-on-light, info-on-dark, success-on-light, success-on-dark, warning-on-light, warning-on-dark, danger-on-light, danger-on-dark, on-action, on-danger, link
- color.border: default, raised, strong, focus, selected
- color.action: primary, primary.hover, secondary, secondary.hover, danger, danger.hover
- color.status: info, info.subtle, warning, warning.subtle, danger, danger.subtle, success, success.subtle
- color.category: 1, 1.subtle, 2, 2.subtle, 3, 3.subtle, 4, 4.subtle, 5, 5.subtle
- color.disabled: text, surface, border

## Files

- `overlay.json`: change here, with why and because; then `npm run tokens`. Cannot hold it: context/tasks/change.md.
- `tokens/src/`: the token source. New options must look clearly different from their neighbours: line heights are ratios of the text size, at least 0.2 apart. And outside color ramps, keep only the options a semantic, theme or component key reads. `build/scheme.json`: every answer with why.
- `src/components/ui/`: the components; they read only component keys. `stories/`, `docs/`: Storybook and docs.
- `context/`: the booklets and the router. Regenerate with `npx open-ds context --write`.

## Commands

- `npx open-ds check .`: check the UI and that context/ matches the scheme.
- `npx open-ds kit`: the Figma kit.
- `npx open-ds context . <component | token | task> [--section <name>]`, or `--file <path>`.
- `npx open-ds why . <question | key>`: the reason behind an answer.
- `npx open-ds decisions . [question]`: everything an answer decided, the same as the docs page Decision reference.
