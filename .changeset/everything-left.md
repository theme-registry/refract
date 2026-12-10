---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-json": patch
"@theme-registry/refract-styled-components": patch
---

Everything left from the coverage page and the engine backlog:

- **SCSS token modes.** A token a mode changes is now a CSS custom property, `$df-colors-fill: var(--df-colors-fill);`,
  with its `:root` and mode blocks next to the `$variables`, written with the CSS adapter's selectors (OS
  preference, restore blocks, `modePrefix`). Other tokens stay plain Sass values; `inline` bakes base values as
  before. The SCSS adapter now depends on `@theme-registry/refract-css`.
- **`components` emit `base`.** CSS and SCSS `components` emits take `base: "base.css"` for the globals, in
  `<layer>.base` with a layer: baked when inline, `var()`s plus their variables otherwise. Without it, unchanged.
- **OS dark × a non-theme mode.** With the OS in dark and no `data-theme`, a moded subtree
  (`[data-palette="pastel"]`) now keeps the dark value of every variable it re-declares; scoped children too.
- **styled-components: a third and a fourth nesting level** (dark → light → dark → light) resolve like theme.css.
- **A breakpoint's dotted `ref`** links to that token (`var(--df-colors-other)`), not to a variant of the same name.
- **A top-level `{ ref }` next to `variants` or `modes`** now fails, naming the `base: { ref }` form, instead of
  dropping them silently.
- **A variant inherits the property's extras.** A written variant without its own `text` gets
  `<prop>.<variant>.text` as an alias of `<prop>.text` (it follows modes); generated steps and alias variants
  don't. A palette `text` may be a `{ ref }` (types too).
- **Mode nesting order.** `modes: { nesting: ["theme", "palette", "hue", "tone"] }` lists the modes outer → inner.
  The CSS then combines modes only in that order, two deep (`:where(O) M, M:where(O)`), placed so an inner mode
  on the same element wins, and follows dependencies through each outer mode's own values. Markup in that
  order gets exact values (checked in Chrome against an oracle). A palette mode next to theme, hue and tone:
  911 → 592 kB, a scoped brand file 442 → 50 kB. Without `nesting`, output is unchanged (ADR 0006).
- **`resolveToken` follows the adapter's `colorFormat`** (hex / oklch with the CSS adapter), with a
  `{ format: "rgb" | "hex" | "oklch" }` override. Adapters may set `colorFormat` on their bound surface.
- **A config can import from a parent folder** (`import { raw } from "../theme.raw.ts"`): each compiled copy is
  imported from where it really sits.
- **A colour mode's `modifiers` on an aliased base** derive from the alias's target instead of crashing.
