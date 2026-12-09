# design-system

A design system built from the Open DS scheme **Content first** (content-first 0.1.0). Large, calm type and generous space, for people who come to read.

## Run it

```bash
npm install
npm run storybook   # the components, at http://127.0.0.1:6006
npm run docs        # the docs, at http://localhost:3000
```

`npm run build` builds the tokens, type-checks the components and builds Storybook and the docs.

## What is here

| Folder | What it holds |
| --- | --- |
| `tokens/src/` | The DTCG token source, one file per group: `primitive/` (steps only: color by hue with light and dark ramps; space, size, radius, font, shadow, motion), `theme/` (each brand's decisions per mode, on the semantic paths, with a base `@` per concept), `semantic/`, `component/` and content. Each folder has a README. Only semantic and component keys ship as CSS variables. |
| `tokens/build.mjs` | The Style Dictionary build. `npm run tokens` writes CSS, the shadcn and Tailwind theme and JSON to `build/`. |
| `src/components/ui/` | The components. Each reads only component keys such as `--button-primary-background`. |
| `src/styles/index.css` | Tailwind, the built tokens, the theme and the base styles. |
| `stories/` | Storybook stories, with the usage rules next to each component. |
| `docs/` | The Docusaurus docs: reasons, voice, foundations, components, themes. |
| `overlay.json` | Your changes to the source scheme: answers, picks, usage rules and tokens, each with a why and a because. Edit it, then run `npm run tokens`. Its values win over `tokens/src/`. |
| `build/scheme.json` | The answer map that the build joins from the source and your overlay: every decision with why and because, every usage rule, the voice. Do not edit it. |
| `open-ds.lock` | The versions and hashes the scheme was built from. `npx open-ds upgrade` moves it to a new source. |
| `AGENTS.md`, `context/`, `.claude/skills/` | What a coding agent reads before it writes UI. AGENTS.md holds the rules that always apply; `context/` holds one short booklet per component, color and task, and a router (`index.json`) that says what to load for a file. |

Themes: light, dark. Add the class `dark` for dark mode.

## Ask why

```bash
npm run why -- typography.definition
npm run when -- destructive action
```

## Change the scheme

Write each change in `overlay.json`, with a why and a because, then run `npm run tokens`: it builds the scheme and lays the changed values over `tokens/src/` in the CSS. A changed answer about type sizes, type steps, control heights or spacing moves those values, and the build shows each one. The build also lists the rules, variants and picks that cite a changed answer. Edit each one in the overlay, or keep it in `reviewed` as `{ id, why, because }`: the why becomes the item's reason, and its value stays. A changed usage rule with no example has none. `npx open-ds build --strict` fails while any item is open.

## Your own scheme

When `overlay.json` cannot hold a change, such as a new radius or a new brand, give the project its own scheme. It starts as a copy of this one, not empty:

```bash
npx open-ds scheme new <id> --from content-first --overlay overlay.json
```

It writes the scheme into the `schemes` folder, and the README there says where to edit. `upgrade` and `export` do not move a project with its own scheme.

## Figma

```bash
npx open-ds kit
```

It writes the kit of this design system to `figma-kit/`. In Figma, import `figma-kit/plugin/manifest.json` as a development plugin, then run "Generate new kit". It makes the variables, text styles and components. Nothing is published.

## Built on open source

This design system is built on open-source projects, used as their authors intend and under their own licences:
[shadcn/ui](https://ui.shadcn.com) (the component patterns), [Radix UI](https://www.radix-ui.com) (accessible primitives),
[Tailwind CSS](https://tailwindcss.com), [Style Dictionary](https://styledictionary.com) (the token build),
[Storybook](https://storybook.js.org), [Docusaurus](https://docusaurus.io), [TanStack Table](https://tanstack.com/table)
and [Lucide](https://lucide.dev) icons. Each package's licence is in `node_modules`.
