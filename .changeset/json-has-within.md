---
"@theme-registry/refract-json": patch
---

The JSON adapter keeps `has` and `within` on each override. Before, a `{ has: "checked", within: "root" }`
state landed in the document as a plain, unconditional override.
