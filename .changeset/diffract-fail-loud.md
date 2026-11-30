---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
---

Fail loud on input that built silently wrong, from building Diffract on 0.1.21.

- Layout: a `columns` / `container` knob, a grid / stack `gap` or a layout recipe verb that names a
  missing spacing / gutters / sizes step now throws (`REFRACT_E_VALIDATION`) instead of emitting
  `var(layout.gutters.lg)`. A knob left unset defaults to `0` when its scale isn't declared (it was a
  dangling `var()`, and an undefined variable in SCSS).
- `effects.radius` / `borderWidth` / `outline` (and their spellings) throw `REFRACT_E_PROPERTY` with a
  pointer to `borders` instead of building a unitless token.
- A colour modifier written as a bare key on a variant or mode (`hover: { adjust: {…} }`) throws
  `REFRACT_E_VARIANT` instead of coming out equal to the base. The docs example is fixed to
  `modifiers: [{ adjust }]`.
- A derivation on an aliased palette from another palette's step (`ink: { base: { ref }, variants:
  { "6": { ref: "colors.neutral.900", modifiers: [{ alpha: 6 }] } } }`) now builds, and a full path to
  the property's own step (`ref: "colors.neutral.900"` on `neutral`) means the same as `"900"`. The
  remaining error names the real cause instead of `base "undefined"`.
- CSS modes: `[data-theme="dark"]` now matches any element, the OS dark block steps aside for
  `data-theme="light"`, and a `[data-theme="light"]` block restores the base values, so light islands
  and a manual light toggle work on a dark OS.
- Types: `RawTheme` accepts `{ ref }` aliases (property, `base`, variant, mode, responsive `base`) in
  every subsystem, and a recipe variant delta's `states`, `responsive` and `null` sentinel.
