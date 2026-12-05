---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
---

`disabled` now compiles to `:is(:disabled, [disabled])` instead of `[disabled]`, so a control disabled by
a `<fieldset disabled>` ancestor gets its disabled look too. An element carrying the attribute still
matches, and the specificity is unchanged. **Output change:** every `[disabled]` rule's selector changes.
