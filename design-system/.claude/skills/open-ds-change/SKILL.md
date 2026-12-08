---
name: open-ds-change
description: Change a token, a component or an answer in an Open DS scheme. Use when the product differs from the scheme.
tools:
  - get_context
  - why
  - get_key
  - plan_change
  - plan_scheme_new
  - get_component
  - get_decision_reference
---

# Change the design system

## Why

Each layer of the system feeds the next. A change at the right layer moves only what it should.

## When

- The product differs from the scheme.
- A value, a color, a size or a rule must change.

## Input

- What must change, and why.
- The token, the component key or the question id involved.

## Run

1. Call `get_context` with target `change`, or run `open-ds context <scheme> change`.
2. Find where the change goes. With `overlay.json`, write it there. In a scheme source, edit `schemes/`.
   An app set up with `init` has neither. Tell the person that changes need a project from `create`.
3. Pick the smallest layer that does the job.
4. For the look of one component, change its component key, for example `button/radius`.
5. For a value everywhere, change its semantic token. Find it with `why` or `get_key`.
6. For a raw option, change the primitive that the semantic token points to.
7. Before any change, call `plan_change`, or run `open-ds change <scheme> <question-id> <option>`.
8. For a primitive, plan with the token path and the new value. Fix each pair that would fail contrast.
9. For a decision, read what the plan returns: the answers that follow, the variant decisions and the rules. `get_decision_reference` with the question id shows what the answer decided directly, each with its why.
10. Check each variant decision it lists with `get_component`. `overlay.json` cannot change a variant decision.
11. Write the new reason for each change.
12. In `overlay.json`, put each change under `answers`, `picks`, `usage` or `tokens`. A token path starts with `primitive.`, `semantic.` or `component.`. Each entry needs a `why`. Every entry but an answer needs a `because`: the question ids it follows from.
13. Run `npm run tokens`. It rebuilds the scheme, the docs, `AGENTS.md` and `context/`. For each open item, edit it, or keep it in `reviewed` with `id`, `why` and `because`. Then run `open-ds check`.
14. When `overlay.json` cannot hold a change, the project needs its own scheme. Examples: a new radius, a new brand, a changed variant decision.
15. Ask the person first, because `upgrade` and `export` do not move such a project.
16. Call `plan_scheme_new` with `overlay`, or run `npx open-ds scheme new <id> --from <scheme> --overlay overlay.json`.
    `<scheme>` is the project's scheme. The command copies it. It does not start an empty one.
17. Then read `schemes/README.md`. Edit there and run `npm run tokens`. Do not edit `tokens/src/`.
18. For Figma, run `npx open-ds kit`. It writes the project's kit to `figma-kit/`.
19. In Figma, import `figma-kit/plugin/manifest.json` as a development plugin. Run "Generate new kit".

## Done

- Light and dark both work, and contrast stays at WCAG AA.
- You said what changed, at which layer, and why.
- If you changed an answer, you quoted the old answer and listed what moved.
