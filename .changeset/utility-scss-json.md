---
"@theme-registry/refract": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-json": patch
---

Utility classes in SCSS and JSON. The SCSS adapter takes `naming` (the CSS adapter's `className`, so
`shortNames()` works), splits its `layer` into `<layer>.components` and `<layer>.utilities` when the
theme has utilities (the `$variables` stay outside both), takes a `utilities` file in `split` and
`components` emit, and honours a build's `content` scan. The JSON adapter's utility rule-sets carry
their `utility` address (family, token, state, breakpoint). Docs, website and skills describe utility
classes as generated from the theme's tokens.
