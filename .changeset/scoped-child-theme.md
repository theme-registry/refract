---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
---

Scoped child themes: `theme.override(partial, { scope: ".brand-x" })`, or `scope` next to `parent` in
`theme.config.ts`, writes the child under a selector. The delta holds the variables that differ from the
parent, every variable that reads them, and the changed rules (`.brand-x .df-…`). Mode blocks are written in
every nesting order, and the OS dark block keeps its root anchor in `:where()` (ADR 0005).
`{ selector, isolate: true }` writes the whole child under the selector. CSS supports `single` / `split`; SCSS
writes one file with baked values. styled-components and JSON write the full child.

Globals in their own sub-layer: with a `layer`, globals (element rules, resets) go in `<layer>.base`, declared
first (`@layer x.base, x.components, x.utilities;`), and a `split` emit takes `base: "base.css"` for their own
file. Themes without globals or without a layer are unchanged.
