# Primitives

The raw options every brand picks from: color, space, size, radius, border width, font, shadow, duration, easing and opacity. One file per group. Color has one folder per hue.

## Rules

- Steps only. A primitive has no meaning and no base (`@`): each theme decides its own base.
- Values live here and nowhere else.
- Components and products never read a primitive. They do not ship as CSS variables.
