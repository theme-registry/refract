---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

Component-local variables and composite values. `vars: { on: ref("colors.accent") }` on a component item (or its states, responsive entries and variants) sets a variable that any item of the same component reads with `local("on")`; an unknown name is a build error, and the adapter writes the prefixed CSS name. `join("calc(-1 * ", ref("borders.width.thin"), ")")` puts tokens and variables inside a longer value, checked like any `ref()`. Both have JSON forms (`{ "local": "on" }`, `{ "join": [...] }`), work in the DTCG profile, and stay data in the JSON adapter.

Fixes: SCSS interpolates a token inside a custom property (`--x: #{$dt-colors-accent}`; Sass doesn't evaluate a bare `$var` there). The DTCG profile reads a component's fixed `modes` and `mode` conditions. The CSS `components` files keep the text around a token when they inline its value (`blur(4px)`, not `4px`). A `css` or globals value that is an unknown object is a build error.
