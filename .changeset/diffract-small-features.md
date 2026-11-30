---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
---

Small features asked for by Diffract.

- `typography.fontSize.steps` — an ordered step list anchored on `md`
  (`["xs", …, "4xl", "5xl", "6xl"]`), so display sizes past `4xl` stay derived from `base` + `ratio`.
  An unknown `ratio`, or `steps` without one, now throws instead of silently producing no scale.
- A `fixed` container with a numeric `maxWidth` caps its stepped widths (`maxWidth: 1280` never
  steps wider than 1280px). A size name or CSS length on `fixed` throws and points at `fluid`.
- State names `aria-<name>=<value>` for the ARIA token values (`aria-current=page`,
  `aria-sort=ascending`, `aria-checked=mixed`, `aria-expanded=false`, …) → `[aria-current="page"]`,
  and `read-only` → `:read-only`. Unknown values still fail the build.
- `@keyframes` names are theme-prefixed (`@keyframes dt-spin`), so two themes on one page don't
  collide. **Output change:** CSS written by hand against the bare name (`animation-name: spin`) must
  use the prefixed one, or name it from a component `css` with `ref("animation.keyframes.spin")`,
  which now lowers to the emitted name.
