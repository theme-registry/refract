---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

`layout.columns` now writes the grid itself. The parent class `<prefix>-columns` sets up the grid (`size` tracks, the gutter as `column-gap`, the inset as `padding-inline`), every direct child takes the full row by default (`:where(.df-columns > *)`, zero specificity), and short child classes scoped under it set spans and offsets: `span-N` / `offset-N` at every width, `<bp>-N` / `<bp>-offset-N` from each breakpoint up (`.df-columns > .md-8`). **Replaces** the `<prefix>-layout-columns-col-<bp>-<n>` / `offset-<bp>-<n>` classes, which never laid anything out without a hand-written parent: use `<div class="df-columns"><main class="md-8">`. Offsets run `0…size − 1`; a breakpoint at width 0 adds no classes; a breakpoint named `span` or `offset` fails. The model gains `RuleSet.child` (also in the JSON output); the naming override sees the grid as `kind: "columns"`; styled-components nests the children in `recipes.layout.columns.grid`.
