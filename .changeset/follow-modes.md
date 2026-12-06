---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

CSS: a token declared on `:root` from another token now follows a mode on a subtree. A custom property's `var()` resolves where it's declared, so `--…-colors-fill: var(--…-colors-accent)` or a column gap from a gutter step kept the page's value inside a `data-*` subtree or a theme island. Such tokens are now written again under every mode block that re-values what they point at, with their breakpoint values. A token with its own value in another mode keeps it inside a theme island through a combined selector (`[data-tone="danger"] [data-theme="dark"]`). Themes without such chains emit the same CSS.
