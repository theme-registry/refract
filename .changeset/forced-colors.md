---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
---

New opt-in `forcedColors` option on the CSS, SCSS and styled-components adapters, for Windows High Contrast,
which drops backgrounds and box-shadows. Refract reads the recipes and writes a `@media (forced-colors: active)`
block: a rule that paints a background with no border or outline gets `outline: 1px solid transparent;
outline-offset: -1px` (an edge, nothing moves); a focus rule whose ring is a box-shadow with no outline gets a
transparent outline as wide as the ring's widest layer. CSS and SCSS write one block outside the layer, in every
file with recipe rules (each `components` file its own); styled-components ends each recipe with its own block.
Globals and utility classes are left alone. The rule is shared from the adapter kit as `forcedColorsFix`.
