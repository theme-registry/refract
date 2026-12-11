---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
---

Deprecations before 1.0 (each still builds exactly as before; removed at 1.0):

- A recipe or globals element `states` **map** (`{ hover: { css } }`) warns `REFRACT_W_DEPRECATED`, naming the list to write instead.
- The `pressed` state warns `REFRACT_W_DEPRECATED`: write `aria-pressed` (recipe states, `has`, utilities `states`).
- `toDTCG(theme, { includeModel: true })` is the new name for `includeRecipes` (it stores the whole Model); `includeRecipes` still works and is marked `@deprecated`.
- `PropertyOverride` is exported; the `PropertyResponsiveOverride` alias is marked for removal. The CSS adapter uses the new name.
