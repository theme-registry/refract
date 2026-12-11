---
"@theme-registry/refract": patch
---

Catch token paths written where they're read as CSS, check recipe values in `defineTheme`, and make `defineTheme` the default.

- **`REFRACT_W_LITERAL_PATH`.** A token path left as a bare string where CSS is expected (`css: { color: "colors.ink" }` in a component, a globals element declaration, their states and variants) is emitted as literal CSS, which the browser drops. The build now warns and names the fix, `ref("colors.ink")`. Output is unchanged.
- **`defineTheme` checks more.** The same bare path fails in `tsc` with `Write ref("colors.ink")`. Subsystem recipe values are checked against the tokens they read: `fontSize: "xxl"`, `paddingX: "huge"` and `background: "brand.nope"` fail naming the missing token. A colour value that names no palette (`"white"`) is still CSS.
- **`defineTheme` is the default.** `refract create` (and `create-refract-theme`) write `export const raw = defineTheme({ … })`; the quickstarts and READMEs use it. `satisfies RawTheme` still works and checks the shape only.
- **`refract create` takes any colour as its seed:** `oklch()`, `hsl()` and CSS keywords, not only hex and `rgb()`.
- **Docs: modes or variants.** For independent axes such as size × tone, use modes (one class, `data-size` + `data-tone`), not a variant per pair. A new "Modes or variants?" section compares them.
