---
"@theme-registry/refract": patch
---

The content scan's unknown-utility warning no longer flags Sass / Less variables (`$df-…`, `@df-…`) or
mixin names (`@include df-…`), and `refract build` reports each file once per build instead of once per
target.
