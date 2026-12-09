# Color primitives

One file per hue. Each hue has a light ramp and a dark ramp: the same steps, tuned for light and for dark backgrounds.

`color.<hue>.light.<step>` and `color.<hue>.dark.<step>`, for example `color.stone.light.400`.

## Rules

- Steps only, no base. A theme picks a step for each of its concepts.
- A light theme picks from light ramps and a dark theme from dark ramps.
