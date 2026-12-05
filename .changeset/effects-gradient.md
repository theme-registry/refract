---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
---

New `effects.gradient` token: linear, radial or conic gradients whose stops name colour tokens, so a
gradient follows the palette, `override()` and dark mode.

```ts
effects: {
  gradient: {
    angle: 90,
    stops: [{ color: "colors.amber.100", at: 0 }, { color: "colors.blue.700", at: 100 }],
    variants: { vertical: { angle: 180 }, glow: { type: "radial", shape: "circle", position: [30, 20] } },
  },
  recipes: { bg: { hero: { backgroundImage: "glow" } } },
}
// --t-effects-gradient: linear-gradient(90deg, var(--t-colors-amber-100) 0%, var(--t-colors-blue-700) 100%);
```

- A variant, responsive entry or mode is a delta on its source: fields merge, `stops` replaces the
  list, switching `type` keeps only the stops. An array is a layered value, first on top.
- A stop names a colour token or `"transparent"`. A literal colour, a stop naming no token, a field
  the type doesn't take, or positions that go down fail the build.
- Effects recipes take `backgroundImage` (→ `gradient`); a component `css` uses
  `ref("effects.gradient.<name>")`.
- CSS writes a `:root` variable over the colour variables; SCSS a `$variable` over the colour
  `$variables`; styled-components a string in the theme object, composed again in a mode where a stop
  colour changes; JSON the structure.
- DTCG: exported as a `gradient` token (stops only); the profile keeps the type and geometry in its
  extension; `refract import` reads DTCG gradients whose stops alias colour tokens (a literal stop is
  reported in `unmapped`).
