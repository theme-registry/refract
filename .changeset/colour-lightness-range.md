---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

Add `colors.lightness: [hi, lo]`, a theme-wide range numeric colour `steps` map into (label 0 → hi, 1000 → lo, linear between). Unset keeps the existing mapping. `override()` children inherit it and may not set it; the DTCG profile carries it.
