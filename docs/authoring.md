# Authoring a theme

> The full documentation, with live examples, is at **[refract.style](https://refract.style)**; this file is the same guide in one Markdown page.

The user guide: how to author a raw theme, pick and configure an adapter, consume the
built theme at runtime, and emit it to disk at build time. For writing your own subsystem
or adapter, see **[extending.md](extending.md)**.

- [Quickstart — a minimal theme](#quickstart--a-minimal-theme)
- [The raw theme](#the-raw-theme)
- [Property values](#property-values-literals-refs-overrides)
- [Recipes and states](#recipes-and-states)
- [Modes](#modes)
- [Composition — the `components` subsystem](#composition--the-components-subsystem)
- [Choosing an adapter](#choosing-an-adapter)
- [The runtime theme](#the-runtime-theme)
- [Deriving child themes with `override`](#deriving-child-themes-with-override)
- [Build to disk](#build-to-disk)
- [`emit` modes](#emit-modes)
- [DTCG interop](#dtcg-interop)

## Quickstart — a minimal theme

You don't need most of what's below to start. A complete theme is a palette, a recipe, and a
component — five lines of substance:

```ts
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";

const theme = createTheme({
  colors: {
    brand: { base: "#4c6ef5", text: "#ffffff" },                       // + auto light/dark steps
    recipes: { solid: { brand: { background: "brand", color: "brand.text" } } },
  },
  components: { recipes: { buttons: { primary: { colors: "solid.brand" } } } },
}, { adapter: createCssAdapter() });

// `theme.css` → the stylesheet to ship;
// `theme.getClass("components", "buttons", "primary")` → the class to put on your <button>.
```

That's the whole pattern: **properties** (`brand`) → **recipes** (`solid.brand`) → **components**
(`buttons.primary`) → an **adapter** renders it. Everything past this point is optional depth —
reach for it when you need it, using the [subsystem cheat-sheet](#subsystem-cheat-sheet) to see
which axis solves which problem.

## The raw theme

A raw theme is `breakpoints` plus one key per **subsystem**. Every key is optional. Wrap it in
`defineTheme` for autocomplete, shape checks and token-path checks in `tsc`
([Checking paths](#checking-paths-when-you-type-them)); `satisfies RawTheme` checks the shape only:

```ts
import { defineTheme } from "@theme-registry/refract";

const raw = defineTheme({
  breakpoints: { xs: 0, sm: 576, md: 768, lg: 1024, xl: 1440 },

  colors:     { /* palettes + recipes */ },
  typography: { /* type properties + recipes */ },
  effects:    { /* radius/shadow/… + recipes */ },
  layout:     { /* spacing + structural generators + recipes */ },
  components: { /* composition recipes only */ },
});
```

`breakpoints` is a `name → min-width (px)` map. Every responsive override elsewhere
references these names, so define them first. A `0`-width base (`xs: 0`) is allowed.

Each subsystem carries **properties** (the tokens) and an optional nested **`recipes`**
block (reusable rule-sets).

### Subsystem cheat-sheet

The pattern is uniform — properties → recipes — but each subsystem has a couple of things worth
knowing up front, so you look them up rather than memorize them:

| Subsystem | Properties | Synthesizes? | Notes / exceptions |
| --- | --- | --- | --- |
| `colors` | palettes | **yes** — OKLCH tonal steps (`light`/`dark`/…) + numeric ladders | input: hex / `[r,g,b]` / `oklch()` / `hsl()` / keyword |
| `typography` | `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`, text props | **yes** — modular type scale | — |
| `layout` | `spacing`, `gutters`, `sizes`, `aspectRatio` | **yes** — spacing/size scale ramps | **closed** (fixed keys); structural generators `columns`/`grids`/`stacks`/`container` |
| `effects` | `shadow`, `gradient`, `transitions`, `opacity`, `zIndex`, `blur` | **yes** — `ratio`/`step` scales on numeric properties | recipe keys differ from token keys (`boxShadow`→`shadow`, `backgroundImage`→`gradient`, `transition`→`transitions`); `blur`→`filter` |
| `borders` | `width`, `style`, `offset`, `radius` | **yes** — `ratio`/`step` scales (`radius`, `width`, `offset`) | stroke geometry; `color` is a value-level `colors.*` ref |
| `animation` | `duration`, `easing`, `delay` | **yes** — `ratio`/`step` scales (`duration`, `delay`) | + `keyframes` (emitted theme-prefixed: `@keyframes dt-spin`; a component `css` can name one with `ref("animation.keyframes.spin")`); `reducedMotion` is a CSS-adapter option |
| `components` | *(none)* | n/a | **closed**, recipes-only — composes the others' recipes, owns no tokens |
| `globals` | *(none)* | n/a | mints **no classes** — a `preset` + themed bare-element rules (`a`, `h1`, …) |

Two subsystems are **closed** (fixed authoring keys): `layout` and `components`. `layout` is the
only closed subsystem that owns property tokens; `components` is recipes-only.

## Property values (literals, refs, overrides)

A property is either a bare value or a full object with `base`, `variants`, and
`responsive`:

```ts
colors: {
  success: "#40c057",                        // bare literal — one token, no variants
  brand: {
    base: "#4c6ef5",
    text: "#ffffff",
    variants: { light: "#91a7ff", dark: "#3b5bdb" },   // brand.light, brand.dark
  },
}
```

A variant you write gets the property's extras: `brand.light.text` is an alias of `brand.text` (so it
follows its modes) unless the variant sets its own `text` (a derived one too: `{ modifiers: [{ darken: 10 }],
text: "#eee" }`). Generated steps and alias variants don't. A `text`, or any other extra (`subtle`), may
itself be an alias: `text: { ref: "colors.ink" }`.

**References.** Inside a recipe, a value that names another token is emitted as a
reference (in CSS, `var(--…)`), not inlined — so overriding the source cascades for free:

```ts
recipes: {
  solid: { brand: { background: "brand", color: "brand.text" } },
  //                             ^ ref to colors.brand   ^ ref to colors.brand.text
}
```

### Literals vs references

One rule governs every value you author, split by context:

- **Composition fields** — a recipe's cross-subsystem fields (`colors: "solid.brand"`) and a
  colour recipe's declaration fields (`background: "brand"`) — **compose tokens**, so a bare
  string there is always a **token reference**.
- **The `css` block** (and `globals` element declarations) — **raw CSS**, so a bare string
  there is a **literal** value (`display: "flex"` just works). Mark the occasional token with
  the **`ref()`** helper (TS/JS) or the JSON-safe **`{ ref: "…" }`** object.
- **Numbers** are always literals.

```ts
import { ref } from "@theme-registry/refract";

css: {
  display: "flex",                    // literal (raw CSS)
  gap: 8,                             // literal (number)
  color: ref("colors.brand.text"),   // reference → var(--…)
}
// theme.raw.json — the object form needs no import:
//   "color": { "ref": "colors.brand.text" }
```

A `ref()` at a token that doesn't exist fails loud at build time; a bare literal is never
validated. (The two contexts are deliberate: name a token where you're composing tokens,
write a value where you're writing CSS.)

### Checking paths when you type them

`tsc` can catch a mistyped path before the build does. There are two ways; use either or
both.

**`defineTheme`**: wrap the theme literal instead of writing `satisfies RawTheme`. Every `ref("…")` and
`{ ref: "…" }` that starts with a subsystem name must be a path the theme has, and every component
composition field (`colors: "solid.primary"`) must name a recipe the theme defines. A wrong one fails on
its own line:

```ts
import { defineTheme, ref } from "@theme-registry/refract";

export const raw = defineTheme({
  colors: { brand: "#3366ff" },
  components: { recipes: { button: { primary: { css: { color: ref("colors.brnd") } } } } },
  //  error: Type '{ ref: "colors.brnd"; }' is not assignable to type '{ ref: "Unknown token path \"colors.brnd\""; }'.
});
```

The paths are worked out from the literal, generated ones included (tones, steps, harmonies, scale
steps, `text` and other extras, keyframes). Where the build decides at run time, the type accepts a
little more than the build does, never less, so the build stays the final check. A path that is only
a `string` (computed, passed in) isn't checked.

It also checks:

- **Subsystem recipe values.** `background: "brand.nope"` in a colour recipe, `fontSize: "xxl"` in a
  typography recipe, `paddingX: "huge"` in a layout recipe: each fails naming the token it reads
  (`Unknown typography token "typography.fontSize.xxl"`). A colour value that names no palette
  (`"white"`, `"transparent"`) is CSS and passes.
- **Token paths left bare where CSS is expected.** In a component's `css` / `vars` and a globals
  element, a bare string is literal CSS, so `color: "colors.ink"` emits `color: colors.ink;`. The type
  fails it with `Write ref("colors.ink")`, and the build warns `REFRACT_W_LITERAL_PATH`.

**Generated paths**: set `types` in `theme.config` and `refract build` writes the theme's paths into a
`.d.ts`. Include it in your `tsconfig`, and `ref()` then accepts only those paths, anywhere in the
project, with completion in the editor. It's exact, but rebuild after adding a token. One `types` file
per project: two themes' files would add up.

```ts
export default defineConfig({ raw, types: "src/theme-paths.d.ts", targets: [/* … */] });
```

**Aliases.** As a property value, a variant, a mode value or a responsive `base`, a `{ ref }` with no
`modifiers` makes the value an alias: it *is* that token.

```ts
colors: {
  accent: { base: "#e64980", modes: [{ mode: "dark", base: "#f783ac" }] },
  highlight: { ref: "colors.accent" },              // the whole property
  link: {
    base: { ref: "colors.accent" },
    variants: { hover: { ref: "colors.accent.dark" }, visited: { ref: "hover" } }, // bare name = same property
    modes: [{ mode: "dark", ref: "colors.accent.light" }],
  },
},
borders: { radius: { base: 6, variants: { card: { ref: "layout.spacing.md" } } } }, // across subsystems
```

- The CSS adapter writes a live link, `--dt-colors-highlight: var(--dt-colors-accent);`, so the alias
  follows its target through modes, breakpoints and `override()`. SCSS and styled-components write
  the target's value (styled-components per mode); `toDTCG` writes a DTCG alias.
- `theme.tokens` keeps the link and the resolved value: `{ ref: "colors.accent", value: "rgb(230, 73, 128)" }`.
- An alias must point at an existing token of the same kind (colour, length, duration, number, text);
  every bad alias is reported at once. A loop throws `REFRACT_E_CYCLE`.
- A variant or a mode is an alias or a literal: `{ ref: "colors.teal", base: "#f00" }` fails with
  `REFRACT_E_VALIDATION`.
- An aliased property generates nothing of its own: `tones`, `steps`, `harmony`, a type `ratio` or a
  layout `ratio`/`step` on it is an error. Use the target's variants instead.
- With `modifiers`, `{ ref }` is a colour derivation, as before.

**Colour input.** Author a colour as a hex string (`"#4c6ef5"`), an `[r, g, b]` tuple, or any CSS
colour — `oklch(…)`, `hsl(…)` / `hsla(…)`, `rgb(…)` / `rgba(…)`, or a named keyword
(`"rebeccapurple"`). All normalize to the canonical form and derive in OKLCH. Only a `var(--…)` is
rejected — it can't be tonally derived at build time; borrow it as an [external token](#extending-a-published-theme--external-tokens) instead.

**Synthesized color steps.** Colours synthesize in **OKLCH** (a perceptual space), so equal
lightness moves look even and one lightness reads the same across hues. A palette with `base`
(and optionally seed `variants`) auto-derives named steps `light` / `lighter` / `dark` /
`darker`. Tune or replace them:

```ts
brand:   { base: "#4c6ef5", lightenBy: 12, darkenBy: 15 },          // tune the named pair (OKLCH ΔL points)
accent:  { base: "#e64980", steps: [100,200,300,400,500,600,700,800,900] }, // absolute-L ladder: L = (1000 − label)/10
neutral: { base: "#868e96", variants: { hover: { modifiers: [{ adjust: { l: 45, c: 0.8 } }] } } }, // one-shot OKLCH placement
danger:  { base: "#e03131", harmony: "complement" },               // auto hue-rotated relatives
imported: { base: "#24348f", tones: false, variants: { hover: "#2f44a8" } }, // no generated tones at all
```

A derived variant always goes through `modifiers` — a bare `{ adjust: … }` is rejected
(`REFRACT_E_VARIANT`). An authored numeric step can be re-placed the same way and still re-derives
from the seed, which is how a palette gets a chroma curve:
`accent: { base: "#e64980", steps: [50, 100, …], variants: { "50": { modifiers: [{ adjust: { l: 95, c: 0.28 } }] } } }`.

`tones: false` turns off both the named set and `steps`, so the property carries only its base and
the variants you write. A DTCG import sets it, so an imported palette comes out exactly as designed.

Numeric `steps` are an **absolute-lightness ladder** — each label sits at `L = (1000 − label)/10`
(`500`→L50, `900`→L10), so the same label reads at the same lightness in every palette (the exact
authored colour stays at the unnumbered token). The fixed range wastes the dark end (`800`, `900`
and `950` all read near-black), so a theme can set its own range once for every palette:

```ts
colors: {
  lightness: [98, 12],   // label 0 → L98, label 1000 → L12, linear between: 900 → L20.6, 950 → L16.3
  neutral: { base: "#868e96", steps: [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] },
}
```

`[hi, lo]` with `0 ≤ lo < hi ≤ 100`; unset keeps today's mapping, byte-identical. It's theme-wide, never
per palette, so the same label still has the same lightness everywhere. `0` / `1000` stay pure white /
black, an authored step (or `adjust: { l }`) still wins, and child themes inherit the range (a child
may set its own). The DTCG profile carries it. Named steps stay relative, compounding
`lightenBy` / `darkenBy` as OKLCH ΔL points (default 10). Derived steps are stored as
**derivations** (`{ ref, fn, arg }`), not baked values, so an `override` of the base re-derives
them automatically.

**Responsive / variant / target overrides.** A `responsive[]` list re-values a property
per breakpoint. Each entry names a `breakpoint` (+ optional `query: "min" | "max"` and
`orientation`) and one of:

- plain new value(s) → override the base at that breakpoint;
- `variant: X` → reassign the base to reference variant `X` at that breakpoint;
- `target: X, …` → override *variant `X`'s* value(s) at that breakpoint.

```ts
danger: {
  base: "#fa5252", variants: { dark: "#e03131", light: "#ffc9c9" },
  responsive: [
    { breakpoint: "xl", query: "min", base: "#f03e3e" },                  // deepen base on wide screens
    { breakpoint: "sm", query: "max", target: "dark", base: "#c92a2a" },  // scope the dark step on phones
    { breakpoint: "md", query: "min", variant: "light", orientation: "landscape" }, // ref light in landscape
  ],
}
```

**Modular type scale.** `fontSize` can compute a scale from a ratio; author-declared
variants seed / override computed steps:

```ts
fontSize: {
  base: 16, ratio: "major-third", precision: 2, baseFontSize: 16, unit: "rem",
  variants: { "4xl": 56 },   // an explicit step that overrides the computed value
}
```

Font sizes are written in `rem` by default (`16` → `1rem`, divided by the
`baseFontSize` option), so text follows the reader's browser font size. `unit: "px"` keeps px; a
`units: { "typography.fontSize": … }` option on `createTheme` wins over `unit`.

The default steps are `xs`…`4xl` (`md` = `base`). `steps` names your own ladder, in order, anchored
on `md`: `steps: ["xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"]` adds two display
sizes that still follow `base` and `ratio` (step = `base × ratio^(position − position of md)`).
An unknown `ratio`, or `steps` without one, fails the build.

**Gradients.** `effects.gradient` is a structured value like `effects.shadow`: each stop names a
colour token, so the gradient follows the palette, `override()` and dark mode on its own. The
top-level fields are the base gradient; named gradients are `variants`.

```ts
effects: {
  gradient: {
    angle: 90,                                   // linear (the default type), left to right
    stops: [{ color: "colors.amber.100", at: 0 }, { color: "colors.orange.300", at: 35 }, { color: "colors.blue.700", at: 100 }],
    variants: {
      vertical: { angle: 180 },                  // a delta: keeps the stops
      glow: { type: "radial", shape: "circle", position: [30, 20] },
      wheel: { type: "conic", angle: 45 },
      fade: { stops: [{ color: "colors.surface" }, { color: "transparent" }] },
      layered: [{ type: "radial", stops: [/* … */] }, { stops: [/* … */] }],   // layers, first on top
    },
    responsive: [{ breakpoint: "md", target: "vertical", angle: 135 }],
  },
  recipes: { bg: { hero: { backgroundImage: "glow" } } },   // or ref("effects.gradient.glow") in a css
}
// --t-effects-gradient: linear-gradient(90deg, var(--t-colors-amber-100) 0%, var(--t-colors-orange-300) 35%, var(--t-colors-blue-700) 100%);
```

- **`type`** — `"linear"` (default), `"radial"` or `"conic"`. Linear takes `angle` (degrees, default
  `180`, top to bottom); radial takes `shape` (`"ellipse"` default, or `"circle"`) and `position`
  (`[x, y]` in %, default centre); conic takes `angle` (where it starts) and `position`. A field the
  type doesn't take fails the build.
- **`stops`** — two or more `{ color, at? }`. `color` is a colour token path, or `"transparent"`; a
  literal colour fails (make it a colour token). Translucency lives on the colour: point at an
  `alpha` variant (`colors.surface.a40`). `at` is a percentage; leave it out to let CSS spread the
  stops. Positions can't go down; two stops at the same `at` draw a hard edge. A stop that names
  no token fails the build.
- **A variant, responsive entry or mode is a delta** on its source (the base, or the variant a
  `target` names): fields merge one by one, `stops` replaces the whole list, and switching `type`
  keeps only the stops. An array is a whole layered value. With no top-level gradient the base is
  `"none"`.
- **Adapters** — CSS: a `:root` variable over the colour variables. SCSS: a `$variable` over the
  colour `$variables` (inline bakes the colours). styled-components: a string in the theme object,
  composed again for a mode where a stop colour changes. JSON: the structure, stop colours as token
  paths. DTCG: a `gradient` token (stops only; the type and geometry ride in the profile extension).

## Recipes and states

Recipes come in three tiers: a **recipe group** (`solid`) is a family; a **recipe**
(`brand`) is a named bundle of refs + `css` that resolves to a class; a **variant** (see
below) is an optional modifier delta layered on that recipe. A recipe is a `prop → value`
map; values may be refs to that subsystem's tokens or literal passthroughs. Add **states**
(validated against the adapter's known set) and `responsive[]` overrides:

```ts
colors: {
  recipes: {
    solid: {
      brand: {
        background: "brand",
        color: "brand.text",
        states: {
          hover:    { background: "brand.dark" },
          disabled: { background: "brand.lighter", color: "brand.dark" },
        },
        responsive: [
          { breakpoint: "md", query: "min", state: "hover", background: "brand.darker" }, // :hover inside @media
          { breakpoint: "lg", query: "min", target: "brand", background: "brand.dark" },   // self-scoped swap
        ],
      },
    },
  },
}
```

States and responsive entries flatten into one ordered `overrides` list internally; the
adapter renders each as the right selector (`:hover`, `:disabled`, …) optionally wrapped
in `@media`. Unknown state names throw at build time.

A state entry in the list form can carry four keys, each answering one question:

| Key | Answers | Example | CSS adapter |
| --- | --- | --- | --- |
| `state` | What is this element? | `state: "hover"` | `.x:hover` |
| `has` | What does it contain? (components) | `has: "checked"` | `.x:has(:checked)` |
| `within` | Whose element is it? (components) | `within: "root"` | `.root:hover .x` |
| `target` | Which variant of this recipe? | `target: "big"` | `.x-big:hover` |

An entry needs `state`, `has` or both (`{ state: "hover", has: "checked" }` → `.x:hover:has(:checked)`).
`has` and `within` only exist in the list form. The older `{ hover: {…} }` map form still builds but is deprecated
(`REFRACT_W_DEPRECATED`, removed at 1.0): write the list.

**State names.** A state is something the element *is*. The CSS, SCSS and styled-components adapters
accept these forms, and an unknown name fails the build (so a typo never becomes a silent selector):

- `rtl` / `ltr` → `:dir(rtl)` / `:dir(ltr)`: the element's text direction, inherited from any
  ancestor's `dir` attribute or the page. Written before every other state, so `hover` still wins. Flip an
  icon with `{ state: "rtl", css: { transform: "scaleX(-1)" } }`;
- a CSS state from this list, emitted in this order (later wins at equal specificity):
  `link`, `visited`, `hover`, `focus`, `focus-visible`, `focus-within`, `active`, `checked`,
  `indeterminate`, `open` (→ `[open]`, for `<details>` and `<dialog>`), `placeholder-shown`, `read-only`,
  `disabled` (→ `:is(:disabled, [disabled])`, so a control inside a `<fieldset disabled>` matches too),
  `placeholder` (→ `::placeholder`, the input's placeholder text); each renders as its pseudo-class;
- `aria-<name>` for a WAI-ARIA state: `aria-selected`, `aria-expanded`, `aria-invalid`,
  `aria-checked`, `aria-current`, `aria-busy`, `aria-hidden`, `aria-readonly`, `aria-required`,
  `aria-disabled`, `aria-pressed` → `[aria-<name>="true"]`. They sort among the CSS states
  (`aria-selected` after `indeterminate`, `aria-disabled` just before `disabled`);
- `aria-<name>=<value>` for an ARIA token value → `[aria-<name>="<value>"]`: `aria-current=page`
  (also `step`, `location`, `date`, `time`), `aria-sort=ascending` (also `descending`, `other`,
  `none`), `aria-checked=mixed`, `aria-pressed=mixed`, `aria-invalid=grammar` / `spelling`, and
  `=true` / `=false` on every state above (`aria-expanded=false`). Each sorts right after its
  `aria-<name>`; `read-only` (→ `:read-only`) sorts just before `aria-readonly`;
- `data-<name>` or `data-<name>=<value>` for a component library's own state attribute →
  `[data-<name>]` / `[data-<name>="<value>"]`: `data-state=open`, `data-highlighted`. The name is
  lowercase; they sort after every other state.

**A calmer form for reduced motion.** `motion-reduce` (and `motion-safe`) aren't states of the element
but of the reader's settings, written inside `@media (prefers-reduced-motion: reduce)` (`no-preference`),
after the element's states: a spinner slows down instead of stopping.

```ts
spinner: { root: { css: { animation: "…", animationDuration: "0.8s" },
  states: [{ state: "motion-reduce", css: { animationDuration: "2.4s" } }] } }
```

With the CSS adapter's `reducedMotion` (a blanket rule that stops every animation with `!important`), a
recipe's `motion-reduce` declarations are written `!important` too, so its own form wins; everything
without one is still stopped. CSS, SCSS and styled-components write it; JSON carries `env: "motion-reduce"`.

`pressed`, an alias of `aria-pressed`, is deprecated (`REFRACT_W_DEPRECATED`, removed at 1.0): write `aria-pressed`.

**`has` — what the element contains** (components). `has` is a condition, not a state: it styles a
wrapper from a control inside it, such as a label from its checkbox or a field box from its input.
It takes a state name (`has: "checked"`, or the long form `has: { state: "checked" }`) and renders
`:has(<that state's selector>)`. It sorts right after its state (`checked`, then `has: "checked"`).
`has` takes Refract names, never CSS selectors: a class belongs to the adapter (its prefix and naming),
and Refract checks the name. `has: { recipe }` (contains another recipe's element) is not supported yet.

```ts
components: { recipes: { field: {
  box: {
    css: { borderColor: ref("colors.line") },
    states: [
      { has: "focus-visible", css: { boxShadow: ref("effects.shadow.focus") } },
      { has: "aria-invalid", css: { borderColor: ref("colors.danger") } },
    ],
  },
} } }
// .t-components-field-box:has(:focus-visible) { box-shadow: var(--t-effects-shadow-focus); }
// .t-components-field-box:has([aria-invalid="true"]) { border-color: var(--t-colors-danger); }
```

**`within` — a part follows its component** (components, every adapter). A component is usually
several recipes in one group (`root`, `box`, `tick`, `label`, …). With `within: "<recipe>"`, the
entry's `state` / `has` belongs to that sibling recipe, not to the part itself:

```ts
components: { recipes: { checkbox: {
  root: { css: { display: "inline-flex" }, variants: { compact: { css: { gap: "4px" } } } },
  tick: {
    css: { opacity: "0" },
    states: [
      { has: "checked", within: "root", css: { opacity: "1" } }, // checkbox ticked
      { state: "hover", within: "root", css: { color: ref("colors.primary") } },
    ],
  },
} } }
// .t-components-checkbox-root:has(:checked) .t-components-checkbox-tick { opacity: 1; }
// .t-components-checkbox-root-compact:has(:checked) .t-components-checkbox-tick { opacity: 1; }
// .t-components-checkbox-root:hover .t-components-checkbox-tick { color: var(--t-colors-primary); }
// .t-components-checkbox-root-compact:hover .t-components-checkbox-tick { color: var(--t-colors-primary); }
```

- `within` must name a recipe of the same component, or the build fails.
- **Another component.** Leaving your component takes the full form, `within:
  "components:<component>.<recipe>"`, so a part can follow a component it sits inside without being
  one of its recipes:

  ```ts
  star: { icon: { css: { width: "16px" }, states: [
    { state: "hover", within: "components:rating.root", css: { color: ref("colors.warning") } },
    { within: "components:rating.root.lg", css: { width: "24px" } },
  ] } }
  // .t-components-rating-root:hover .t-components-star-icon,
  // .t-components-rating-root-lg:hover .t-components-star-icon { color: var(--t-colors-warning); }
  // .t-components-rating-root-lg .t-components-star-icon { width: 24px; }
  ```

  Only `components:` is accepted (other subsystems' recipes don't hold parts). An unknown component
  or recipe fails the build with the other validation errors. The reference stays in the full form
  in the Model and the JSON output; the root's variants are added when the CSS is written (each
  variant rule-set carries `variantOf`), so a child theme that adds a variant to `rating` is covered.
- **Following the root's variant.** `within: "<recipe>.<variant>"` names one variant of the root. An
  entry with `within` needs no `state` or `has` of its own: the part then follows that variant
  whenever it's set.

  ```ts
  badge: {
    root: { variants: { sm: { css: { padding: "2px" } }, lg: { css: { padding: "8px" } } } },
    icon: {
      css: { width: "16px" },
      states: [
        { within: "root.sm", css: { width: "12px" } },
        { within: "root.lg", css: { width: "20px" } },
      ],
    },
  }
  // .t-components-badge-root-sm .t-components-badge-icon { width: 12px; }
  // .t-components-badge-root-lg .t-components-badge-icon { width: 20px; }
  ```
- A variant is a full sibling class, so `within: "root"` writes the rule for the root and for each of
  its variants (`root`, `root-compact`); `within: "root.compact"` writes it for that variant only. The part's own variants inherit the entry; with `target`, it
  applies to that one variant only (`.root:hover .tick-big`).
- The rules come after the parts' own states, in the state order above.
- **Every output writes the same selectors.** The CSS adapter writes them as rules (in the per-part
  file with the `components` emit mode: `list-title.css` holds `.list-item:hover .list-title`, and needs
  no other file as long as the markup has the class). SCSS nests them under the part with the parent
  selector:

  ```scss
  .df-components-list-title {
    font-weight: 500;
    .df-components-list-item:hover &,
    .df-components-list-item-compact:hover & { color: $df-colors-accent; }
  }
  ```

  styled-components nests them the same way inside the recipe's `css`. The parent is found by
  **Refract's class name**, so the parent element must carry it: the adapter exports `classNames`
  (typed, `as const`) whenever a recipe uses `within`:

  ```ts
  import { classNames, recipes } from "./theme";
  const Item  = styled.li.attrs({ className: classNames.components.list.item })`${recipes.components.list.item}`;
  const Title = styled.span`${recipes.components.list.title}`; // follows Item's hover
  ```

  The runtime theme has the same `classNames`. A dark value in a `within` rule gets its own block, with
  the theme attribute above the parent (`[data-theme="dark"] .list-item:hover &`).

The JSON adapter keeps any state name as a data key.

### Pseudo-elements — styling a part of the element

A component recipe item and a globals element can carry a **`pseudo`** block next to `states`: one
entry per pseudo-element, each holding that pseudo-element's style plus its own `states` and
`responsive`. Everything about one pseudo-element sits in one place, and `states` keeps meaning states.

```ts
components: { recipes: {
  field: {
    input: {
      css: { color: ref("colors.text") },
      states: [{ state: "focus-visible", css: { outline: "2px solid" } }],
      pseudo: {
        placeholder: {
          css: { color: ref("colors.text.placeholder") },
          states: [{ state: "disabled", css: { opacity: "0.5" } }],
        },
      },
    },
  },
  checkbox: {
    root: { css: { display: "inline-flex" } },
    box: {
      pseudo: {
        before: {
          css: { content: '""', position: "absolute", inset: "3px", opacity: "0" },
          states: [{ has: "checked", within: "root", css: { opacity: "1" } }],
        },
      },
    },
  },
} },
globals: { elements: {
  input: { pseudo: { placeholder: { color: ref("colors.text.placeholder") } } }, // flat, like the element
} },
// .t-components-field-input::placeholder { color: var(--t-colors-text-placeholder); }
// .t-components-field-input:is(:disabled, [disabled])::placeholder { opacity: 0.5; }
// .t-components-checkbox-box::before { content: ""; position: absolute; inset: 3px; opacity: 0; }
// .t-components-checkbox-root:has(:checked) .t-components-checkbox-box::before { opacity: 1; }
// input::placeholder { color: var(--t-colors-text-placeholder); }
```

- **A block has the shape of the item it sits on**: a component's `css` delta, or a globals element's
  flat declarations, plus `states` / `responsive`.
- **Conditions describe the element, not the pseudo-element.** Inside a block, `state`, `has`,
  `within` and `target` mean what they mean on the item; the pseudo-element is written last
  (`.x-big:hover::before`, `.root:hover .x::after`).
- **One level deep.** No `variants` and no `pseudo` inside a block. A recipe variant carries its own
  `pseudo` delta instead, merged by pseudo-element name (the usual rules inside: `css` shallow,
  `states` by name, `responsive` concatenated); `pseudo: { after: null }` drops an inherited block.
  A globals element variant's block is a delta on `a.dt-subtle::after`.
- **`before` / `after` need `content`** in the block's own style — the browser draws nothing without
  it. Use `content: '""'` for a decorative box. (A globals variant's block is exempt: the element's
  own block carries it.)
- **Order:** a recipe's pseudo rules come after its own state rules, one pseudo-element at a time in
  the order written: its style, then its states in the state order above.
- Container-query entries aren't supported inside a block yet.
- Only component recipes and globals elements take `pseudo`; on other subsystems' recipes it's an
  unknown property (`REFRACT_E_RECIPE_PROPERTY`).

**Names.** `pseudo` takes Refract names, never CSS selectors, and an unknown name fails the build
(`REFRACT_E_PSEUDO`, as do a missing `content` and `variants` / `pseudo` inside a block):

| Name | CSS |
| --- | --- |
| `before`, `after` | `::before`, `::after` |
| `placeholder` | `::placeholder` |
| `selection` | `::selection` |
| `marker` | `::marker` |
| `first-line`, `first-letter` | `::first-line`, `::first-letter` |
| `backdrop` | `::backdrop` |
| `file-selector-button` | `::file-selector-button` |
| `range-thumb` | `::-webkit-slider-thumb` and `::-moz-range-thumb` |
| `range-track` | `::-webkit-slider-runnable-track` and `::-moz-range-track` |

A vendor family is written as **separate rules** with the same declarations: a browser drops a whole
rule if any selector in its group is unknown to it, so a comma-grouped rule would work nowhere.

The CSS, SCSS and styled-components adapters render every name (SCSS / styled-components nest
`&::placeholder`, and a `within` rule's pseudo-element after the `&`). The JSON adapter keeps
any name as data (`{ pseudo: "placeholder", … }` on the override). The DTCG profile carries `pseudo`
blocks on recipes and globals elements.

### Variants — modifiers on a recipe

A recipe may carry an optional **`variants`** map of modifier deltas — DRY siblings that
share a base. Each variant desugars to a flat sibling recipe named `<recipe>-<variant>`
(`primary` + `sm` → `primary-sm`); the bare recipe still emits too. Opt-in and additive: a
recipe with no `variants` key is byte-identical to before. Works on **every** subsystem's
recipes (colors, typography, effects, borders, layout, components).

```ts
buttons: {
  primary: {                     // the recipe — its own props ARE the base
    colors: "solid.primary", typography: "button.large", borders: "box.default",
    css: { gap: "8px" },
    variants: {                  // modifiers on THIS recipe
      sm:      { typography: "button.small", css: { gap: "6px" } },
      flat:    { borders: null },  // ← `null` drops the inherited ref (see below)
    },
  },
}
// emits: buttons.primary, buttons.primary-sm, buttons.primary-flat
```

A variant delta merges onto the recipe's base field-by-field: a **ref/scalar** prop replaces
(delta wins); **`css`** shallow-merges by property; **`states`** merge by state name (a shared
state's `css` merges per property too, so a variant can change one declaration of `hover` and keep the rest); **`responsive[]`** concatenates (delta appended). A prop
set to **`null`** is the removal sentinel — it drops an inherited ref (`borders: null`).
`null`, *not* `"none"`: `"none"` stays a real value (`border: none`, effects `"none"`, the
`radius.none` variant). A desugared `<recipe>-<variant>` that collides with an existing
sibling recipe throws at build time.

#### Modes or variants?

| | Variant | Mode |
| --- | --- | --- |
| Use it for | a different kind of thing: `primary`, `outline`, `link` | an axis every kind has: size, tone, density, brand |
| In the markup | its own class (`…-button-outline`) | an attribute on the same class (`data-size="sm"`) |
| Two at once | variants don't nest; a variant per pair repeats what it shares | combine freely; a pair that needs more is `mode: ["size.sm", "tone.ghost"]` |
| Reaches | the element with the class | tokens: the subtree (nearest attribute wins); recipe rules: the element |

**Several axes at once (size × tone): use modes, not a variant per pair.** Colours that react to a
`tone` mode and recipe rules that react to a `size` mode give every combination from one class and two
attributes: `<button class="dt-components-button-base" data-tone="danger" data-size="sm">`. Nothing is
duplicated, and a new tone or size is one entry, not a row of variants. A pair that needs something
special gets a combination entry, `{ mode: ["size.sm", "tone.ghost"], css: { … } }`. See
[Recipes react to a mode](#recipes-react-to-a-mode). Variants stay for differences that aren't an
axis (`primary`, `outline`).

```ts
colors: { fill: { base: "#3366ff", modes: [{ mode: "tone.danger", base: "#e03131" }, { mode: "tone.ghost", base: "#ffffff" }] } },
components: { recipes: { button: { base: {
  css: { background: ref("colors.fill"), padding: "8px 16px" },
  states: [
    { mode: "size.sm", css: { padding: "4px 8px" } },
    { mode: "size.lg", css: { padding: "12px 24px" } },
    { mode: ["size.sm", "tone.ghost"], css: { padding: "4px" } },
  ],
} } } },
```

The axis is flat (variants don't nest), matching token variants. A responsive `variant:` /
`target:` on a recipe references a **sibling recipe** in the group — and because variants
desugar *into* group members, `target: "primary.sm"` resolves against the same pool. This is
the same pattern properties already use, where a `variants` map and a `responsive.variant` /
`target` coexist cleanly — one scope up.

**Naming a variant in a reference.** Every reference to a recipe uses a dot between levels, the
same as a token path (`colors.brand.dark`), and is read relative to where it's written:

| Reference | Recipe | Its variant |
| --- | --- | --- |
| A composition field | `colors: "solid.primary"` | `colors: "solid.primary.sm"` |
| A responsive `variant:` / `target:` | `variant: "primary"` | `variant: "primary.sm"` |
| A state's `within` | `within: "root"` | `within: "root.sm"` |
| Another component's, in `within` | `within: "components:rating.root"` | `within: "components:rating.root.lg"` |

Leaving your scope takes the full `subsystem:` form; only `within` does that today. The emitted class keeps the dash (`.t-colors-solid-primary-sm`), and the dash form
(`"solid.primary-sm"`) is still accepted in a reference.

**Layout structural generators.** Beyond `spacing`/`gutters`, layout has four generators
that also produce rule-sets:

```ts
layout: {
  columns: { size: 12, gap: "compact", inset: "sm" },             // .df-columns grid + df-span-N / df-md-N child classes
  grids:   { cards: { templateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "xl" } },
  stacks:  { toolbar: { direction: "row", gap: "sm", responsive: [{ breakpoint: "sm", query: "max", direction: "column" }] } },
  container: { base: "fixed", inset: "lg", variants: { fluid: { base: "fluid", maxWidth: 1600 } } },
}
```

**Columns.** `columns` writes one grid class for the parent and prefixed classes for its children,
scoped under it. The parent sets up the grid (one track per column, the `gap`, the inset as
`padding-inline`); every direct child takes the full row by default; `df-span-N` / `df-offset-N`
apply at every width and `df-<bp>-N` / `df-<bp>-offset-N` from each breakpoint up:

```html
<div class="df-columns">
  <header>…</header>                       <!-- full row -->
  <main  class="df-md-8">…</main>          <!-- full row, 8 of 12 from md -->
  <aside class="df-md-4">…</aside>
  <div class="df-span-6 df-lg-4 df-lg-offset-2">…</div>
</div>
```
```css
.df-columns { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr));
              column-gap: var(--df-layout-columns-gap-x); row-gap: var(--df-layout-columns-gap-y);
              padding-inline: var(--df-layout-columns-inset); }
:where(.df-columns > *) { grid-column-end: span 12; }   /* zero specificity: any class of yours wins */
.df-columns > .df-span-8 { grid-column-end: span 8; }
@media (min-width: 768px) { .df-columns > .df-md-8 { grid-column-end: span 8; } }
```

`gap` takes a `gutters` step (unlike a grid's or stack's `gap`, which takes a `spacing` step): a
string sets both directions, `{ x, y }` each (`x` between columns, `y` between rows), and a side you
leave out isn't written: `gap: { y: "compact" }` is a row gap only. The older `gutter: "compact"` still
builds with the same output (the column gap only, `--…-columns-gutter`), with a `REFRACT_W_DEPRECATED`
warning; it's removed at 1.0. `gap` and `gutter` together fail.

To switch the row gap on a subtree (none, double), give the row gap its own `gutters` step and a
mode on that step; the column gap follows the mode where the attribute is set:

```ts
gutters: { base: "16px", variants: { lg: "24px", rows: { base: "24px" } },
           modes: [{ mode: "rows.none", target: "rows", base: "0" }, { mode: "rows.double", target: "rows", base: "48px" }] },
columns: { size: 12, gap: { x: "lg", y: "rows" } },   // <div class="df-columns" data-rows="none">
```

Only the parent carries the theme prefix (`<prefix>-columns`, renamable with a `naming.className`
override, `kind: "columns"`); the child classes are short because every rule is scoped `> .md-8` under
it, so two themes can't clash and nothing outside the grid is touched. Offsets run `0`…`size − 1`
(`md-offset-0` resets a smaller breakpoint's offset). A breakpoint at width 0 adds no classes (the base
ones already apply), and a breakpoint can't be named `span` or `offset`. A breakpoint that starts
with a digit (`2xl`) gives classes like `2xl-6`: the markup writes `class="2xl-6"`, and the selector
escapes the digit (`.df-columns > .\32 xl-6`), as CSS requires. The child classes are in
`theme.classes.layout.columns` (`grid` → `df-columns`, `md-8` → `md-8`). styled-components nests them
in the `recipes.layout.columns.grid` block (`& > .md-8`).

A `fixed` container steps its `max-width` through the breakpoints; `maxWidth` caps the steps — a
number (px: `maxWidth: 1280` never steps wider than 1280px) or a breakpoint name (stop at that
breakpoint's width). A size name or CSS length belongs to a `fluid` container and fails on `fixed`.

**Synthesized scales.** `spacing`, `gutters` and `sizes` can generate their variant
ramp from a `base` + a curve — the same pattern as colours' tonal steps and typography's
modular scale — instead of hand-listing every rung. Opt-in and additive: no curve key ⇒
byte-identical to a hand-listed scale. Declare exactly one curve (both is an error):

```ts
// geometric — `ratio`; `steps` is an ordered name array, index = exponent (base × ratio^index)
spacing: { base: 8, ratio: 1.5, steps: ["xs", "sm", "md", "lg", "xl"] }
//   → xs 8 · sm 12 · md 18 · lg 27 · xl 40.5

// linear — `step`; `steps` is a name→multiplier map (step × multiplier)
spacing: { base: 4, step: 4, steps: { xs: 1, sm: 2, md: 3, lg: 4, xl: 6 } }
//   → xs 4 · sm 8 · md 12 · lg 16 · xl 24

// `steps` optional — default ladder xs sm md lg xl 2xl 3xl 4xl. Precision fixed at 4 decimals.
```

Each rung is stored as a **derived** `Ref` (`fn: "scaleStep"`, like colours — not a frozen
literal), so `override()` of the `base` re-synthesizes the whole ramp. A hand-authored
`variants` entry wins over the generated rung of the same name; the forced `none` stays on
`spacing`/`gutters` (not `sizes`); a pinned `%` (`full: "100%"`) has no magnitude, so it is
only ever an authored variant. A `responsive` entry carrying a `ratio`/`step` regenerates
the whole named scale at that breakpoint (`{ breakpoint: "sm", query: "max", ratio: 1 }`
flattens every step to the base on mobile). Rule of thumb: linear grid for spacing,
geometric ramp for sizes.

**The same scales on borders, effects and animation.** Any numeric property there takes a `ratio`
or a `step` the same way, so radii, border widths, opacities, z-index layers and durations come
from one line each:

```ts
borders:   { radius: { base: 2, ratio: 2, steps: ["sm", "md", "lg", "xl"] },      // 2 4 8 16 px
             width:  { base: 1, step: 1, steps: { thin: 1, thick: 2, heavy: 4 } } },
effects:   { opacity: { base: 1, step: 0.2, steps: { faint: 1, muted: 3, strong: 4 } },  // .2 .6 .8
             zIndex:  { base: 0, step: 100, steps: { dropdown: 10, modal: 14, toast: 16 } } },
animation: { duration: { base: 150, ratio: 1.5, steps: ["fast", "normal", "slow"] } },  // 150 225 337.5 ms
```

A recipe or a `ref()` reads a step like any variant (`radius: "lg"`, `ref("animation.duration.slow")`).
A `ratio` needs a number `base` (`2`, not `"2px"`). Shadows, gradients and transitions are structured
values and don't take a scale.

### Which variant or mode do I reach for?

Several mechanisms share the words "variant" and "mode." They do different jobs — pick by intent:

| I want to… | Reach for | Shape | Result |
| --- | --- | --- | --- |
| add a sibling **token** (a lighter brand) | **property `variants`** | `brand: { variants: { light: "#…" } }` | a new token `colors.brand.light` |
| add a **modifier** to a recipe (a small button) | **recipe `variants`** | `primary: { variants: { sm: {…} } }` | a class `.…-primary-sm` |
| **swap** which recipe applies at a breakpoint | responsive **`variant:`** | `responsive: [{ breakpoint:"lg", variant:"subtle" }]` | adopt a sibling recipe ≥ lg |
| flip a token for **dark mode** | **`modes`** | `surface: { base: "#fff", modes: [{ mode: "dark", base: "#…" }] }` | `@media`/`[data-theme]` redeclaration |
| switch tokens or recipes by an **attribute** (`data-tone`, `data-size`) | **`modes`** / recipe **`mode`** | `{ mode: "tone.danger", ref: "…" }` | see [Modes](#modes) |
| build a whole **child theme** (white-label) | **`override()`** / config **`parent`** | `theme.override({ … })` | a separate child `Theme` |
| borrow a token from a **parent** theme | **`external`** | `brand: { external: "colors.brand" }` | `var(--…)`, not redefined |

The two that overlap most are `modes` (a value flips *in place* under a media/attribute query) and
`override()` (a *new theme object* with re-derived tokens and identical class names). Reach for
`modes` for light/dark on one theme; `override()` when you want a distinct theme to swap at runtime.

## Modes

A **mode** is a named switch with a few values, set by an attribute in the markup:
`data-tone="danger"`, `data-size="sm"`. Tokens and recipes can react to it. Light/dark is the
built-in mode, called `theme`; every other mode works the same way, under its own name.

A mode value is written `"<mode>.<value>"`. The theme mode's values may be written bare: `"dark"` and
`"theme.dark"` mean the same thing.

### Tokens react to a mode

A property's `modes` list takes any mode, not only dark:

```ts
colors: {
  danger: { base: "#c92a2a", modes: [{ mode: "dark", base: "#ffa8a8" }] },
  fill:   { base: "#4c6ef5", modes: [{ mode: "tone.danger", ref: "colors.danger" }] },
}
```

```css
:root { --dt-colors-fill: rgb(76, 110, 245); }
[data-tone="default"] { --dt-colors-fill: rgb(76, 110, 245); }
[data-tone="danger"]  { --dt-colors-fill: var(--dt-colors-danger); }
```

- **A token reacts to one mode:** `theme` or one other, never both. When a toned value
  must also follow dark, point it at a token that has the dark value, as `fill` does above. The
  `ref` follows `danger` into dark mode, with no extra rule. The same split works for a brand: put the
  `brand` mode on the palette steps (`accent.400`) and keep dark on the role tokens that point at them
  (`solid` → `accent.400` in light, `accent.300` in dark). Each mode block re-declares the variables
  that read what it changes, so a `data-brand` area re-points every role. A brand that changes many
  tokens adds a block per changed token; for a brand that lives outside the theme (a child package, a
  micro-frontend), a scoped child theme is planned.
- **The nearest attribute wins.** Token values are CSS variables, so a `data-tone="danger"` area
  inside another one works as you'd expect.
- **`default` returns an area to the base values.** `data-tone="default"` inside a danger area brings
  the base colours back. `default` is reserved for this; a mode can't have a value of that name.
- **Generated shades and modes.** Synthesized shades (`fill.light`, `fill.dark`, steps, harmonies) are
  derived from the base value once, so by default they keep their default-mode value in a mode that
  changes the base (`REFRACT_W_MODE_SHADE` warns where one is used). Set `shadesFollowModes: true` (a
  `createTheme` option, or in `theme.config`) and each is recomputed from the mode's base, the same way it
  was generated; a shade the mode sets itself (`target`) wins. That becomes the default at 1.0. To set
  one shade by hand, give it its own entry with `target`.
- `responsive` entries take a `mode` too, but only the token's own mode.

### Recipes react to a mode

A recipe's `states` entries take a `mode`, alone or with a `state`, a `has` or a pseudo-element:

```ts
components: {
  recipes: {
    step: {
      root: {
        css: { padding: "8px" },
        states: [
          { mode: "size.sm", css: { padding: "4px" } },
          { mode: "size.sm", state: "hover", css: { padding: "3px" } },
          { mode: ["size.sm", "density.compact"], css: { padding: "2px" } },
        ],
      },
    },
  },
}
```

```css
.dt-components-step-root { padding: 8px; }
.dt-components-step-root[data-size="sm"] { padding: 4px; }
.dt-components-step-root[data-density="compact"][data-size="sm"] { padding: 2px; }
.dt-components-step-root[data-size="sm"]:hover { padding: 3px; }
```

- **A recipe mode rule applies on the element itself:** `<div class="…" data-size="sm">`. Unlike a
  token, it doesn't reach into the subtree.
- **A list is a combination:** all of its values must apply. It may hold one value per mode.
- **The theme mode isn't a recipe condition.** Dark lives in the tokens the recipe reads.
- **States and modes:** an ARIA state (`aria-selected`, `aria-expanded`, `aria-pressed`, …) is a `state`, not a mode.
  A mode named like one gets a warning.

### A component part fixes a mode

Some parts always use one mode value, whatever the component around them uses: a calendar header is
Tone Neutral × Size SM. `modes` on the item fixes them for the part and its subtree, as if its
element carried `data-tone="neutral" data-size="sm"`, without that markup:

```ts
calendar: {
  root:   { colors: "surface.base", css: { display: "grid" } },
  header: { modes: { tone: "neutral", size: "sm" }, css: { display: "flex" } },
}
```

```css
[data-tone="neutral"], .dt-components-calendar-header { --dt-colors-tone: var(--dt-colors-neutral); }
[data-size="sm"],      .dt-components-calendar-header { --dt-layout-spacing: 4px; /* … */ }
```

- **The tokens re-value, recipe conditions don't:** the part gets exactly what the attribute gives
  its tokens (breakpoint values and tokens built from them included), and a `data-*` attribute deeper
  inside overrides it as usual. A recipe `mode` condition still reads the attribute on its element.
- **Checked:** non-theme modes only (a theme island is set in markup), the value must be known to the
  `modes` registry, and some token must react to it.
- **Adapters:** CSS adds the part's class to the mode's blocks; styled-components writes the mode's
  variables first in the part's styles; JSON keeps `fixedModes` on the rule-set; SCSS has no token
  modes and ignores it.

### Declaring modes

A theme needs no declaration: modes are known by use. The optional top-level `modes` registry catches
typos:

```ts
modes: ["dark", "light", "hc"],                          // a list: the theme mode's values
modes: { theme: ["dark", "light"], tone: ["danger"] },   // a map: every mode; anything else fails
```

A map closes the set: once you write one, list **every** mode the theme uses (`tone`, `hue`, …), or
each one left out fails as an unknown mode. A list only checks the theme mode's values.

Mode names are lowercase letters, digits and hyphens (they become attribute names); `theme` is
reserved for the theme mode, and `nesting` for the key below.

**Nesting order.** A token that reads another (`fill: { ref: "colors.accent" }`) is re-declared under
every mode that changes what it reads, combined with the values other modes give it. With no order,
every mode can sit around every other, and with several modes the combinations add up (a palette mode on
every step next to theme, hue and tone: hundreds of blocks). If your markup always nests modes the same
way, list them outer → inner:

```ts
modes: { nesting: ["theme", "palette", "hue", "tone"] },   // alone: other modes still declared by use
```

Then modes combine only outer around inner, two deep (`:where([data-theme="dark"]) [data-palette="pastel"]`),
and markup in that order gets exact values; a mode set inside a later one (`tone` around `palette`)
isn't promised. Several modes on one element are fine. A mode the list leaves out ranks innermost.
The theme on the root (the OS preference, or `data-theme` on `<html>`) is around every mode whatever the
order, so a mode listed before `theme` still gets dark on a dark OS when it's set on a wrapper.
styled-components' `<GlobalStyle />` follows the same order: a mode listed before `theme` keeps its
values under a `data-theme` set inside it.

**Dark written once: `colorScheme: "light-dark"`.** By default every colour the theme mode changes is
written again for dark: in an OS-preference block, in the `[data-theme="dark"]` block, and for each
variable that reads it. The CSS and SCSS adapters' `colorScheme: "light-dark"` writes each such colour
once, with both values, and lets the browser pick:

```css
:root { color-scheme: light dark; --df-colors-accent: light-dark(var(--df-colors-violet), rgb(177, 151, 252)); }
:root[data-theme="dark"], [data-theme="dark"] { color-scheme: dark; }
:root[data-theme="light"], [data-theme="light"] { color-scheme: light; }
```

The OS preference and a `data-theme` on any element choose the value where it's used, so a dark section
inside a tone or a palette is right whatever the nesting order, and variables that read a colour need no
dark copy (Diffract's variables: 118 → 79 kB raw). The theme mode must be exactly `light` and `dark`;
other modes stay attribute blocks. `color-scheme` also gives form controls and scrollbars their dark
look. Support: Chrome and Edge 123, Firefox 120, Safari 17.5 (Baseline 2024). With `inline` the values
are baked and the theme switch is gone, as without it. styled-components keeps its `scheme` option.

### Warnings

Some problems aren't errors. They land in `theme.warnings` (and `refract build` prints them):

| Code | When |
| --- | --- |
| `REFRACT_W_MODE_OVERLAP` | two recipe modes set the same property and no combination entry says which wins |
| `REFRACT_W_MODE_NEAR_DUPLICATE` | two mode names or values differ by a typo (`compact` / `compcat`) |
| `REFRACT_W_MODE_ARIA` | a mode named like an ARIA state; use a `state` |
| `REFRACT_W_DEPRECATED` | an authored form that still builds but goes at 1.0 (`layout.columns.gutter` → `gap: { x }`; a recipe `states` map → the list; the `pressed` state → `aria-pressed`) |
| `REFRACT_W_UNKNOWN_KEY` | a key nothing reads (`stats` for `states`, `{ compounds }` at the top level, `colr` on a globals element), with the closest known key; a colour recipe value that names no palette and no CSS colour (`background: "brnad"`), with the palette it probably meant; or a breakpoint that isn't a number. Fails at 1.0. Maps of names you choose (tokens, variants, recipes) aren't checked |
| `REFRACT_W_MODE_SHADE` | a generated shade (`colors.accent.dark`, a step) is used, and a mode changes its colour's base but not the shade, which keeps its default-mode value there; from 1.0 it follows the mode. Fix now with `shadesFollowModes: true`, or a mode entry `target`ing the shade |
| `REFRACT_W_LITERAL_PATH` | a token path written as a bare string where CSS is expected (`css: { color: "colors.ink" }`, a globals element): it is emitted as literal CSS, which the browser drops. Write `ref("colors.ink")`; `defineTheme` also fails it in `tsc` |
| `REFRACT_W_UTILITY_UNKNOWN` | a build's `content` file uses a name that looks like a utility class but isn't one (a typo, or a token the theme lacks); only in the build's `warnings`, one per file |

### Attributes and adapters

Every adapter writes `data-<mode>="<value>"`. If that clashes with other `data-` attributes, give
every adapter of the theme the same `modePrefix`: `"df"` → `data-df-tone`, and `data-df-theme` for
the theme mode.

| Adapter | Token modes | Recipe modes |
| --- | --- | --- |
| CSS | variable blocks per value, plus the `default` reset | attribute selectors |
| SCSS | — (`$variables` hold the base value, in every emit mode, the `components` partial included) | attribute selectors |
| styled-components | a toned token reads `var(--…, <base>)`; `<GlobalStyle />` sets the variables | nested `&[data-size="sm"]` blocks |
| JSON | a `modes` section: mode value → token path → value | a `mode` on each override |
| DTCG profile | one resolver modifier per mode (`"mode": "tone"` in its marker), one file per value | — |

The guide (`llms.txt`, `manifest.json`) lists each mode with its attribute, values and the recipes
that react to it; the preview has a toggle per mode; `audit` scores each mode's colours on their own
and against each theme value.

### Which rule wins

Rules on one class are written in a fixed order; at equal specificity the later one wins. You can't
reorder them. To pick a different winner, write a more specific entry, such as a combination.

| Order | Rules | Example |
| --- | --- | --- |
| 1 | base declarations | `.step` |
| 2 | breakpoint and container rules | `@media (min-width: 768px) { .step }` |
| 3 | mode rules (one mode before a combination) | `.step[data-size="sm"]` |
| 4 | state rules, in the canonical state order (`hover` → `focus` → … → `disabled`) | `.step:hover` |
| 5 | mode + state rules | `.step[data-size="sm"]:hover` |
| 6 | pseudo-element rules, with 1–5 repeated inside | `.step::before` |
| 7 | `within` rules (a condition on a sibling part) | `.root:hover .step` |

So **hover wins over a mode**: a small step still shows its hover. A variant (`.step-done`) comes
after its item and follows the same order. Each condition adds exactly one selector piece, so no rule
gains weight any other way.

## Composition — the `components` subsystem

`components` owns no properties. Its recipes **reference** other subsystems' recipes and
add an own `css` delta. The output is an option-C class list: the referenced classes plus
one delta class for the component's own declarations.

The `css` delta is **literal-first** — it's raw CSS. A bare **string** or **number** is a
literal value; a **token reference** uses the `ref()` helper (or the JSON-safe `{ ref: "…" }`
object). See [Literals vs references](#literals-vs-references) for the one rule that governs
this everywhere. A `ref()` at an unknown token path fails loud at build time.

```ts
import { ref } from "@theme-registry/refract";

components: {
  recipes: {
    buttons: {
      primary: {
        colors: "solid.brand",        // reference another subsystem's recipe (composition field — always a ref)
        typography: "button.large",
        layout: "padding.button",
        effects: "surface.focusable",
        // own delta — raw CSS literals; mark the occasional token with ref():
        css: { color: ref("colors.brand.text"), cursor: "pointer", border: "none", display: "inline-flex" },
        states: { hover: { css: { transform: "translateY(-1px)" } } }, // own state, wins on conflict
      },
    },
  },
}
```

### Component variables and composite values

A value that several states change, or that several parts read, goes in **`vars`**: variables local to
the component. `local("<name>")` reads one, in `css` or in another `vars` value:

```ts
import { join, local, ref } from "@theme-registry/refract";

checkbox: {
  root: { css: { display: "inline-flex" } },
  mark: {
    vars: { on: ref("colors.accent"), line: ref("colors.border") },
    css: { borderColor: local("line") },
    states: [
      { has: "checked", within: "root", css: { background: local("on") } },
      { has: "aria-invalid", within: "root", vars: { on: ref("colors.danger") } },
    ],
  },
}
```

```css
.dt-components-checkbox-mark {
  --dt-components-checkbox-on: var(--dt-colors-accent);
  --dt-components-checkbox-line: var(--dt-colors-border);
  border-color: var(--dt-components-checkbox-line);
}
```

- **Scope:** every item of the same component (`checkbox`) shares the names; another component can't
  read them. They are CSS custom properties, so the reading element must be the one that sets the
  variable, or inside it. Refract checks the name, not the markup.
- **Checked:** each name needs a base value in some item's `vars`. Reading an unknown name, or setting
  one only in a state, is a build error. A variant changes the variables it names and keeps the rest.
- **Set from outside:** give the item a base value (`vars: { from: "0%" }`) and set
  `--dt-components-slider-from` in an inline style on that same element.

**`join(…)`** writes literals, `ref()`s and `local()`s one after the other, for a value that has a token
inside it. The tokens in it are checked like any other:

```ts
css: {
  marginInlineStart: join("calc(-1 * ", ref("borders.width.thin"), ")"),
  width: join("calc(", local("to"), " - ", local("from"), ")"),
}
```

Both have JSON forms, like `ref()`:

```json
{
  "vars": { "on": { "ref": "colors.accent" } },
  "css": {
    "background": { "local": "on" },
    "marginInlineStart": { "join": ["calc(-1 * ", { "ref": "borders.width.thin" }, ")"] }
  }
}
```

In a DTCG profile file a token is an alias, also inside `join`: `["calc(-1 * ", "{borders.width.thin}", ")"]`.
The JSON adapter lists `vars` by name on the rule-set and on each override, and keeps `local` and `join`
as data. `vars`, `local()` and `join()` are for components; `globals` and keyframes take literals and `ref()`.

At build time, the `components` **emit mode** can flatten each variant into one
self-contained rule (see [`emit` modes](#emit-modes)).

## Globals — themed element rules

The `globals` subsystem styles **bare element selectors** (`a`, `h1`, `code`, …) — the CSS
"global styles" layer. It has two parts:

- **`preset`** — the normalization base: `"preflight"` (opinionated, token-first strip),
  `"normalize"` (light cross-browser fixes), `"reset"` (aggressive classic reset), or
  `false` (none). `preflight` / `reset` also seed a default `h1`–`h6` → type-scale map. The
  preset renders at zero specificity (`:where(sel)`), so it never fights your styles, and its
  default headings **drop opportunistically** — a theme with no generated `fontSize` scale
  simply omits them. The key is `preset` (not `reset`) so `preset: "reset"` reads cleanly.
- **`elements`** — your themed element rules. Each selector maps to a recipe-item: flat
  declarations plus the `states` / `responsive` / `variants` axes. Leaves are **literal-first**,
  the same grammar as a component `css` delta (bare string / number → literal, `ref("…")` /
  `{ ref: "…" }` → token reference; see [Literals vs references](#literals-vs-references));
  cross-subsystem composition refs are **not** allowed — these are flat declarations bound to a
  selector. A `ref()` at an unknown token fails loud at build time.

```ts
import { ref } from "@theme-registry/refract";

globals: {
  preset: "preflight",
  elements: {
    a: {
      color: ref("colors.link"),                  // token ref → var(--…) / theme read
      textDecoration: "underline",                 // literal (raw CSS)
      states: { hover: { color: ref("colors.link.dark") } },
      responsive: [{ breakpoint: "md", query: "min", fontSize: ref("typography.fontSize.lg") }],
      variants: { subtle: { color: ref("colors.muted") } }, // a delta-only modifier
    },
  },
}
```

Element rules render at a **higher tier than the preset** but below your minted component
classes: the base is a bare `a { … }` (specificity `0,0,1`) — it beats the `:where()` reset
but loses to a recipe class. A **variant** is a delta-only modifier the adapter scopes to a
higher-specificity selector — the CSS adapter as a self-scoped class (`a.dt-subtle`), the
styled-components / SCSS adapters as a nested `&.dt-subtle` — so `<a class="dt-subtle">` wins over
the base. There is **no `modes` axis**: light/dark rides the *referenced token's* own modes,
so an `a` that refs `colors.link` flips automatically wherever that token defines a `dark` mode.

`h1`–`h6` you don't author keep the preset's default scale binding; author `elements.h1` and
your rule takes over (and can add states / responsive / variants like any element).

## Utility classes — generated from the tokens

A `utilities` block turns token scales into one-property classes: `df-utilities-padding-md`,
`df-utilities-background-accent`, `df-utilities-md-padding-lg`. Every value is the token's variable, so
modes and child themes change them with no extra rule. Refract owns the catalogue (which properties a
category covers, which scale it reads); the theme only chooses.

```ts
utilities: {
  spacing: { breakpoints: ["padding", "gap"], keywords: true }, // padding, margin, gap, inset/top/… ← layout.spacing; + auto
  colors: { exclude: ["chart"], states: ["hover", "focus-visible"] }, // background, text, border ← colors.*
  typography: { keywords: true }, // font-size, font-weight, line-height, letter-spacing, font-family; + text-transform, text-decoration, font-style, white-space
  borders: true,      // rounded ← borders.radius, border-width ← borders.width
  effects: true,      // shadow, opacity, z, blur, backdrop-blur ← effects.shadow / opacity / zIndex / blur
  motion: { keywords: true }, // transition ← effects.transitions; duration, ease, delay ← animation.*; + transition-none
  sizing: { keywords: true }, // w, h, min-/max- ← layout.sizes + layout.spacing; + full, screen, auto, 1-2 …
  aspect: true,       // aspect ← layout.aspectRatio
  layout: { breakpoints: ["display", "flex"] }, // keywords: display, position, overflow, flex, items, justify, self, text-align (start · end · left · center · right · justify), visibility, object-fit
  interaction: true,  // keywords: cursor, pointer-events, user-select
}
```

- **`true`** is every family and every token of the category, with no variants. Narrow with
  `families: [...]`, `include: [...]` / `exclude: [...]` (token paths under the scale: `"accent"` covers
  `accent` and `accent.hover`).
- **`families` as a map** gives a family its own list, narrowing after the category's: only the families
  it names are generated, and `false` leaves one out.

  ```ts
  colors: { families: { background: true, text: { include: ["ink", "muted", "accent"] }, border: { exclude: ["chart"] } } }
  layout: { families: { display: { include: ["flex", "grid", "hidden"] }, position: true } } // keyword names work too
  ```
- **`keywords: true`** adds fixed values next to the tokens: `auto` for margins and insets (`spacing`),
  `full` / `screen` / fractions (`sizing`), text-transform, text-decoration, font-style and white-space
  (`typography`), `transition-none` (`motion`). `layout` and `interaction` are keywords only.
- **Blur** classes set the whole `filter` / `backdrop-filter` (`filter: blur(var(--df-effects-blur-sm))`),
  so two filter classes on one element don't combine: the later one wins. **Motion** classes set
  `transition`, or one of its parts; the CSS adapter's `reducedMotion` block neutralises them like every
  other transition.
- **`states`** adds a class per state (`df-utilities-hover-background-accent`). Besides the element
  states (the [state names](#recipes-and-states) recipes take, `data-*` included), a state can be:
  - a **mode value**: `dark`, or `tone.danger` for a general mode (`df-utilities-dark-background-accent`
    applies under `[data-theme="dark"]` and, where the theme follows the OS, under
    `prefers-color-scheme: dark`; every value of every mode is accepted);
  - **`rtl`** / **`ltr`**: the class applies when the element's direction matches (`df-utilities-rtl-margin-start-lg:dir(rtl)`);
  - **`print`**, **`motion-reduce`**, **`motion-safe`**: the class applies inside `@media print`,
    `(prefers-reduced-motion: reduce)` or `(prefers-reduced-motion: no-preference)`;
  - **`group-<state>`** / **`peer-<state>`**: the class reads the state of a marked ancestor or an
    earlier sibling. Mark it with `<prefix>-group` / `<prefix>-peer` (`df-group`):
    `.df-group:hover .df-utilities-group-hover-background-accent`,
    `.df-peer:checked ~ .df-utilities-peer-checked-background-accent`.
- **`breakpoints`** adds a class per breakpoint, `true` for every family or a list of families
  (`df-utilities-md-padding-lg`, a `min-width` query; a breakpoint at 0 gets none). Axes and sides are
  families of their own: `["padding"]` gives `md-padding-*` only, `["padding", "padding-x", "padding-y"]`
  adds `md-padding-x-*` and `md-padding-y-*`.
- **`stack: true`** adds, for each breakpoint family, a class per breakpoint and state together:
  `df-utilities-md-hover-background-accent` applies on hover from `md` up. Off by default, as it multiplies
  the class count.
- **`containers`** adds a class per container size, `true` for every family or a list of families:
  `df-utilities-cq-card-md-display-flex` applies when the nearest `card` container is at least `md` wide
  (`@container card (min-width: …)`). It reads the theme's `containers`; mark the container with its class
  (`df-cq-card`). A category asking for it in a theme with no containers fails.
- **Per family**, the `families` map takes `states` (a subset of the category's), `breakpoints` and
  `containers` (`true` / `false`):

  ```ts
  colors: {
    states: ["hover", "aria-selected"],
    families: { background: { states: ["hover"], breakpoints: false }, text: { breakpoints: true } },
  }
  ```
- **Names:** `<prefix>-utilities-[<breakpoint>-][<state>-][cq-<container>-<size>-]<family>-<token>`
  (a `data-state=open` state becomes `data-state-open`). A scale's own base value is
  `base` (`df-utilities-padding-base`); `x` / `y` are the inline / block axes, `start` / `end` the logical
  sides next to `top` / `right` / `bottom` / `left`.
- **Cascade order** is fixed: every plain class, then states (element states, then modes, `print` and
  motion, `group-`, `peer-`), then breakpoints from narrow to wide, then the stacked classes, then container
  sizes; a
  shorthand before its axes and sides, so `df-utilities-padding-md df-utilities-padding-x-lg` gives `lg`
  left and right. They're written after the components, in their own layer when `layer` is set
  ([css-adapter.md](./css-adapter.md)).
- **Output:** CSS and SCSS write the classes, JSON lists them as rule-sets (with the mode, media, marker
  and container of each), styled-components skips them.
  The CSS and SCSS `split` and `components` emit modes take `utilities: "utilities.css"` (`.scss`) for
  their own file; in SCSS it `@use`s the variables partial.
- A mistake fails the build with `REFRACT_E_UTILITIES`, listing every problem in the block at once.

**Short names.** `naming.className` sees each utility as `kind: "utility"` with
`address.utility = { family, token, state?, breakpoint?, container?, size? }`, so a theme can name them as it likes. The
ready-made `shortNames()` gives Tailwind-style names, and drops `components-` (and every other
subsystem) from recipe classes:

```ts
import { shortNames } from "@theme-registry/refract/naming";
createCssAdapter({ prefix: "df", naming: shortNames() });
// df-p-md · df-px-lg · df-md-p-lg · df-hover-bg-accent · df-rounded (a scale's base) · df-flex · df-button-solid
// df-mx-auto · df-inset-sm · df-start-sm · df-uppercase · df-italic · df-whitespace-nowrap · df-invisible
// df-object-cover · df-cursor-pointer · df-pointer-events-none · df-select-none
// df-blur-sm · df-backdrop-blur-sm · df-transition-slow · df-duration-fast · df-ease-in · df-delay-short
createCssAdapter({ prefix: "df", naming: shortNames({ recipes: false, rename: { "font-size": "text-size" } }) });
createScssAdapter({ prefix: "df", naming: shortNames() }); // the SCSS adapter takes the same option
```

Two classes that come out the same fail the build, naming both: a colour group and a font-size step that
share a name both become `df-text-<name>`. Rename one family (`rename`) or leave one token out
(`exclude`). Variables keep their full names.

**Only the classes an app uses.** In a build, `content` lists the app's files; only the utility classes
whose names appear in them are written (an exact word match: `df-p` doesn't keep `df-p-md`). `keep` adds
classes an app builds at run time. `keep` without `content` is an allow-list: exactly those classes
(a theme package's core set). Components and every other rule are written as before, unless the target
sets `trimComponents: true`: then a component is written only when one of its classes appears in
`content` / `keep`, and whole (every variant, state and mode, so `df-button-${tone}` built at run time
still works once one button class is in the files). A `within` rule that names an unused component goes
with it. Layout, typography and the other recipe subsystems, the globals and every variable stay.

```ts
// theme.config.ts — globs relative to the config file
targets: [{ adapter, outDir: "src/styles", emit: { type: "split", file: "components.css", variables: "variables.css", utilities: "utilities.css" },
  content: ["../src/**/*.{html,tsx,vue,svelte}"], keep: ["df-bg-danger"], trimComponents: true }]
```

`refract build --content "src/**/*.tsx"` does the same for every target, globs from the working
directory. A word in those files that starts like the utility classes (`df-`) but is no class of the
theme (`df-p-smm`, `df-bg-brand`) gets a `REFRACT_W_UTILITY_UNKNOWN` warning naming the file: a typo,
or a token the theme doesn't have. Variables (`--df-…`, `$df-…`, `@df-…`), mixins (`@include df-…`),
mode attributes (`data-df-…`) and keyframe names don't count, and a build with several targets reports
each file once. A published theme package has no app to scan: it ships the set its raw theme declares, and an
app that wants fewer builds the theme itself with `content`.

## Extending a published theme — external tokens

To add styles on top of a theme you don't own — reusing its colours, spacing, and so on
without redefining them — declare the borrowed tokens as **external**. An external token is a
passthrough to a CSS variable the *parent* theme already emits: it's referenceable everywhere
in your theme, but never defined locally and never tonally derived.

```ts
extends: { prefix: "dt" },                     // the parent theme's variable prefix
colors: {
  brand:   { external: "colors.brand" },       // path form → var(--dt-colors-brand)
  surface: { external: "--mat-sys-surface" },  // literal form (leading --) → var(--mat-sys-surface)
  accent:  "#e64980",                          // your own new token, defined normally
  recipes: { solid: { cta: { background: "brand", color: "accent" } } }, // reference either
}
```

- **Path form** (`"colors.brand"`) assumes the parent uses refract's default naming; `extends.prefix`
  supplies its prefix — any string, including `""` for an unprefixed parent (`--colors-brand`).
- **Literal form** (`"--anything"`, leading `--`) points at *any* CSS variable verbatim — a parent
  built by Material, Tailwind, Chakra, or by hand. No prefix assumed.
- `resolveToken("colors.brand")` yields `"var(--dt-colors-brand)"`; the CSS adapter emits no `:root`
  definition for it; it survives `override()` unchanged.

Best for individual tokens (colours, type, effects, borders, motion). For a one-off reference at a
single declaration site you can also inline a raw variable: `css: { color: "var(--dt-colors-brand)" }`
(a bare string in a `css` block is a literal, so this passes straight through). Borrowing from two
prefixed systems at once (named sources) is on the roadmap.

## Choosing an adapter

`createTheme(raw, { adapter })` requires an adapter. Each first-party adapter is its own
package (install the core plus the one(s) you need); each takes optional options at
construction:

```ts
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";
import { createJsonAdapter } from "@theme-registry/refract-json";
import { createScssAdapter } from "@theme-registry/refract-scss";

createTheme(raw, { adapter: createCssAdapter({ prefix: "mfe", inline: false }) });
```

Common CSS adapter options: `prefix` (variable names — and micro-frontend isolation: give
each bundle a distinct prefix), `classPrefix` (class names, defaults to `prefix`), `inline`
(bake resolved values instead of `var(--…)`), and `length` (px/rem for numeric values). See
**[The CSS adapter](./css-adapter.md)** for the full options reference with examples.

**Dropping into a page you don't own** — opt-in options make refract safe next to app CSS and for
users who change how pages look:

```ts
createCssAdapter({
  layer: true,          // wrap all output in `@layer refract { … }` (or a custom name) — refract's
                        //   rules sit deterministically below your unlayered CSS, whatever the load order
  reducedMotion: true,  // append a `@media (prefers-reduced-motion: reduce)` block that kills motion
                        //   ("scoped": only on elements carrying one of the theme's classes)
  forcedColors: true,   // append a `@media (forced-colors: active)` block for Windows High Contrast
  shareVariantBase: true, // write what a component's variants share once, under a selector list
  minify: true,         // no whitespace or comments; values as written
  colorScheme: "light-dark", // each themed colour once, as light-dark(<light>, <dark>) (see Modes)
});
```

All default off (byte-identical output). `layer` wraps every emitted file in the same layer (the
split, subsystem and `components` files too) and the runtime `theme.css`; a published package leaves
the layer *order* to the app (see [`layer`](./css-adapter.md#layer--deterministic-precedence)).
`layer` is also available on the SCSS adapter, which wraps its rules files but not a `$variables`
partial. `reducedMotion` goes in the file with the animations and isn't available with the
`components` emit mode.

**`shareVariantBase`** — a component's variants often repeat the same base (`button-solid`, `-soft`,
`-ghost`, each with the same twenty declarations). With this option the declarations they share are
written once, under a selector list, and each variant keeps only its differences:

```css
.df-button-solid, .df-button-soft, .df-button-ghost { display: inline-flex; align-items: center; … }
.df-button-solid { background: var(--df-colors-tone); color: var(--df-colors-tone-on-fill); }
```

Only base rules written one after another share, and the shared block stands where the first of them
was, so no rule moves past another; states, modes and breakpoints are untouched. A shorthand and its
longhands (`padding` and `padding-inline`) stay together in their rule. Same class names, layer and
specificity. CSS `single` and `split` output and the SCSS adapter; each `components` file keeps its whole
rule. In SCSS a declaration a variant's state also sets stays per variant. Off by default.

**`minify`** — the CSS without the whitespace and comments a browser doesn't need, in every output (the
runtime `theme.css`, every emitted file). Values are never rewritten (no `0.12` → `.12`, no colour
shortening), so the result is exactly what Refract compiled; `/*!` comments (a banner) stay. Diffract's
theme: 1359 → 1122 kB raw, 108 → 98 kB gzipped. For SCSS, ask Sass (`style: "compressed"`).

**`forcedColors`** — Windows High Contrast drops backgrounds and box-shadows, so a filled control loses
its edges and a focus ring drawn with a box-shadow vanishes. Refract reads the recipes and writes the
fixes in one block, outside any layer:

```css
@media (forced-colors: active) {
  .df-components-button-solid:focus-visible,
  .df-components-switch-root:has(:focus-visible) .df-components-switch-track {
    outline: 4px solid transparent;  /* a box-shadow ring with no outline: as wide as its widest layer */
  }
  .df-components-badge-solid {
    outline: 1px solid transparent;  /* a background with no border or outline: an edge … */
    outline-offset: -1px;            /* … inside the box, so nothing moves */
  }
}
```

High Contrast paints a transparent outline in the system colour, so it shows only there. A focus
fix also sets `outline-offset` (the focus rule's own, else `0`), so a ring on a part that has an edge
doesn't start inside it. Edges are written before focus rings, so a focused part that also matches an edge
rule at the same specificity (a pressed or expanded button) shows its ring. A rule with a
pseudo-class other than focus (`:hover`, `:active`) gets nothing: its element has its edge from the base
rule. A state written as an attribute (`[aria-selected="true"]`) is judged like a base rule. Globals and
utility classes are left alone. The block goes in every file that holds recipe rules (each
`components` file its own). The SCSS adapter takes the same option and writes the same selectors; the
styled-components adapter ends each recipe with its own block.

## The runtime theme

### Build-time or runtime — pick your deployment

refract runs the same pipeline two ways, and they suit different apps:

- **Build-time emit** (`refract build` → static `.css` / `.ts`) — refract runs at build and
  **leaves the bundle entirely**; you ship plain artifacts. No live `override()`, no per-request
  themes. Best for a single-brand site or a design system's published output.
- **Runtime compile** (`createTheme(...)` in the app) — the Model is built in-process, so live
  `override()`, user-editable and per-request themes work; the trade is that refract's compile code
  ships with your app and a theme swap re-injects the stylesheet.

Most apps want build-time. Reach for runtime when theming is *dynamic* (white-label per tenant,
user-chosen themes, live editing). You can also do both: ship the default theme as precompiled CSS
and only load the runtime on the surface that actually re-themes.

`createTheme` returns a `Theme`. The **format-neutral** surface is always present; the
**adapter** attaches its format-specific helpers via `extend`, and its type says which: `createTheme(raw,
{ adapter: createJsonAdapter() }).json` is a `JsonDoc`, `.css` a string with the CSS adapter, `.scss` with
SCSS, with no casts. (The JSON adapter writes no class names, so it takes no `prefix`.)

```ts
// Format-neutral (core):
theme.model;                          // the ThemeModel — the source of truth
theme.tokens;                         // flat path → Ref map (aliases/derivations kept as refs)
theme.resolveToken("colors.brand.dark"); // → "#3b5bdb" (follows aliases, runs derivations)
theme.resolveToken("colors.brand", { format: "rgb" }); // colours come in the adapter's colorFormat unless you ask
theme.override(partial);              // a child theme (see below)

// CSS adapter (via extend):
theme.css;                            // the full stylesheet (:root vars + rules)
theme.variablesCss;                   // just the :root variable blocks
theme.recipesCss;                     // just the class rules
theme.classes;                        // recipe → className map
theme.media;                          // breakpoints → @media builder
theme.renderRecipe("colors", "solid", "brand"); // one recipe's CSS on demand
```

The **styled-components** adapter is SC-native: it emits **TS/JS modules**, not a
stylesheet, so its `extend` attaches a different surface — the same shapes its `emit()`
writes, but live and lazy:

```ts
// styled-components adapter (via extend):
theme.theme;      // the LITERAL theme object → <ThemeProvider theme={theme.theme}>
theme.recipes;    // recipes.<sub>.<group>.<variant> — a lazy css block, lowered on first access
theme.GlobalStyle; // globals, mode variables and @keyframes as a createGlobalStyle (present iff any exist)
theme.media;      // breakpoints → SC tagged-templates (theme.media.md.min`…`)
theme.scheme;     // prefers-color-scheme tagged-templates (present iff modes exist)

const Button = styled.button`${theme.recipes.components.buttons.primary}`;
```

Values read straight from the theme (`${({ theme }) => theme.colors.primary}`) — no
`var()`, no CSS variables. Dark mode (§ appearance modes) lives *inside* each recipe as a
`theme.scheme.dark` / `[data-theme]` block, so it tree-shakes with the recipe and switches
with a plain CSS recalc — a single `ThemeProvider`, never swapped. See
**[The styled-components emit](#the-styled-components-emit)** below for the `emit()` shape
and its options.

## Deriving child themes with `override`

A child theme is a parent plus only what changes. `theme.override(partial)` returns a **new** theme —
the parent is untouched, so you can derive siblings:

```ts
// A base-only palette auto-derives its steps, so overriding the base re-derives them:
const base  = createTheme({ colors: { brand: { base: "#4c6ef5" } } }, { adapter: createCssAdapter() });
const night = base.override({ colors: { brand: { base: "#1c2333" } } });

base.resolveToken("colors.brand.dark");  // "#3d58c4" — derived from #4c6ef5; parent untouched
night.resolveToken("colors.brand.dark"); // "#161c29" — re-derived from the new base
```

The same child can be written three ways, and all three merge the same way:

- **`theme.override(partial)`** — at run time, on a built theme;
- **`extendTheme(parent, ...patches)`** — on raw themes, for scripts and tests
  (`createTheme(extendTheme(base, brand), options)` is the same theme as `createTheme(base, options).override(brand)`);
- **`parent` in `theme.config.ts`** — a published theme package as the parent, `raw` holding only the
  changes (see [Child themes in a build](#child-themes-in-a-build)).

**The merge rules:**

- **Plain objects merge key by key, to any depth.** `{ colors: { brand: { base: "#e8590c" } } }`
  changes the base and keeps the parent's `text`, its authored `variants` and every other token;
  `{ components: { recipes: { buttons: { primary: { css: { gap: "12px" } } } } } }` changes one
  declaration and keeps the recipe's composition, other `css`, states and variants.
- **A value replaces.** Strings, numbers, arrays (`states` written as a list, `responsive`, `steps`)
  and value objects (`ref()`, `local()`, `join()`, `{ external }`) are taken whole from the child. A
  token written as a bare string (`brand: "#000"`) replaces the whole token, variants included; write
  `brand: { base: "#000" }` to keep them.
- **`null` removes.** `{ colors: { accent: null } }` takes the token out; `variants: { sm: null }`
  takes a recipe variant out. On a recipe variant's field, `null` keeps the meaning it has in any theme:
  the variant gets no value there and inherits none from its recipe
  (`variants: { flat: { borders: null } }` → a flat button with no borders, whatever the parent set).
- **A removal that breaks a reference fails the build**, naming what the child removed: a recipe that
  still names a removed token (which would otherwise pass through as a CSS literal), a reference to a
  removed token or recipe. Remove the token and what uses it together, or point the user elsewhere:

```ts
base.override({ colors: { accent: null } });
// RefractError: colors solid.accent: background still references 'colors.accent', which the child theme removed
```

A child is built in full from the merged raw theme, with the parent's options, so it's the same theme
you'd get by writing the merged theme out by hand. Root settings such as `colors.lightness` are
inherited, and a child may set its own.

### Scoped & nested theming

Dark mode via `modes` re-declares variables under `@media (prefers-color-scheme)` **or** a
`[data-theme]` attribute (`scheme: "attribute" | "both"`). Because it's an attribute selector,
that scope isn't limited to the root — put `data-theme="dark"` on **any** element to theme a
subtree, so a dark island can live inside a light page:

```html
<body>                        <!-- light -->
  <aside data-theme="dark">…</aside>   <!-- this subtree reads the dark values -->
</body>
```

The variables cascade, so nesting works too (a `light` island inside a `dark` region). Use
`scheme: "both"` to follow the OS by default *and* let a manual `[data-theme]` toggle override it.

The CSS adapter always emits all three, so the OS default, a page toggle and islands work in both
directions:

```css
:root[data-theme="light"], [data-theme="light"] { /* base values of every var a mode overrides */ }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { /* dark */ } }
:root[data-theme="dark"], [data-theme="dark"] { /* dark */ }
```

`<html data-theme="light">` stays light on a dark OS, and a `data-theme="light"` section inside a
dark page gets the light values back.

A custom property's `var()` resolves where it's declared, so a token declared on `:root` from another
token (`--dt-colors-highlight: var(--dt-colors-accent)`, a column gap from a gutter step) would keep
the page's value on a subtree. The CSS adapter writes such a token again under every mode block that
re-values what it points at (any mode, not only the theme), with its breakpoint values, so it follows
the mode in an island or a `data-*` subtree. A token that has its own value in another mode keeps it
inside the island too: `[data-tone="danger"] [data-theme="dark"]` holds the danger tone. CSS can't
see which ancestor is nearer, so with a `data-tone="default"` between the two, the outer danger still
wins inside the island.

## Build to disk

Scaffold and build with the `refract` CLI:

```bash
npx refract init            # writes theme.config.(ts|js|mjs); --js / --mjs / --force
npx refract import t.json   # seed theme.raw.ts (+ config) from a DTCG tokens.json; --out / --raw-only / --force / --importer
                            #   --breakpoint-group <name> / --breakpoints <n:px,…>
npx refract build           # --config <path> --target <name|index> --out <dir>
npx refract tokens          # --config <path> --out <file>  (DTCG export, adapter-free)
npx refract audit           # score colour contrast (WCAG + APCA); --strict / --min-wcag <AA|AAA|AA-large> / --large
npx refract skills install  # install the bundled AI skills into your agent (claude/codex/…)
```

The `refract skills <install|list|update>` command wires refract's catalog of AI skills
into your coding agent, version-locked to the installed package. **claude** gets native
per-skill files at `.claude/skills/`; the agents-md family (codex / opencode /
github-copilot / cursor / generic) gets a router in its own instructions file plus
on-demand bodies under `.refract/skills/`. Flags: `--agent <a,b|all>`,
`--global | --local` (default local), `--only <names>`, `--optional` (include the opt-in
tier; twelve core skills install by default).

`theme.config.ts` is your own code. Author the raw theme in a sibling **typed** file —
the build graph-compiles the config together with its relative `.ts` imports, so an
extensionless `import { raw } from "./theme.raw"` resolves:

```ts
// theme.raw.ts
import { defineTheme } from "@theme-registry/refract";
export const raw = defineTheme({ /* … */ });   // or { … } satisfies RawTheme (shape only)

// theme.config.ts
import { defineConfig } from "@theme-registry/refract/build";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";
import { raw } from "./theme.raw";

export default defineConfig({
  raw,
  targets: [
    { name: "css", adapter: createCssAdapter(), outDir: "dist/theme", helpers: ["color-math"] },
    { name: "sc",  adapter: createStyledComponentsAdapter(), outDir: "dist/theme-sc" },
  ],
});
```

Each target names an adapter, an `outDir`, and an optional `emit`. `refract build`
builds the theme once and writes every target's files. `refract build` also removes the files its previous build
wrote into `outDir` and this one didn't — a split part that came out empty (`utilities.css` when the
markup uses no utility), a component `trimComponents` dropped — and lists them in its summary. It reads
what it wrote last time from `outDir/.refract-build.json` (one list per adapter), so it never touches a
file it didn't write; the first build after upgrading removes nothing. Leave `.refract-build.json` out of
a published package (`files` in `package.json`, or `.npmignore`). Calling `emitTheme` yourself, pass
`removeStale: true` for the same (off by default, so a script building into fresh folders gets no list file). `helpers` vendors self-contained
runtime helpers (e.g. `color-math` for live `lighten`/`darken`).

Set `guide: true` (or `guide: { packageName: "@acme/theme" }`) on a target to also emit a
self-documenting `llms.txt` + `manifest.json` into its `outDir` — they name the theme's
**real** class names / export ids / token paths (adapter-specialized prose), so a downstream
dev or coding agent can consume the theme from the folder alone with no refract and no skills.
The files sit inside `outDir`, so they travel with the theme however it ships (package / zip /
vendored). Off by default — a build with no `guide` is byte-identical.

```ts
{ name: "css", adapter: createCssAdapter(), outDir: "dist/theme", guide: true }
```

### Child themes in a build

Give the config a `parent` and `raw` holds only what changes. The two merge with the
[child-theme rules](#deriving-child-themes-with-override) before anything is built:

```ts
// theme.config.ts in @acme/theme, a brand of @diffract/theme
export default defineConfig({
  parent: "@diffract/theme",   // a package exporting `raw` (or a default raw theme)
  raw: {                        // theme.raw.ts: only the differences
    colors: { brand: { base: "#d6336c" }, accent: null },
  },
  targets: [{ name: "css", adapter: createCssAdapter({ prefix: "acme" }), outDir: "dist" }],
});
```

`parent` is a package name, a path relative to the config (a module exporting `raw` or a default raw
theme, or a Refract DTCG profile `.json`), or a raw theme object. `raw` may itself be a profile path.
A removal that breaks a reference fails the build, naming what the child removed.

Add `scope` to write the child **under a selector**, next to the parent's CSS ([details](./css-adapter.md#scoped-child-themes)):

```ts
export default defineConfig({
  parent: "@diffract/theme",
  scope: '[data-df-brand="blue"]',            // or { selector: ".mfe-a", isolate: true }
  raw: { colors: { accent: { base: "#0086d4" } } },
  targets: [{ name: "css", adapter: createCssAdapter({ prefix: "df" }), outDir: "dist/brand-blue" }],
});
```

A string writes only what differs (changed variables, every variable that reads them, changed rules);
`isolate: true` writes the whole child under the selector. At run time: `theme.override(partial, { scope })`.
CSS and SCSS targets scope (SCSS bakes each changed rule's values under the selector); styled-components
and JSON write the full child, so nest a `ThemeProvider`. A brand next to a mode on the same tokens (a
palette look on the steps) is a scope, not a second mode: one mode per token still holds.

Set `banner` on a target to start every emitted stylesheet and module with a comment naming the
package, its version, its licence and the Refract version that built it, for support and licence checks:

```ts
{ name: "css", adapter: createCssAdapter(), outDir: "dist", banner: true }
// → /*! @acme/css 1.4.0 | MIT | built with Refract 0.1.34 */
```

`banner: true` reads `name`, `version` and `license` from the `package.json` closest to `outDir` (in a
monorepo, each package finds its own); `banner: { name, version, license? }` sets them; a string is the
exact text. `/*!` survives CSS, Sass and JS minifiers. JSON files, Sass partials (`_x.scss`, which Sass
would copy into every file that `@use`s them), the guide and the preview get none. No date or hash is
added, so the same input still gives the same output. Off by default.

### Build from DTCG files

When an export script or a design tool writes the theme as Refract DTCG profile files (see
[DTCG interop](#dtcg-interop)), point `raw` at them instead of importing a `theme.raw.ts`. The path is
relative to the config file, and every command reads it — `build`, `tokens`, `diff`, `audit`, and the
MCP server, which also reloads when the files change.

```
my-theme/
  theme.config.ts
  tokens/
    resolver.json        ← sets + modifiers (dark mode, brands)
    base.tokens.json     ← every token + recipes, components, breakpoints
    dark.tokens.json     ← only what changes in dark mode
```

```ts
// theme.config.ts
import { defineConfig } from "@theme-registry/refract/build";
import { createCssAdapter } from "@theme-registry/refract-css";

export default defineConfig({
  raw: "./tokens/resolver.json",   // or "./tokens/theme.tokens.json": a single file, no modes
  targets: [{ name: "css", adapter: createCssAdapter(), outDir: "dist/theme" }],
});
```

```bash
npx refract validate tokens/resolver.json   # read + build the files; report problems with the token's path
npx refract build                           # → dist/theme/theme.css
```

- **Modes** (a resolver modifier with `"as": "modes"`, e.g. dark) build into the same stylesheet, like a
  raw theme's `modes`. Any number of them: one is the theme mode, and each other names its mode in the
  marker (`"$extensions": { "com.theme-registry.refract.profile": { "as": "modes", "mode": "tone" } }`),
  so its context `danger` becomes `tone.danger`.
- **Child themes** (`"as": "themes"`, e.g. brands): the default context builds into `outDir`, every other
  context into `<outDir>/<context>/`, each a complete theme with the same class names.
- A `.js` / `.mjs` config works the same way; with only profile files, nothing needs TypeScript.
- In CI, run `refract validate` before `refract build`: it exits 1 and names the token at fault. It also
  catches names that would collide once written as CSS variables or classes (two names differing only in
  case, or `a-b` + `c` vs `a` + `b-c`), which `refract build` would otherwise be the first to reject.
- Starting from a raw theme? `refract tokens --profile` writes its `tokens/` folder.

### Regression-testing the emitted output

The emit is deterministic — the same theme always produces byte-identical output — so a snapshot
test catches unintended CSS changes. Build in-memory and snapshot the string:

```ts
import { expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";

it("emits stable CSS", () => {
  const theme = createTheme(raw, { adapter: createCssAdapter() }) as { css: string };
  expect(theme.css).toMatchSnapshot();
});
```

Any change to a token, recipe, or synthesis rule shows up as a reviewable diff — the same
byte-identical-goldens discipline refract uses on itself.

## `emit` modes

`emit` (per target) picks the output shape. The vocabulary is shared; **each adapter
decides which modes it honors** — the modes below are the CSS adapter's:

```ts
{ emit: "single" }                                  // or omit — one theme.css
{ emit: { type: "single", file: "app.css" } }       // rename
{ emit: { type: "split", file: "styles.css", variables: "variables.css" } }
{ emit: { type: "subsystem" } }                      // colors.css + colors.variables.css, …
{ emit: { type: "components", inline: true } }       // flattened, self-contained, baked values
{ emit: { type: "components", inline: false, variables: "variables.css" } } // var(--…) + tree-shaken vars
{ emit: { type: "split", file: "components.css", variables: "variables.css", utilities: "utilities.css" } }
```

`utilities` (split, components) gives the [utility classes](#utility-classes--generated-from-the-tokens)
their own file. Without it, `split` keeps them at the end of the styles file and `components` writes none.
`base` (split) gives the globals their own file, so an app can leave them out; with a `layer` they sit in
`<layer>.base`, declared first.

| Mode | Files | Notes |
| --- | --- | --- |
| `single` | `theme.css` | everything; the default. Global `inline` bakes values whole-file |
| `split` | `styles.css` + `variables.css` | load `variables.css` first — **no `@import`** |
| `subsystem` | `<sub>.css` + `<sub>.variables.css` per subsystem | `components` emits styles only |
| `components` | one file per component variant | `inline: true` → zero `var(`; `inline: false` → `var(--…)` + a `variables.css` tree-shaken to only referenced tokens, with their mode blocks (dark, `[data-theme]`, non-theme modes) and the variables their values read (`variables: false` suppresses). Filenames colliding are bundled into one file |

An adapter throws a clear error for a mode it doesn't support (e.g. `split` + global
`inline`, which would leave no variables to split out).

### Portability & the exit ramp

Be clear-eyed about what travels. Your **tokens** are portable everywhere — `toDTCG(theme)` (or
`refract build`'s DTCG target) walks the flat token map into a standard DTCG document any tool
reads. Your **composition** — recipes, states, responsive swaps, components — is refract-shaped;
nothing else consumes it directly. That's the honest trade: refract owns the synthesis and
composition layer, and that layer is where the value is.

So there's a documented **exit**: `emit: { type: "components", inline: true }` flattens every
component variant into one self-contained CSS rule with baked values and zero `var(--…)` — plain,
dependency-free CSS you can lift out and keep working, with no refract at runtime. Leaving is a
supported build target, not a rewrite.

## The styled-components emit

The styled-components adapter emits **TypeScript/JavaScript modules**, not a stylesheet —
a category the CSS adapter already covers. `emit()` writes:

- **`theme.ts`** — the literal `theme` object (`export const theme = { … } as const`), the
  flat, tree-shakeable `css` recipe consts (`componentsButtonsPrimary`), and a grouped
  `recipes` barrel referencing them. If the raw defines `globals` or keyframes, or uses a non-theme
  mode, a `GlobalStyle` too.

  Shadow, transition and gradient tokens are composed strings on the theme object (the CSS adapter's
  text, colours resolved), with a `modes.dark` value when one of their colours changes. Keyframes are
  `@keyframes <prefix>-<name>` in the `GlobalStyle`, and `animationName: ref("animation.keyframes.spin")`
  writes that name; a keyframe colour with a dark value reads a CSS variable the `GlobalStyle` sets.
- **`media.ts`** (always) / **`scheme.ts`** (iff appearance modes ride
  `prefers-color-scheme`) — vendored tagged templates with this theme's concrete `@media`
  strings baked in (only dependency: `styled-components`).
- **`styled.d.ts`** (iff `language: "ts"`) — augments styled-components' `DefaultTheme` from
  `typeof theme`, so `props.theme.…` is typed and autocompleted. Every emitted module starts with
  `/// <reference path="./styled.d.ts" />`, so compiling `theme.ts` alone is typed too. (Named apart from `theme.ts`:
  TypeScript skips a `.d.ts` that sits next to a `.ts` of the same name. An older build wrote
  `theme.d.ts`; delete that file from the output folder.)
- **`color-math.ts`** (iff `helpers: ["color-math"]`) — the shared vendored helpers.

```ts
import { theme, GlobalStyle, componentsButtonsPrimary } from "./theme";
const Book = styled.button`${componentsButtonsPrimary}`;
// <ThemeProvider theme={theme}><GlobalStyle /><Book/></ThemeProvider>
```

A recipe carries its **states**, **breakpoints** and **dark mode** as nested blocks — every
value still read from the theme (breakpoints off `theme.media.<bp>.{min,max,exact,between}`,
`theme.media["2xl"]` for a name that isn't an identifier, dark off `theme.scheme.dark` reading
`theme.modes.dark.*`).

A theme set on the root beats the OS: `theme.scheme.dark` writes
`@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) & { … } }`. With `scheme:
"attribute"` or `"both"`, a recipe then writes, all at one specificity: a light restore
(`:root[data-theme="light"] &, :root [data-theme="light"] &`), the dark block
(`:root[data-theme="dark"] &, …`), light inside dark (`[data-theme="dark"] [data-theme="light"] &`),
then a third and a fourth level (`[data-theme="dark"] [data-theme="light"] [data-theme="dark"] &`, and
the light one after it), one attribute more each. So islands nest up to four levels, the same as
theme.css; deeper resolves as the fourth.

```ts
export const colorsSolidPrimary = css`
  background: ${({ theme }) => theme.colors.primary};
  ${({ theme }) => theme.media.md.min`background: ${theme.colors.primaryDark};`}       // responsive → @media (min-width: 768px)
  &:hover { background: ${({ theme }) => theme.colors.primaryDark}; }                  // state
  ${({ theme }) => theme.scheme.dark`background: ${theme.modes.dark.colors.primary};`} // dark (scheme:"attribute" → [data-theme="dark"] &)
`;
```

Composition is a `css` spread of the referenced siblings plus the component's own delta, so
importing one button pulls exactly the recipes it composes. Options:

| Option | Values | Default | Effect |
| --- | --- | --- | --- |
| `language` | `"ts" \| "js"` | `"ts"` | `ts` also emits `styled.d.ts` |
| `emit` (target) | `"single" \| "split"` | `"single"` | one module, or `theme.ts` / `recipes.ts` / `global.ts` split (ES modules tree-shake per export, so the CSS adapter's `subsystem`/`components` modes are neither needed nor supported) |
| `scheme` | `"media" \| "attribute" \| "both"` | `"media"` | how modes realize dark: `@media (prefers-color-scheme)`, a `[data-theme]` toggle, or both |
| `modePrefix` | `string` | — | a prefix for mode attributes (`data-df-tone`, `data-df-theme`); tokens with a non-theme mode become CSS variables set by `<GlobalStyle />` (see [Modes](#modes)) |
| `forcedColors` | `boolean` | `false` | end each recipe with a `@media (forced-colors: active)` block for Windows High Contrast (see [`forcedColors`](#the-css-adapter)) |
| `helpers` | `string[]` | `[]` | `["color-math"]` wires the `lighten`/`darken`/`alpha` import and surfaces them on `theme` |

The **same renderer** backs the runtime: `createTheme(raw, { adapter })` returns the identical
shapes (`theme` · `recipes` · `GlobalStyle` · `media` · `scheme`), but each recipe is lowered
to a live `css` block on first access and cached — reach for runtime for dynamic / white-label
themes and `override()`; reach for `emit()` to ship, tree-shake, and drop refract.

## DTCG interop

The `./dtcg` subpath round-trips the W3C DTCG `tokens.json` format — property tokens only,
independent of any adapter:

```ts
import { fromDTCG, toDTCG } from "@theme-registry/refract/dtcg";

const raw = fromDTCG(designTokensJson);   // DTCG document → createTheme raw input (importDTCG adds a report)
const doc = toDTCG(createTheme(raw, { adapter: createCssAdapter() })); // theme.tokens → DTCG document
```

`refract tokens` is the CLI wrapper around `toDTCG` — it reads only the config's `raw`,
so it needs no adapter.

**DTCG 2025.10.** Import reads the first stable DTCG release (2025.10) as well as the older 2024
draft. Every import starts with `parseDTCGGraph(doc)`, which turns the document into typed tokens
with canonical values; 2024 strings (`"#4c6ef5"`, `"16px"`) parse into the same shapes:

- colour objects `{ colorSpace, components, alpha?, hex? }`: `srgb`, `srgb-linear`, `hsl`, `hwb`,
  `oklab` and `oklch` convert natively; other spaces are read through `hex`, and are an error without it;
- dimensions and durations as `{ value, unit }` (`px`/`rem`, `ms`/`s`); font-weight names
  (`regular`, `bold`…) as numbers;
- `$root` tokens (`{group.$root}`), which `fromDTCG` reads as the group's `base`;
- `{a.b}` aliases and JSON Pointer `$ref`s, kept as edges; an untyped alias takes its target's type;
  a curly alias to a token outside the document stays an `external` reference;
- `$extends` (deep merge), `$deprecated`, and every tool's `$extensions`, kept untouched.

Nothing is guessed: a value the spec doesn't allow becomes a diagnostic on `graph.diagnostics`, and a
circular alias or `$extends` throws `REFRACT_E_CYCLE`.

**Where tokens land.** `importDTCG(doc)` returns `{ raw, report }` (`fromDTCG` is its `raw` half).
Each token is placed on its own, by `$type` and then by the words in its path:

- **colours** keep their grouping: the group path is the property (minus a leading `color` group),
  the token name the variant, `$root` the base — `panel.alert.danger.hover` →
  `colors.panel-alert-danger.hover`. Imported colours set `tones: false`;
- **dimensions** by keyword: radius → `borders.radius`, border-width → `borders.width`, font size /
  line height / letter spacing → `typography`, blur → `effects.blur`, gutter → `layout.gutters`,
  padding / gap / spacing → `layout.spacing`, size / width / height → `layout.sizes`;
- **shadows** → `effects.shadow` as structured layers whose colour is the imported colour they alias;
- **gradients** → `effects.gradient`, a top-to-bottom linear gradient (DTCG has no type or angle)
  whose stops name the imported colours they alias. A gradient with a literal stop colour is
  reported in `unmapped`, not guessed;
- **text styles** (`typography` tokens) → one typography recipe each, so each style is a class.

A property with no `$root` or `base` member takes its `default` member as base, else its first in name
order. Names keep their case; spaces become `-`. Lengths keep their unit (`px` → a number, `1.5rem`
stays `"1.5rem"`). Values are resolved literals: aliases aren't kept in the raw theme yet.

The report lists `placements` (token → where it landed), `unmapped` (with a reason; a primitive used
only inside another token says so), `bases` that had to be chosen, `renamed` members and the parse
`diagnostics`. `refract import` prints it.

**Custom importers.** The placement rules above are the default importer, `dtcgImporter`. To change one
rule without forking the rest, write an importer with `defineImporter`: each hook you leave out comes
from the importer you extend (default `dtcgImporter`), and each hook you write receives that importer's
hook as `next`.

```ts
// tokens.importer.ts
import { defineImporter } from "@theme-registry/refract/dtcg";

export default defineImporter({
  name: "scale-is-spacing",
  version: 1, // IMPORTER_CONTRACT_VERSION
  place(token, ctx, next) {
    // Our `scale.*` dimensions are spacing, whatever their names say.
    if (token.path[0] === "scale" && token.type === "dimension") {
      return { kind: "token", subsystem: "layout", property: "spacing", member: token.path.slice(1).join("-") };
    }
    return next(token);
  },
});
```

Run it with `refract import tokens.json --importer ./tokens.importer.ts`, or in code with
`importDTCG(doc, { importer })`. The four hooks:

| Hook | Receives | Returns |
| --- | --- | --- |
| `parse(doc, ctx, next)` | the DTCG document | the token graph |
| `place(token, ctx, next)` | a graph token | a placement (`token` / `external` / `breakpoint` / `recipe`) or `{ skip: reason }` |
| `value(token, placement, ctx, next)` | the token and its placement | the raw value, or `{ skip: reason }` |
| `finalize(result, ctx, next)` | `{ raw, report }` | `{ raw, report }` |

`ctx` gives `placed(id)` (where a token landed), `cssValue(id)`, `add(...)` for members outside the
token's own property, `baseFallback(...)` and `note(message)`. The engine, not the hooks, collects
members, picks bases, renames collisions and writes the report, so a token a hook places nowhere still
shows up in `unmapped`. Composite tokens (shadow, typography, border, transition, gradient) are read after every
other token, so `placed()` returns final paths. An importer pins `version`; one written against another
contract version throws `REFRACT_E_IMPORTER`. The generated `theme.raw.ts` names the importer that
produced it. The importer contract is **Experimental** (DTCG import with the default importer is
Stable); the full reference — placements, `ctx`, what the engine guarantees — is in
[extending.md](extending.md#writing-an-importer).

**Refract DTCG profile — DTCG as a theme format.** A theme can also be written *as* DTCG files: DTCG
2025.10 tokens plus one extension key, `com.theme-registry.refract.profile`, for what the spec can't
express (generator settings, recipes, responsive values, …). Modes use the DTCG Resolver. Refract
reads these files directly, with no guessing, and writes them back without loss; other DTCG tools see
a complete, valid token set. The format is specified for producers (export scripts, design tools,
agents) by a JSON Schema, `schema/dtcg-profile/v1.json` in this package
(`https://theme-registry.github.io/refract/schema/dtcg-profile/v1.json`).

```ts
// theme.config.ts — every CLI command reads the files
export default defineConfig({ raw: "./tokens/resolver.json", targets: [/* … */] });

// in code
import { fromDTCGProfile, toDTCG } from "@theme-registry/refract/dtcg";
import { loadDTCG } from "@theme-registry/refract/build";   // Node: a resolver + its files from disk

createTheme(fromDTCGProfile(doc), { adapter });                // one token file (or { resolver, files })
createTheme(await loadDTCG("./tokens/resolver.json"), { adapter });
const { resolver, files } = toDTCG(raw, { profile: true });    // raw theme → profile files
```

`refract tokens --profile` writes `tokens/resolver.json` plus `base.tokens.json` and one file per mode;
`refract validate <file>` reads and builds a profile and reports generated tokens, modes and values
only Refract sees. `importDTCGProfile` returns the raw theme together with `themes` (one partial theme
per context of an `"as": "themes"` modifier, for `override()`) and the report. A plain DTCG file that
doesn't follow the profile still goes through `importDTCG` / `refract import`.

**Recipe round-trip (opt-in).** DTCG has no component model, so recipes are out of standard scope.
For a lossless `refract → DTCG → refract` trip, `toDTCG(theme, { includeModel: true })` (the old name, `includeRecipes`, still works until 1.0) stashes the
rule-set IR under a reverse-DNS `$extensions` key (`com.theme-registry.refract`, versioned), and
`fromDTCGTheme(doc, { adapter })` restores property tokens **and** recipes in one call. It's
refract-specific — other tools ignore the extension — and off by default (byte-identical output).

## Auditing contrast

Colours are the flagship, so refract can score them. `audit(theme)` (and the `refract audit` CLI)
checks every palette `base`↔`text` and recipe fg↔bg pairing (all subsystems, incl. `:hover`) against
**WCAG 2** contrast, with an advisory **APCA** Lc. When the theme has modes, each pairing is scored again in every
mode context where a colour changes (each theme value; each other mode value alone and with each
theme value), labelled like `components.note.root [tone.danger, dark]`. It *reports* — it never rewrites a colour; a
non-derivable side (`transparent`, a `var()`, a keyword) is `skipped`.

```ts
import { audit } from "@theme-registry/refract";
const { pairings, summary, ok } = audit(theme, { minWcag: "AA" }); // strict:true throws on failure
```

`refract audit --strict` fails the build (exit 1); WCAG levels are `AAA` ≥ 7, `AA` ≥ 4.5, `AA-large`
≥ 3. APCA is advisory — reported, never gated.

## Errors carry stable codes

Every authoring/build error is a **`RefractError`** with a machine-readable `code`
(`REFRACT_E_COLOR_INPUT`, `REFRACT_E_STEPS`, `REFRACT_E_NAMING`, …) you can branch on. Post-build
reference validation **collects every failure** and throws them at once as `REFRACT_E_VALIDATION` —
`err.failures` lists them all, so you fix them in a single pass rather than one build at a time.

```ts
import { RefractError } from "@theme-registry/refract";
try { createTheme(raw, { adapter }); }
catch (e) { if (e instanceof RefractError) console.error(e.code, e.failures ?? e.message); }
```
