---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
"@theme-registry/refract-mcp": patch
---

Right-to-left support, rem font sizes, and prefixed globals variants. **This patch changes emitted output, and it's the last one that does:** every later patch leaves an unchanged theme's output byte-identical (this moves the line drawn in 0.1.61 by one release).

- **Layout writes logical pairs (output change).** The container writes `margin-inline: auto` and `padding-inline` instead of the left and right longhands; the `paddingX` / `marginX` verbs write `padding-inline` / `margin-inline`, and `paddingY` / `marginY` write `padding-block` / `margin-block`. Both sides always had the same value, so pages look the same in either direction; now they're also right in vertical writing modes.
- **`text-align` utilities gain `start` and `end` (new classes).** A theme with layout utilities gets `…-text-align-start` / `…-text-align-end` next to `left` / `center` / `right` / `justify`.
- **An `rtl` / `ltr` state.** In recipe `states` and utility `states`: `{ state: "rtl", css: { transform: "scaleX(-1)" } }` → `.x:dir(rtl)`, written before every other state. CSS, SCSS and styled-components.
- **Logical border sides.** A borders recipe's `side` takes `start` / `end` (`border-inline-start-*`, flipping in RTL) and `inline` / `block` (both edges of an axis).
- **Font sizes are rem by default (output change).** `typography.fontSize` writes `1rem` where it wrote `16px` (÷ the `baseFontSize` option, 16), so text follows the reader's browser font size. Keep px with `fontSize: { unit: "px" }`. Other lengths stay px.
- **`typography.fontSize.unit` is honoured.** It was read as a scale setting and ignored for output; `"px"` / `"rem"` now choose the unit. A `units: { "typography.fontSize": … }` build option still wins over it.
- **Globals element variants are prefixed classes (output change).** `globals.elements.a.variants.subtle` writes `a.dt-subtle` (your prefix) instead of `a.subtle`, like every other class since 0.1.61; change `class="subtle"` to `class="dt-subtle"` in markup. CSS, SCSS and styled-components.
- **DTCG profile: a rem type-scale base reads back.** A generated font-size scale written with a rem base no longer comes back as `NaN` steps.
- Docs: a Right-to-left page on refract.style; the compound-variant matcher is off the roadmap (name each combination as a variant).
