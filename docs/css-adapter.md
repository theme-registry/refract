# The CSS adapter

`createCssAdapter(options?)` renders a Theme to a plain-CSS stylesheet: a set of `:root`
custom-property blocks plus the recipe class rules that reference them.

```ts
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";

const theme = createTheme(raw, { adapter: createCssAdapter({ prefix: "acme" }) });
theme.css; // the full stylesheet
```

Every option is optional. The adapter has just **two naming knobs** — one for variables,
one for classes — plus value/delivery knobs.

## Options

| Option | Type | Default | Affects |
| --- | --- | --- | --- |
| `prefix` | `string` | `"dt"` | Every **variable** name (`--<prefix>-…`); also the default for `classPrefix`. |
| `classPrefix` | `string` | `prefix` | Every **class** name — recipe classes *and* container-query context classes. |
| `inline` | `boolean` | `false` | Bakes resolved values into rules and drops the `:root` variable blocks. |
| `colorFormat` | `"rgb" \| "hex" \| "oklch"` | `"rgb"` | Output syntax for **palette colour** variables. |
| `layer` | `string \| boolean \| { name, order? }` | `—` | Wrap every emitted file in one cascade `@layer` (`true` → `refract`, or a name; a dotted name nests) for deterministic precedence below unlayered app CSS. `order` also writes `@layer <order>;` first. Off = byte-identical. |
| `reducedMotion` | `boolean` | `false` | Append a `@media (prefers-reduced-motion: reduce)` block that neutralizes animation/transitions: in the single file, the split styles file, or the subsystem `animation` styles file. Not with the `components` emit mode. |
| `forcedColors` | `boolean` | `false` | Append a `@media (forced-colors: active)` block for Windows High Contrast, derived from the recipes: a transparent 1px outline inset by 1px for a rule that paints a background with no border or outline, and a transparent outline as wide as the ring for a focus rule whose ring is a box-shadow. Outside the layer, in every file that holds recipe rules (each `components` file its own); globals and utility classes are left alone. |
| `naming` | `NamingOverrides` | `—` | Swap how variable/class names are generated (`{ variableName?, className? }`). Collision-checked — two addresses mapping to one name throw. |
| `modePrefix` | `string` | — | A prefix for every mode attribute: `"df"` → `[data-df-tone="danger"]`, `[data-df-theme="dark"]`. Give every adapter of a theme the same one. See [Modes](authoring.md#modes). |

Subsystems (colors/typography/layout/…) are **not** configured with separate options —
they are namespaced by the token path, so a variable name is always
`--<prefix>-<subsystem>-<group>-<variant>` and a recipe class is always
`.<classPrefix>-<subsystem>-<group>-<variant>`.

---

## `prefix` — variable names (and the MFE story)

`prefix` sets the identifier segment on every CSS variable, and is the default for
`classPrefix`, so on its own it rebrands the whole output:

```ts
createCssAdapter({ prefix: "acme" });
```

```css
:root { --acme-layout-spacing: 16px; }
.acme-layout-container-full { gap: var(--acme-layout-spacing); }
```

### Micro-frontend isolation

Two independently-built bundles on the same page must not share variable names, or their
`--*` custom properties collide and clobber each other. Give each build a distinct `prefix`:

```ts
// App A
createCssAdapter();                      // → --dt-*   / .dt-*
// App B
createCssAdapter({ prefix: "checkout" }); // → --checkout-* / .checkout-*
```

Because a variable's first segment **is** the prefix by construction, choosing the prefix
is the whole isolation mechanism — there's no separate "scope" concept.

## `classPrefix` — class names

By default classes inherit `prefix`. Set `classPrefix` only when you want the class names
to differ from the variable names:

```ts
createCssAdapter({ prefix: "acme", classPrefix: "ui" });
```

```css
:root { --acme-layout-spacing: 16px; }        /* variables → prefix */
.ui-layout-container-full { gap: var(--acme-layout-spacing); }  /* classes → classPrefix */
```

This one prefix covers **every** class the adapter emits, including the container-query
context utility classes:

```css
.ui-cq-card { container-type: inline-size; container-name: card; }
```

There is no per-family class-prefix override — one knob, applied uniformly.

---

## `inline` — bake values, drop variables

By default the adapter emits `var(--…)` references plus the `:root` blocks that define them.
`inline: true` resolves each reference to its concrete value, bakes it into the declaration,
and omits the variable blocks entirely.

```css
/* default */
:root { --dt-colors-primary: #4dabf7; }
.dt-colors-solid-primary { background: var(--dt-colors-primary); }

/* inline: true */
.dt-colors-solid-primary { background: #4dabf7; }
```

Use the default for runtime theming (swap a `:root` var and everything updates). Use `inline`
for a self-contained stylesheet with no custom-property indirection — e.g. shipping one
component's CSS in isolation, or a consumer that can't rely on CSS variables.

> `inline` bakes values, leaving no variables file — so it cannot be combined with the
> multi-file emit modes that exist to produce a separate variables file (the adapter throws
> if you try). Note the `components` emit mode has its **own** `inline` control (default
> `true`) configured on the emit plan; the global `inline` option here does not drive it.

## Length value units — moved to core

Declaration-value length units are **no longer a CSS-adapter option**. They are format-neutral, so
they live on `createTheme` / the build config (`units` + `baseFontSize`, §21) and every target emits
the same units:

```ts
createTheme(raw, { adapter: createCssAdapter(), units: { default: "rem" }, baseFontSize: 16 });
// spacing 16 → "1rem"  (value ÷ baseFontSize)
```

`units` is a token-path role map (`units.default`, `units["<subsystem>"]`,
`units["<subsystem>.<property>"]`, most-specific wins). This is **not** the unit for
media/container-query thresholds — those live in the theme's `media` config (which also supports `em`).

## `colorFormat` — palette colour output

Choose how palette colour values are written into the emitted `:root` variables — the base,
`text`, variants, responsive overrides, and appearance modes. The colour is identical across
formats; this is presentation only, so nothing else about the output changes.

```ts
createCssAdapter();                          // → --dt-colors-primary: rgb(77, 171, 247);
createCssAdapter({ colorFormat: "hex" });    // → --dt-colors-primary: #4dabf7;   (#rrggbbaa with alpha)
createCssAdapter({ colorFormat: "oklch" });  // → --dt-colors-primary: oklch(71.8% 0.1422 246.06);
```

The Model always stores the canonical `rgb()` form; `hex` / `oklch` re-serialize that same
colour at emit time (the `oklch()` reflects the 8-bit-quantized value, not the pre-quantization
synthesis float — the `rgb()` **is** the canonical colour). `oklch` unlocks the browser's native
OKLCH interpolation for anything that reads these variables. Colours typed **literally** into a
recipe declaration pass through as authored; `colorFormat` applies to the synthesized palette
tokens. `inline` mode inherits the chosen format automatically. Other adapters (SCSS / JSON /
styled-components) and DTCG export are unaffected.

---

## `layer` — deterministic precedence

refract emits low, even specificity — recipes are single classes, globals are zero-specificity
`:where()` — and relies on **source order** at equal specificity. That's easy to override, but
source order depends on where the stylesheet loads. To make precedence independent of load order,
wrap the output in a cascade `@layer`:

```ts
createCssAdapter({ layer: true });              // → @layer refract { … }
createCssAdapter({ layer: "diffract" });        // custom layer name
createCssAdapter({ layer: "vendor.diffract" }); // nested in the app's `vendor` layer
```

Layered rules always lose to **unlayered** CSS, so your app styles (authored unlayered, or in a
later-declared layer) win by default — the recommended way to compose refract with an existing
stylesheet or a utility framework. It's **off by default** (output is byte-identical unless you opt in).

**Every emitted file is wrapped in the same layer** — the split `variables.css` and `styles.css`, each
subsystem file, each `components` file. Blocks with one layer name merge across files, so several
files behave exactly like one. The files share no property (one defines custom properties, the other
reads them), so they can load in either order.

**Who declares the layer order.** CSS fixes a layer's position at the *first* statement that names it,
for the whole page. So a published theme package should only wrap its files and leave the order to the
app, which writes it once in its entry CSS, before any import:

```css
/* the app has no layers: nothing to do — unlayered app CSS already wins */

/* the app has its own layers */
@layer reset, diffract, app;

/* Tailwind v4: the theme above Tailwind's base, below its utilities */
@layer theme, base, diffract, components, utilities;
@import "tailwindcss";
@import "@diffract/css/variables.css";
@import "@diffract/css/styles.css";
```

A theme built for one app, whose team owns every layer on the page, can write the order itself:
`layer: { name: "theme", order: ["reset", "theme", "app"] }` puts `@layer reset, theme, app;` first in
every file (any of them may load first). The order must include the theme's layer.

**With utility classes** (a `utilities` block in the raw theme), the layer splits in two: the theme in
`<layer>.components`, the utilities in `<layer>.utilities`, and every file opens with
`@layer diffract.components, diffract.utilities;`. A utility then beats any component rule with no
`!important`. (A rule written straight in `diffract` would beat both sublayers, which is why the theme
moves into one.) The app's own order (`@layer reset, diffract, app;`) still works as written.

`reducedMotion` goes outside the layer, in the file with the animations: the single file, the split
styles file, or the subsystem `animation` styles file. The `components` emit mode has no such file, so
it fails there: add the reduce block in your app instead.

`forcedColors` also goes outside the layer, so it follows every layered rule. It goes in every file
with recipe rules: the single file, the split styles file, each subsystem styles file and each
`components` file, which holds only its own components' fixes.

---

## See also

- [Authoring a theme](./authoring.md) — the raw theme surface and `createTheme`.
- [Extending with adapters](./extending.md) — the adapter contract and how the CSS adapter
  is built (worked reference).
