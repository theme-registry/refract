---
"@theme-registry/refract-css": patch
---

Inline CSS and the `components` variables file now bake a composite token whole. A shadow such as
`0px 4px 8px var(--ink)` used to come out as just its colour (`box-shadow: rgb(17, 17, 17)`); every
`var()` in the value is now resolved.
