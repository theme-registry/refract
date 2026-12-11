---
"@theme-registry/refract": patch
---

Warn `REFRACT_W_UNKNOWN_KEY` on a key nothing reads, with its path and the closest known key: at the top level,
in `extends`, `components`, `globals` and `containers` entries, in layout's columns, container, grids and stacks,
and in the recipe items and override entries of components, effects, animation and borders (globals elements: a
key that isn't a CSS property). A breakpoint that isn't a number warns too. Output is unchanged; from 1.0 these fail.
