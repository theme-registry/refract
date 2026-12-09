---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
---

`forcedColors`: edge fixes are now written before focus fixes, so a focused part that also matches an edge
rule at the same specificity (`.button:focus-visible` and `.button[aria-pressed="true"]`) shows its ring instead
of the 1px edge. Applies to CSS, SCSS and styled-components (and to `within` rules); the adapter kit exports
`isForcedColorsFocus` for the ordering.
