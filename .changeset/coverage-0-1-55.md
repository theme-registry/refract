---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-json": patch
"@theme-registry/refract-styled-components": patch
---

- CSS adapter `minify: true`: the CSS without the whitespace and comments a browser doesn't need, in every output; values are never rewritten and `/*!` comments stay.
- `createTheme` is typed by its adapter: `.json` is a `JsonDoc` with the JSON adapter, `.css` / `.scss` strings with CSS / SCSS, with no casts.
- A build target's `trimComponents: true`: with `content` / `keep`, a component is written only when one of its classes is used, and then whole.
- CSS and SCSS `colorScheme: "light-dark"`: each colour the theme mode changes is written once as `light-dark(<light>, <dark>)`, with `color-scheme` on `:root` and under `[data-theme]`. The theme mode must be exactly light and dark.
- A recipe's `state: "motion-reduce"` (or `"motion-safe"`): a calmer form inside `@media (prefers-reduced-motion: …)`, after every state, and `!important` next to the CSS adapter's blanket `reducedMotion` rule.
