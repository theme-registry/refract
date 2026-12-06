---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

`layout.columns.gap` sets the space between columns and rows (a `gutters` step): `gap: "compact"` writes `column-gap` and `row-gap`, `gap: { x, y }` each, and a side left out isn't written (`gap: { y: "compact" }` is a row gap only). `gutter` is deprecated: it still builds with the same output (the column gap only) and adds a `REFRACT_W_DEPRECATED` warning to `theme.warnings`; it's removed at 1.0. `gap` and `gutter` together fail.
