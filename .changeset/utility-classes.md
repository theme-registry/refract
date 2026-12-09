---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-styled-components": patch
---

Utility classes generated from the tokens. A `utilities` block in the raw theme picks categories
(spacing, colors, typography, borders, effects, sizing, aspect, layout keywords), with `families`,
`include` / `exclude`, `states` and `breakpoints` (`min-width`). Classes are named
`<prefix>-utilities-[<state|breakpoint>-]<family>-<token>` and read the token's variable, written in a
fixed cascade order after the components. CSS: with `layer`, the theme goes in `<layer>.components` and
the utilities in `<layer>.utilities`; `split` and `components` emit take `utilities: "<file>"`. SCSS and
JSON carry them; styled-components skips them. Mistakes fail with `REFRACT_E_UTILITIES`. A theme without
the block builds exactly as before.
