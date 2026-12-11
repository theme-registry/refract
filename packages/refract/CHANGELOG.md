# @theme-registry/refract

## 0.1.66

### Patch Changes

- cf17187: Generated shades can follow modes now (opt-in), and the docs no longer cite internal notes.

  - **`shadesFollowModes: true`** (a `createTheme` option, and in `theme.config`): in every mode that changes a colour's base, the colour's generated shades (tones, steps, harmonies, and shades built from other shades) are recomputed from the mode's base, the same way they were generated. A shade the mode sets itself (`target`) wins. `override()` children keep the option. Off by default until 1.0, then on; with it off, output is byte-identical. `REFRACT_W_MODE_SHADE` now names the option.
  - **Messages:** two error messages cited internal design records ("ADR 0003", "ADR 0005"); they no longer do. Codes and paths are unchanged.
  - **Docs:** internal section references removed from the guides and site; the contract page says what holds until 1.0 and heads its tiers "at 1.0"; the Colors page points to the contrast audit; the Components example lists rules in the order they're emitted; the diff page's comparison is stated precisely.

## 0.1.65

### Patch Changes

- 4bc0af7: Generated scales for borders, effects and animation, and a Quick setup guide.

  - **`ratio` / `step` scales beyond layout.** Any numeric property in `borders` (`radius`, `width`, `offset`), `effects` (`opacity`, `zIndex`, `blur`) and `animation` (`duration`, `delay`) now generates its steps from a base, the way layout spacing does: `radius: { base: 2, ratio: 2, steps: ["sm", "md", "lg", "xl"] }` gives 2, 4, 8 and 16 px. Without `steps` the names are `xs`…`4xl`. Authored variants win over a generated step, `override()` of the base regenerates the steps, and the DTCG profile round-trips them. Before, these settings were silently ignored, and `defineTheme` accepted paths (`borders.radius.md`) that then failed the build. A theme that doesn't use them builds byte-identical output.
  - **A `ratio` needs a number base:** `radius: { base: "4px", ratio: 2 }` fails with `REFRACT_E_PROPERTY`, naming the fix.
  - **Docs:** a new Quick setup section on refract.style (five steps from a brand colour to a component, each compiled live) and the "since / before 0.1.x" notes removed from the guides; the Markdown pages keep the live editors' source.

## 0.1.64

### Patch Changes

- 21c076e: Catch token paths written where they're read as CSS, check recipe values in `defineTheme`, and make `defineTheme` the default.

  - **`REFRACT_W_LITERAL_PATH`.** A token path left as a bare string where CSS is expected (`css: { color: "colors.ink" }` in a component, a globals element declaration, their states and variants) is emitted as literal CSS, which the browser drops. The build now warns and names the fix, `ref("colors.ink")`. Output is unchanged.
  - **`defineTheme` checks more.** The same bare path fails in `tsc` with `Write ref("colors.ink")`. Subsystem recipe values are checked against the tokens they read: `fontSize: "xxl"`, `paddingX: "huge"` and `background: "brand.nope"` fail naming the missing token. A colour value that names no palette (`"white"`) is still CSS.
  - **`defineTheme` is the default.** `refract create` (and `create-refract-theme`) write `export const raw = defineTheme({ … })`; the quickstarts and READMEs use it. `satisfies RawTheme` still works and checks the shape only.
  - **`refract create` takes any colour as its seed:** `oklch()`, `hsl()` and CSS keywords, not only hex and `rgb()`.
  - **Docs: modes or variants.** For independent axes such as size × tone, use modes (one class, `data-size` + `data-tone`), not a variant per pair. A new "Modes or variants?" section compares them.

## 0.1.63

### Patch Changes

- b2973d9: Typed token paths, opt-in. Output is unchanged.

  - **`defineTheme`.** Wrap a theme literal in `defineTheme({ … })` instead of `satisfies RawTheme`: every `ref("…")` / `{ ref: "…" }` path and every component composition field (`colors: "solid.primary"`) is checked against the theme by `tsc`, generated paths included (tones, steps, harmonies, scale steps, extras such as `text`, keyframes). A wrong one fails on its own line with `Unknown token path "…"`. The type never rejects a path the build has; a plain `string` path isn't checked.
  - **`types` in `theme.config`.** `refract build` writes the theme's token paths to a `.d.ts`; with it in the `tsconfig`, `ref()` accepts only those paths, with editor completion.
  - `ref()` keeps the literal path in its type (`{ ref: "colors.brand" }`). New exports: `defineTheme`, `TokenPaths`, `RecipePaths`, `RefractPaths`; `tokenPathsOf` / `tokenPathTypes` from `/build`.

## 0.1.62

### Patch Changes

- 5bc313d: Right-to-left support, rem font sizes, and prefixed globals variants. **This patch changes emitted output, and it's the last one that does:** every later patch leaves an unchanged theme's output byte-identical (this moves the line drawn in 0.1.61 by one release).

  - **Layout writes logical pairs (output change).** The container writes `margin-inline: auto` and `padding-inline` instead of the left and right longhands; the `paddingX` / `marginX` verbs write `padding-inline` / `margin-inline`, and `paddingY` / `marginY` write `padding-block` / `margin-block`. Both sides always had the same value, so pages look the same in either direction; now they're also right in vertical writing modes.
  - **`text-align` utilities gain `start` and `end` (new classes).** A theme with layout utilities gets `…-text-align-start` / `…-text-align-end` next to `left` / `center` / `right` / `justify`.
  - **An `rtl` / `ltr` state.** In recipe `states` and utility `states`: `{ state: "rtl", css: { transform: "scaleX(-1)" } }` → `.x:dir(rtl)`, written before every other state. CSS, SCSS and styled-components.
  - **Logical border sides.** A borders recipe's `side` takes `start` / `end` (`border-inline-start-*`, flipping in RTL) and `inline` / `block` (both edges of an axis).
  - **Font sizes are rem by default (output change).** `typography.fontSize` writes `1rem` where it wrote `16px` (÷ the `baseFontSize` option, 16), so text follows the reader's browser font size. Keep px with `fontSize: { unit: "px" }`. Other lengths stay px.
  - **`typography.fontSize.unit` is honoured.** It was read as a scale setting and ignored for output; `"px"` / `"rem"` now choose the unit. A `units: { "typography.fontSize": … }` build option still wins over it.
  - **Globals element variants are prefixed classes (output change).** `globals.elements.a.variants.subtle` writes `a.dt-subtle` (your prefix) instead of `a.subtle`, like every other class since 0.1.61; change `class="subtle"` to `class="dt-subtle"` in markup. CSS, SCSS and styled-components.
  - **DTCG profile: a rem type-scale base reads back.** A generated font-size scale written with a rem base no longer comes back as `NaN` steps.
  - Docs: a Right-to-left page on refract.style; the compound-variant matcher is off the roadmap (name each combination as a variant).

## 0.1.61

### Patch Changes

- a5e9043: Fixes from the second outside review. **This is the last patch that changes emitted output:** from 0.1.62 a patch leaves an unchanged theme's output byte-identical, and anything that changes it waits for 1.0.0.

  - **Layout class names (output change).** Layout's structural classes no longer repeat the group: `dt-layout-stacks-stack-row` → `dt-layout-stack-row`, `dt-layout-grids-grid-cards` → `dt-layout-grid-cards`, `dt-layout-container-container` → `dt-layout-container` (variants `dt-layout-container-<name>`). With `shortNames()`: `dt-stack-row`, `dt-grid-cards`, `dt-container`. Update your markup.
  - **Column classes carry the prefix (output change).** The column grid's children were bare (`span-6`, `md-6`, `offset-2`) and could clash with other CSS. They are now `dt-span-6`, `dt-md-6`, `dt-offset-2`, `dt-md-offset-2` (your prefix). A naming override can rename them with `kind: "columns"`. `theme.classes.layout.columns` maps the old keys to the new names.
  - **Colour typos warn.** A colour recipe value that names no palette and no CSS colour (`background: "brnad"`) was written as literal CSS without a word. It now warns `REFRACT_W_UNKNOWN_KEY` with the palette it probably meant; from 1.0 it fails. Output is unchanged.
  - **No `typescript` peer in `refract-mcp`.** The MCP server declared an optional `typescript` peer that 0.1.60 had already made unnecessary.

## 0.1.60

### Patch Changes

- 1dd482f: Refract no longer declares a `typescript` peer, so it installs next to TypeScript 6 or 7. A `.ts` config is loaded
  by Node's own type stripping when no usable `typescript` (5 or 6) is installed, and the vendored colour helper ships
  as JS. Packages no longer include source maps (core: 4.7 MB → 2.5 MB unpacked). New warning
  `REFRACT_W_MODE_SHADE`: a generated shade used by the theme keeps its default-mode value in a mode that changes its
  colour's base (from 1.0 it follows the mode). Output is unchanged.

## 0.1.59

### Patch Changes

- 45759a1: The documentation moved to https://refract.style: package `homepage` fields and README links point there.
- c3398a6: Warn `REFRACT_W_UNKNOWN_KEY` on a key nothing reads, with its path and the closest known key: at the top level,
  in `extends`, `components`, `globals` and `containers` entries, in layout's columns, container, grids and stacks,
  and in the recipe items and override entries of components, effects, animation and borders (globals elements: a
  key that isn't a CSS property). A breakpoint that isn't a number warns too. Output is unchanged; from 1.0 these fail.

## 0.1.58

### Patch Changes

- 625f6a2: Deprecations before 1.0 (each still builds exactly as before; removed at 1.0):

  - A recipe or globals element `states` **map** (`{ hover: { css } }`) warns `REFRACT_W_DEPRECATED`, naming the list to write instead.
  - The `pressed` state warns `REFRACT_W_DEPRECATED`: write `aria-pressed` (recipe states, `has`, utilities `states`).
  - `toDTCG(theme, { includeModel: true })` is the new name for `includeRecipes` (it stores the whole Model); `includeRecipes` still works and is marked `@deprecated`.
  - `PropertyOverride` is exported; the `PropertyResponsiveOverride` alias is marked for removal. The CSS adapter uses the new name.

## 0.1.57

### Patch Changes

- 71cd09f: - CSS: a scoped child theme under `reducedMotion` no longer rewrites every `motion-reduce` rule; its rules are marked `!important` like the parent's, so the unchanged ones drop out of the scoped file (a 0.1.55 regression).
  - CSS: `reducedMotion: "scoped"` writes the reduce block only for elements carrying one of the theme's classes (`:where([class^="df-"], [class*=" df-"])`, zero specificity), so a theme added to an existing app leaves the app's own animations alone. `true` keeps the blanket `*` rule.
  - Build: `refract build` removes the files the previous build wrote into `outDir` and this one didn't (an emptied split part, a trimmed component), listed in `outDir/.refract-build.json` per adapter, and reports them. `emitTheme` does the same with `removeStale: true` (off by default) and returns them as `removed`. A file the build didn't write is never touched.
  - npm keywords on the core and adapter packages.

## 0.1.56

### Patch Changes

- 7d03c28: - Each package's build removes `dist/` first, so stale chunks no longer ship (the core tarball carried a dozen old ones).
  - CSS writes every extra on a colour's base (`subtle`, a `{ ref }` one as `var(--…)`), not only `text`.
  - A derivation variant keeps its own `text` (`{ modifiers: [{ darken: 10 }], text: "#eee" }`) instead of the property's.
  - `{ ref, base }` on a variant or a mode fails with `REFRACT_E_VALIDATION` instead of dropping `base`.
  - `refract init` suggests `createCssAdapter(/* { prefix: "app" } */)`.
  - styled-components' `<GlobalStyle />` follows `modes.nesting`: outer modes' blocks first, and a mode listed before `theme` keeps its values under a `data-theme` set inside it (`:where([data-tone="danger"]) [data-theme="dark"]`), as in CSS.
  - Source maps no longer embed the sources (`sourcesContent`); stack traces still name the TypeScript files and lines. The core package drops from 12 to 4.5 MB unpacked.
  - `pnpm lint` works (ESLint 9 + typescript-eslint) and runs in CI; unused code it found is removed.

## 0.1.55

### Patch Changes

- a50a8de: - CSS adapter `minify: true`: the CSS without the whitespace and comments a browser doesn't need, in every output; values are never rewritten and `/*!` comments stay.
  - `createTheme` is typed by its adapter: `.json` is a `JsonDoc` with the JSON adapter, `.css` / `.scss` strings with CSS / SCSS, with no casts.
  - A build target's `trimComponents: true`: with `content` / `keep`, a component is written only when one of its classes is used, and then whole.
  - CSS and SCSS `colorScheme: "light-dark"`: each colour the theme mode changes is written once as `light-dark(<light>, <dark>)`, with `color-scheme` on `:root` and under `[data-theme]`. The theme mode must be exactly light and dark.
  - A recipe's `state: "motion-reduce"` (or `"motion-safe"`): a calmer form inside `@media (prefers-reduced-motion: …)`, after every state, and `!important` next to the CSS adapter's blanket `reducedMotion` rule.

## 0.1.54

### Patch Changes

- 8416ab4: Docs: `keep` without `content` is an allow-list (exactly those utility classes); a test pins the behaviour.
- 8416ab4: New state names for recipes and utilities: `open` (`[open]`), `placeholder` (`::placeholder`), and `data-<name>` / `data-<name>=<value>` for a component library's own state attribute.
- 8416ab4: Utility `states` take mode values (`dark`, `tone.danger`), `print`, `motion-reduce`, `motion-safe`, and `group-<state>` / `peer-<state>`; `stack: true` adds breakpoint × state classes and `containers` a class per container size. A `families` map entry narrows `states` and switches `breakpoints` / `containers` per family. JSON carries each class's mode, media, marker and container.

## 0.1.53

### Patch Changes

- 3ec57ba: Everything left from the coverage page and the engine backlog:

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

## 0.1.52

### Patch Changes

- 3ed9f98: Scoped child themes: `theme.override(partial, { scope: ".brand-x" })`, or `scope` next to `parent` in
  `theme.config.ts`, writes the child under a selector. The delta holds the variables that differ from the
  parent, every variable that reads them, and the changed rules (`.brand-x .df-…`). Mode blocks are written in
  every nesting order, and the OS dark block keeps its root anchor in `:where()` (ADR 0005).
  `{ selector, isolate: true }` writes the whole child under the selector. CSS supports `single` / `split`; SCSS
  writes one file with baked values. styled-components and JSON write the full child.

  Globals in their own sub-layer: with a `layer`, globals (element rules, resets) go in `<layer>.base`, declared
  first (`@layer x.base, x.components, x.utilities;`), and a `split` emit takes `base: "base.css"` for their own
  file. Themes without globals or without a layer are unchanged.

## 0.1.51

### Patch Changes

- 229768b: `forcedColors`: edge fixes are now written before focus fixes, so a focused part that also matches an edge
  rule at the same specificity (`.button:focus-visible` and `.button[aria-pressed="true"]`) shows its ring instead
  of the 1px edge. Applies to CSS, SCSS and styled-components (and to `within` rules); the adapter kit exports
  `isForcedColorsFocus` for the ordering.

## 0.1.50

### Patch Changes

- 579b7f5: `forcedColors`: a focus fix now also sets `outline-offset` (the focus rule's own, else `0`), so a ring on a part
  that also has an edge no longer inherits the edge's `-1px` and starts inside it. Clearer mode errors: an unknown
  mode says a registry map lists every mode the theme uses; the one-mode-per-token error shows the split (a brand
  on the palette steps, dark on the role tokens that point at them).

## 0.1.49

### Patch Changes

- 2879e47: New opt-in `forcedColors` option on the CSS, SCSS and styled-components adapters, for Windows High Contrast,
  which drops backgrounds and box-shadows. Refract reads the recipes and writes a `@media (forced-colors: active)`
  block: a rule that paints a background with no border or outline gets `outline: 1px solid transparent;
outline-offset: -1px` (an edge, nothing moves); a focus rule whose ring is a box-shadow with no outline gets a
  transparent outline as wide as the ring's widest layer. CSS and SCSS write one block outside the layer, in every
  file with recipe rules (each `components` file its own); styled-components ends each recipe with its own block.
  Globals and utility classes are left alone. The rule is shared from the adapter kit as `forcedColorsFix`.

## 0.1.48

## 0.1.47

## 0.1.46

### Patch Changes

- b22e0ff: The content scan's unknown-utility warning no longer flags Sass / Less variables (`$df-…`, `@df-…`) or
  mixin names (`@include df-…`), and `refract build` reports each file once per build instead of once per
  target.

## 0.1.45

### Patch Changes

- 71d6b45: Utility classes for blur and motion. `effects` gets `blur` and `backdrop-blur` from the `effects.blur`
  scale (`filter: blur(var(…))`; one filter per element). A new `motion` category: `transition` (the
  `effects.transitions` tokens), `duration`, `ease` and `delay` (transition-duration, -timing-function
  and -delay from the `animation` scales), and `transition-none` with `keywords: true`. The CSS
  adapter's `reducedMotion` block neutralises them. `shortNames()`: `df-blur-sm`, `df-backdrop-blur-sm`,
  `df-transition-slow`, `df-duration-fast`, `df-ease-in`, `df-delay-short`.

## 0.1.44

### Patch Changes

- 0ff2d22: Utility classes: `families` can be a map giving each family its own `include` / `exclude` (token paths
  or keyword names), narrowing after the category's. Spacing gets inset families (`inset`, `inset-x`,
  `inset-y`, `top`, `right`, `bottom`, `left`, `inset-start`, `inset-end`), and `keywords: true` adds
  `auto` to margins and insets. New opt-in keyword families: typography's `text-transform`,
  `text-decoration`, `font-style` and `white-space`; layout's `visibility` and `object-fit`; and a
  keyword-only `interaction` category (`cursor`, `pointer-events`, `user-select`). `shortNames()` names
  them all (`df-mx-auto`, `df-start-sm`, `df-uppercase`, `df-invisible`, `df-object-cover`, `df-select-none`).

## 0.1.43

### Patch Changes

- 758ed1e: A build's `content` scan now warns about names that look like utility classes but aren't any
  (`REFRACT_W_UTILITY_UNKNOWN`, one warning per file): a typo such as `df-p-smm`, or a token the theme
  doesn't have. Variables, mode attributes and keyframe names don't count; nothing is reported when the
  utility classes share no prefix.

## 0.1.42

### Patch Changes

- 39a49a4: Utility classes in SCSS and JSON. The SCSS adapter takes `naming` (the CSS adapter's `className`, so
  `shortNames()` works), splits its `layer` into `<layer>.components` and `<layer>.utilities` when the
  theme has utilities (the `$variables` stay outside both), takes a `utilities` file in `split` and
  `components` emit, and honours a build's `content` scan. The JSON adapter's utility rule-sets carry
  their `utility` address (family, token, state, breakpoint). Docs, website and skills describe utility
  classes as generated from the theme's tokens.

## 0.1.41

### Patch Changes

- 25adab5: Utility classes: short names and a content scan. `naming.className` sees utilities as `kind: "utility"`
  with their family, token, state and breakpoint; `shortNames()` from `@theme-registry/refract/naming`
  gives `df-p-md`, `df-md-p-lg`, `df-hover-bg-accent`, `df-flex` and short recipe classes
  (`df-button-solid`), with `rename` and `recipes: false`. A build target's `content` globs (and
  `refract build --content`) keep only the utility classes an app's files use; `keep` adds more.

## 0.1.40

### Patch Changes

- e3bb637: Utility classes generated from the tokens. A `utilities` block in the raw theme picks categories
  (spacing, colors, typography, borders, effects, sizing, aspect, layout keywords), with `families`,
  `include` / `exclude`, `states` and `breakpoints` (`min-width`). Classes are named
  `<prefix>-utilities-[<state|breakpoint>-]<family>-<token>` and read the token's variable, written in a
  fixed cascade order after the components. CSS: with `layer`, the theme goes in `<layer>.components` and
  the utilities in `<layer>.utilities`; `split` and `components` emit take `utilities: "<file>"`. SCSS and
  JSON carry them; styled-components skips them. Mistakes fail with `REFRACT_E_UTILITIES`. A theme without
  the block builds exactly as before.

## 0.1.39

## 0.1.38

### Patch Changes

- 2e7284a: Two authoring slips now fail the build with a clear message, instead of writing broken output or crashing.

  - **A subsystem recipe naming a token that doesn't exist.** A borders, colours, typography, effects or animation recipe field that names a missing variant (`width: "nope"`) or a colour by its short name (`color: "ink"`) used to write `var(borders.width.nope)` / `var(ink)`. It now fails the build, collect-all, naming the recipe, the field and what exists: `borders.box.default: 'border-width' reads 'borders.width.nope', which doesn't exist (known: "thick")`, or `… a colour is written in full: "colors.ink"`. A missing keyframe reads `names keyframe 'missing', which doesn't exist (known: "fadeIn")`. Components and globals already had this check.
  - **`modes` or `responsive` written as an object.** `modes: { dark: "#…" }` crashed with a bare `TypeError`. It now fails with `colors.accent: "modes" is a list of entries, not an object — write modes: [{ mode: "dark", base: … }]` (and the same for `responsive`).

  A child theme that removes a token a recipe still names reports it through the first check, with the removed path noted.

## 0.1.37

### Patch Changes

- 992a797: styled-components writes shadows, transitions and keyframes. Before, it silently dropped a declaration that referenced one: a focus ring's `box-shadow`, a card shadow, a spinner's `animation-name`.

  - **Shadow and transition tokens** are composed strings on the theme object (`theme.effects.shadowFocus`), with the same text as the CSS adapter's and colours resolved. When one of a shadow's colours has a dark value, the shadow gets a `theme.modes.dark` value too, and recipes switch to it like any other moded token.
  - **Keyframes** are written in the `GlobalStyle` as `@keyframes <prefix>-<name>`, named as the CSS adapter names them, and `animationName: ref("animation.keyframes.spin")` writes that name. A keyframe colour with a dark value reads a CSS variable that the `GlobalStyle` sets per mode, so the animation follows the theme. Render `<GlobalStyle />` once inside the provider.

  Adapter authors get `composeEffect` and `effectColors` from `@theme-registry/refract/adapter-kit`: the shadow, transition and gradient text the CSS adapter writes, with each colour written by a callback. The SCSS adapter now uses them too (same output).

## 0.1.36

### Patch Changes

- bd121ee: Fixes for output that was wrong or didn't compile, found on a full theme.

  - **Inline values are the base values.** Inline CSS (the `inline` option and the inline `components` files) baked whichever value was written last: a token with a dark value came out dark everywhere, a token with a toned or breakpoint value took that one. It now bakes the base `:root` value, and follows an alias of an alias (`link` → `accent` → `violet`) to the end.
  - **Column classes that start with a digit.** A `2xl` breakpoint wrote `.df-columns > .2xl-6`, which isn't a valid selector, so browsers dropped the rule and Sass refused the file. The selector now escapes the digit (`.\32 xl-6`) in CSS, SCSS and styled-components; the markup still writes `class="2xl-6"`.
  - **SCSS shadows, transitions and keyframes.** The SCSS output used `$…-effects-shadow-*` and `$…-animation-keyframes-*` without defining them, so it didn't compile. Shadow and transition tokens are now defined (the CSS adapter's text, colours as `$variables`, or baked when inline), `@keyframes` are written, and `animationName: ref("animation.keyframes.spin")` writes the keyframe's name. The per-component partial defines the colours a shadow or gradient reads first.
  - **Keyframes in `components` files.** The CSS `components` emit mode wrote `animation-name: var(animation.keyframes.spin)` and no `@keyframes`. A file now names the keyframe and carries its `@keyframes` (its colours join the variables file, or are baked when inline). SCSS does the same.

- 31a0b4f: `within` works in every output, with the same selectors as the CSS adapter. Before, SCSS, styled-components and the CSS `components` emit mode stopped the build.

  - **SCSS** nests the rule under the part with the parent selector: `.df-components-list-item:hover & { … }`, one parent per variant. Its `components` emit mode does the same.
  - **styled-components** nests it inside the recipe's `css` and finds the parent by Refract's class name. When a recipe uses `within`, the module exports a typed `classNames` (also on the runtime theme), and the app puts the class on the parent: `styled.li.attrs({ className: classNames.components.list.item })`. A dark value gets its own block, with the theme attribute above the parent.
  - **The CSS `components` emit mode** writes the rule in the part's own file (`list-title.css`).

  `has`, `target`, pseudo-elements, breakpoints and another component's recipe (`components:rating.root`) work in all of them. Adapter authors get `withinRecipes`, `withinOverridesOf` and `orderWithin` from `@theme-registry/refract/adapter-kit`, so a new output writes the same rules.

  Fix: the styled-components adapter's `language: "js"` output wrote `as const`, which isn't JavaScript; the `.js` files now parse.

## 0.1.35

### Patch Changes

- 704fbe2: Child themes: a parent plus only what changes, written three ways that merge the same way. `theme.override(partial)` on a built theme, `extendTheme(parent, ...patches)` on raw themes, and `parent` in `theme.config.ts` (a package name, a config-relative module or DTCG profile file, or a raw theme object), with `raw` holding only the changes.

  The merge: plain objects merge key by key to any depth, values and arrays replace (strings, numbers, `states` lists, `responsive`, `steps`, `ref()` / `local()` / `join()` / `{ external }`), and `null` removes. On a recipe variant's field `null` also keeps its meaning of "inherit nothing" (`variants: { flat: { borders: null } }`). A removal that breaks a reference fails the build and names what the child removed, including a recipe that still names a removed token, which would otherwise pass through as a CSS literal.

  **Breaking:** `override()` now merges to any depth. It used to replace a whole token or a whole recipe item, so `override({ colors: { primary: { base: "#e8590c" } } })` dropped the parent's `text` and authored `variants`, and a recipe item in the partial dropped the fields it didn't repeat. Those are now kept. To replace a token whole, write it as a bare value (`primary: "#e8590c"`), or remove what you don't want with `null`. A child is now built in full from the merged raw theme (about the cost of `createTheme`), and may set a root setting such as `colors.lightness` instead of failing. DTCG `"as": "themes"` child themes use the same merge.

## 0.1.34

### Patch Changes

- 45b173c: `layer` works with every emit mode. The CSS adapter wraps each emitted file (split, subsystem and per-component files) in the same cascade layer, so several files behave like one; the SCSS adapter wraps its rules files but not a `$variables` partial. A dotted name nests (`layer: "vendor.diffract"`), and `layer: { name, order }` also writes `@layer <order>;` first in every file, for a theme whose app owns every layer (a published package should leave the order to the app). `reducedMotion` now goes in the file with the animations (the split styles file, or the subsystem `animation` file); it fails clearly with the `components` mode. A bad layer name is a build error.

  `banner` on a build target starts every emitted stylesheet and module with `/*! <name> <version> | <license> | built with Refract <version> */`. `banner: true` reads the `package.json` closest to `outDir`, an object sets the fields, and a string is the exact text. JSON files, Sass partials, the guide and the preview get none, and no date or hash is added, so the output stays reproducible.

## 0.1.33

### Patch Changes

- e83e60d: Component-local variables and composite values. `vars: { on: ref("colors.accent") }` on a component item (or its states, responsive entries and variants) sets a variable that any item of the same component reads with `local("on")`; an unknown name is a build error, and the adapter writes the prefixed CSS name. `join("calc(-1 * ", ref("borders.width.thin"), ")")` puts tokens and variables inside a longer value, checked like any `ref()`. Both have JSON forms (`{ "local": "on" }`, `{ "join": [...] }`), work in the DTCG profile, and stay data in the JSON adapter.

  Fixes: SCSS interpolates a token inside a custom property (`--x: #{$dt-colors-accent}`; Sass doesn't evaluate a bare `$var` there). The DTCG profile reads a component's fixed `modes` and `mode` conditions. The CSS `components` files keep the text around a token when they inline its value (`blur(4px)`, not `4px`). A `css` or globals value that is an unknown object is a build error.

## 0.1.32

### Patch Changes

- 12698e8: A component item can fix modes for its own subtree: `header: { modes: { tone: "neutral", size: "sm" }, css: {…} }` gives the part what `data-tone="neutral" data-size="sm"` would, without that markup. CSS adds the part's class to each mode's variable blocks (dependents and breakpoint values included). styled-components writes the mode's variables first in the part's styles. JSON keeps `fixedModes` on the rule-set. SCSS has no token modes and ignores it. Non-theme modes only; the value must be known to the `modes` registry and used by some token.

## 0.1.31

### Patch Changes

- 01a36ea: CSS: a token declared on `:root` from another token now follows a mode on a subtree. A custom property's `var()` resolves where it's declared, so `--…-colors-fill: var(--…-colors-accent)` or a column gap from a gutter step kept the page's value inside a `data-*` subtree or a theme island. Such tokens are now written again under every mode block that re-values what they point at, with their breakpoint values. A token with its own value in another mode keeps it inside a theme island through a combined selector (`[data-tone="danger"] [data-theme="dark"]`). Themes without such chains emit the same CSS.

## 0.1.30

### Patch Changes

- f4b13d7: `layout.columns.gap` sets the space between columns and rows (a `gutters` step): `gap: "compact"` writes `column-gap` and `row-gap`, `gap: { x, y }` each, and a side left out isn't written (`gap: { y: "compact" }` is a row gap only). `gutter` is deprecated: it still builds with the same output (the column gap only) and adds a `REFRACT_W_DEPRECATED` warning to `theme.warnings`; it's removed at 1.0. `gap` and `gutter` together fail.

## 0.1.29

### Patch Changes

- 3d9d81c: `layout.columns` now writes the grid itself. The parent class `<prefix>-columns` sets up the grid (`size` tracks, the gutter as `column-gap`, the inset as `padding-inline`), every direct child takes the full row by default (`:where(.df-columns > *)`, zero specificity), and short child classes scoped under it set spans and offsets: `span-N` / `offset-N` at every width, `<bp>-N` / `<bp>-offset-N` from each breakpoint up (`.df-columns > .md-8`). **Replaces** the `<prefix>-layout-columns-col-<bp>-<n>` / `offset-<bp>-<n>` classes, which never laid anything out without a hand-written parent: use `<div class="df-columns"><main class="md-8">`. Offsets run `0…size − 1`; a breakpoint at width 0 adds no classes; a breakpoint named `span` or `offset` fails. The model gains `RuleSet.child` (also in the JSON output); the naming override sees the grid as `kind: "columns"`; styled-components nests the children in `recipes.layout.columns.grid`.

## 0.1.28

### Patch Changes

- b1280c1: Add `colors.lightness: [hi, lo]`, a theme-wide range numeric colour `steps` map into (label 0 → hi, 1000 → lo, linear between). Unset keeps the existing mapping. `override()` children inherit it and may not set it; the DTCG profile carries it.
- 611e589: A recipe state's `within` can name another component's recipe in the full form: `within: "components:rating.root"` (or `"components:rating.root.lg"` for one variant). The CSS adapter writes the rule for that recipe and each of its variants; an unknown component or recipe fails the build. Component variant rule-sets now carry `variantOf` in the Model and the JSON output.

## 0.1.27

### Patch Changes

- b121520: General modes: besides light/dark, a theme can switch tokens and recipes by any attribute in the
  markup, such as `data-tone="danger"` or `data-size="sm"`. A mode value is written `"<mode>.<value>"`;
  light/dark is the built-in mode `theme`, and its values stay bare (`"dark"`).

  ```ts
  colors: {
    danger: { base: "#c92a2a", modes: [{ mode: "dark", base: "#ffa8a8" }] },
    fill:   { base: "#4c6ef5", modes: [{ mode: "tone.danger", ref: "colors.danger" }] },
  },
  components: { recipes: { step: { root: {
    css: { padding: "8px" },
    states: [{ mode: "size.sm", css: { padding: "4px" } }, { mode: "size.sm", state: "hover", css: { padding: "3px" } }],
  } } } },
  // [data-tone="danger"] { --dt-colors-fill: var(--dt-colors-danger); }
  // .dt-components-step-root[data-size="sm"] { padding: 4px; }
  ```

  - **Tokens:** a property's `modes` list takes any mode. A token reacts to one mode (`theme` or one
    other); a toned value that must follow dark points at a token with a dark value. The nearest
    attribute wins, and `data-<mode>="default"` returns an area to the base values (`default` is reserved).
  - **Recipes:** `states` entries take a `mode` (or a list, all applying), alone or with a `state`, a `has`
    or a pseudo-element; the rule applies on the element itself. Rules on one class follow a fixed order:
    base, breakpoints, modes, states, mode + state, pseudo-elements, `within` — so hover wins over a mode.
  - **Registry:** the top-level `modes` takes a list (theme values, as before) or a map declaring every
    mode. New warnings in `theme.warnings` (printed by `refract build`): two modes setting one property,
    near-duplicate names, a mode named like an ARIA state.
  - **Adapters:** `modePrefix` on every adapter (`"df"` → `data-df-tone`, `data-df-theme`). CSS writes
    token and recipe modes; SCSS recipe modes; styled-components nests recipe mode blocks and backs toned
    tokens with CSS variables set by `<GlobalStyle />`; JSON gets a `modes` section and `mode` on
    overrides; the DTCG profile writes one resolver modifier per mode (`"mode": "tone"` in its marker; v1
    files read unchanged).
  - **Guide, preview, audit:** `llms.txt` / `manifest.json` list each mode with its attribute, values and
    recipes; the preview has a toggle per mode; `audit` scores each mode's colours on their own and
    against each theme value.
  - **Fixes:** a recipe variant's `states` and `responsive` entries now merge into the item's entry with
    the same full condition (`css` per property) instead of being appended; a dark token value at a
    breakpoint now applies (its block used to be written before the plain dark block).

## 0.1.26

### Patch Changes

- b87a55b: New `effects.gradient` token: linear, radial or conic gradients whose stops name colour tokens, so a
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

## 0.1.25

### Patch Changes

- 9e2bfd5: Every reference to a recipe names a variant with a dot, like a token path:
  `colors: "solid.primary.sm"`, `variant: "primary.sm"`, `within: "root.sm"`. The emitted class keeps the
  dash (`.t-colors-solid-primary-sm`), and the dash form is still accepted.

  A part can follow its root's variant: a state entry with `within` needs no `state` or `has` of its own,
  so `{ within: "root.sm", css: { width: "12px" } }` on a badge's `icon` emits
  `.t-components-badge-root-sm .t-components-badge-icon { width: 12px; }`.

## 0.1.24

### Patch Changes

- 445c75b: `disabled` now compiles to `:is(:disabled, [disabled])` instead of `[disabled]`, so a control disabled by
  a `<fieldset disabled>` ancestor gets its disabled look too. An element carrying the attribute still
  matches, and the specificity is unchanged. **Output change:** every `[disabled]` rule's selector changes.
- 445c75b: A variant's state entry now merges its `css` into the base recipe's matching state per property, like
  the root `css`. A variant that changes one declaration of `hover` keeps the base hover's other
  declarations instead of dropping them.

## 0.1.23

### Patch Changes

- 2acb640: Pseudo-elements: a `pseudo` block on component recipe items and globals elements.

  - `pseudo: { <name>: { css, states?, responsive? } }` next to `states` styles a part of the element
    (`::placeholder`, `::before`, …). Inside a block, `state` / `has` / `within` / `target` describe the
    element and the pseudo-element is written last: `.x[disabled]::placeholder`,
    `.root:has(:checked) .box::before`. Globals elements take the same block with flat declarations.
  - Names: `before`, `after`, `placeholder`, `selection`, `marker`, `first-line`, `first-letter`,
    `backdrop`, `file-selector-button`, and `range-thumb` / `range-track`, whose vendor selectors are
    written as separate rules.
  - A recipe variant carries its own `pseudo` delta, merged by name; `null` drops an inherited block.
  - New error `REFRACT_E_PSEUDO`: an unknown name, a `before` / `after` block without `content`, or
    `variants` / `pseudo` inside a block.
  - Adapter contract: optional `allowedPseudos` (next to `allowedStates`); `adapter-kit` adds
    `KNOWN_PSEUDOS`, `PSEUDO_SELECTORS`, `conditionSuffixes`, `elementConditionSuffix`, `pseudoSuffixes`.
    Subsystems opt in with `pseudo: true`.
  - CSS, SCSS and styled-components render every name; JSON keeps `pseudo` on each override; the DTCG
    profile schema and reader/writer carry the block. `RawTheme` types it (`PseudoName`) on components
    and globals only.

  Themes without `pseudo` emit byte-identical output.

## 0.1.22

### Patch Changes

- 0c98557: Fail loud on input that built silently wrong, from building Diffract on 0.1.21.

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

- 658f7cd: Small features asked for by Diffract.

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

## 0.1.21

### Patch Changes

- 555562f: `preview.html`: an aliased colour now shows its target's colour instead of a blank swatch (the alias
  path was written into the swatch's `background`), and is tagged **alias** rather than **gen**. Recipe
  specimens are clipped to their stage, so a layer that positions itself absolutely no longer escapes
  over the page.
- 2778e6b: Recipe states for design-system components. A list-form state entry now answers up to four
  questions: `state` (what the element is), `has` (what it contains), `within` (whose element it is)
  and `target` (which variant).

  - **State names**: a CSS state (`hover`, `focus`, `focus-visible`, `focus-within`, `active`,
    `checked`, `indeterminate`, `placeholder-shown`, `disabled`, `link`, `visited`) or `aria-<name>`
    for a WAI-ARIA state (`aria-selected` → `[aria-selected="true"]`). Anything else still fails the
    build. `pressed` is now an alias of `aria-pressed` and writes `[aria-pressed="true"]` (it wrote
    `[aria-pressed]`, which also matched `aria-pressed="false"`).
  - **`has`** (components): `has: "checked"` or `has: { state: "checked" }` → `:has(:checked)`, so a
    wrapper (a label, a field box) is styled from the control inside it. An entry needs `state`, `has`
    or both (`:hover:has(:checked)`).
  - **`within`** (components, CSS adapter): `within: "root"` applies the entry while a sibling recipe of
    the same component meets the condition — `.<group>-root:has(:checked) .<group>-tick` — including
    each variant of that recipe, and with `target` for one variant of the part.
  - The SCSS and styled-components adapters render the new states and `has`; they fail on `within`
    for now. The Refract DTCG profile reads and writes `has` and `within`.

  Themes that use none of these emit the same CSS as before, except `pressed`.

- 3fe83c9: `refract validate` now catches names that collide once written as CSS variables or classes — two token or recipe names that differ only in case, or `a-b` + `c` against `a` + `b-c` — with the same `REFRACT_E_NAMING` error `refract build` throws. Before, validate passed such a file and the build was the first to fail.

## 0.1.20

### Patch Changes

- 53b2543: `refract build` builds the child themes of a Refract DTCG profile's `"as": "themes"` modifiers instead of refusing the profile. The default context builds into each target's `outDir` as before; every other context builds into `<outDir>/<context>/` (`<modifier>-<context>` when there are several such modifiers) as a complete theme with the same class names and its own values. `loadConfig` returns the child themes as `themes`.
- 1ddc055: Read and write themes as Refract DTCG profile files: DTCG 2025.10 tokens plus one extension key, `com.theme-registry.refract.profile`, for what the spec can't express. Modes use the DTCG Resolver. The format is described by a JSON Schema, `schema/dtcg-profile/v1.json` in the package, also served at `https://theme-registry.github.io/refract/schema/dtcg-profile/v1.json`.

  - `raw` in a build config can be a profile file path: `raw: "./tokens/resolver.json"` (or a `.tokens.json`).
  - `./dtcg`: `importDTCGProfile(input)` and `fromDTCGProfile(input)` read a token file or `{ resolver, files }`; `toDTCG(raw, { profile: true })` writes a raw theme as profile files that read back into the same theme.
  - `./build`: `loadDTCG(path)` and `loadDTCGProfile(path)` read a resolver and its files from disk.
  - CLI: `refract tokens --profile` writes `resolver.json` plus token files; `refract validate <file>` reads and builds a profile and reports what it found.
  - New error code `REFRACT_E_PROFILE`.

  The `./dtcg` size budget moves from 10 KB to 19 KB gzip for the profile reader and writer. Plain `toDTCG(theme)` output is unchanged.

- f2839f3: Fail loud on input that used to be dropped or misread without an error. Each now throws a coded `RefractError`:

  - A typography recipe key that isn't a typography property, including a `css` block (`REFRACT_E_RECIPE_PROPERTY`). It used to be dropped.
  - A typography recipe value that names no variant of its property, e.g. `fontFamily: "Inter"`, or a property the theme doesn't define (`REFRACT_E_VARIANT_REF`). It used to emit an invalid `var(typography.fontFamily.Inter)`.
  - An unknown `layout` key such as `padding` (`REFRACT_E_LAYOUT`). It used to be dropped.

  A theme that hit any of these was already producing wrong or missing CSS, so it now fails at build time instead.

- 55857e6: Generator settings no longer show up as tokens. A colour's `lightenBy`, `darkenBy` and `harmony`, and the type scale's `ratio`, `precision`, `baseFontSize` and `unit`, were listed in `theme.tokens` (`colors.brand.lightenBy = 10`, `typography.fontSize.ratio = "major-third"`), so `toDTCG`, the MCP tools and the emitted manifest reported them as design tokens. They were never written to CSS, and the tokens they generate are unchanged.
- ca9e736: refract-mcp works with Refract DTCG profile files: a config whose `raw` is a profile path loads and reloads like any other, and the server also watches the profile's folder when it's outside the config's. `validateTheme` and `diffTheme` accept a candidate written as a profile (a token file, or `{ resolver, files }`). `loadConfig` returns the profile's absolute path as `profilePath`.
- 4577d7d: Raw themes can alias tokens. A `{ ref: "colors.accent" }` with no `modifiers` makes a property, a variant, a mode value or a responsive `base` the same token as its target:

  ```ts
  colors: {
    accent: { base: "#e64980", modes: [{ mode: "dark", base: "#f783ac" }] },
    highlight: { ref: "colors.accent" },
    link: { base: { ref: "colors.accent" }, variants: { hover: { ref: "colors.accent.dark" } } },
  }
  ```

  - The CSS adapter writes a live link, `--dt-colors-highlight: var(--dt-colors-accent);`, so the alias follows its target through dark mode, breakpoints and `override()`.
  - SCSS writes the target's value; styled-components writes it per mode; `toDTCG` writes a DTCG alias (`"{color.accent.base}"`).
  - `theme.tokens` keeps the link and the resolved value.
  - An alias can point across subsystems at a token of the same kind (`borders.radius.card → layout.spacing.md`). A missing target or a different kind of value is a validation error, a loop is `REFRACT_E_CYCLE`, and an aliased property can't generate its own tones or scale.

  A plain `{ ref }` used to be misread (as a variant it inherited the base and emitted a stray `…-ref` variable; as a base it emitted nothing). The core size budget moves from 30 KB to 31 KB gzip.

- 5040ea4: `toDTCG(theme)` and `refract tokens` now write DTCG 2025.10 value shapes:

  - a colour is a colour object, `{ colorSpace: "srgb", components: [...], hex: "#4dabf7" }` (with `alpha` when translucent), instead of a hex string;
  - a px or rem length, and each breakpoint, is `{ value, unit }` instead of `"16px"`;
  - a shadow is a layer object (an array for several layers) instead of a CSS string;
  - a single transition on `all` is `{ duration, delay, timingFunction }`; several parts, another property, or a non-bezier timing function keep the CSS text;
  - a group's base token is `$root` instead of `base`.

  Group names are unchanged. A length in a unit DTCG doesn't define (`em`, `%`) stays CSS text. `fromDTCG` / `importDTCG` read both the old and the new output. A script that reads `refract tokens` output and expects strings needs updating.

## 0.1.19

### Patch Changes

- 39752bd: Read DTCG 2025.10 documents on import.

  **2025.10 values are now understood.** Colour objects (`{ colorSpace, components, alpha?, hex? }`), `{ value, unit }` dimensions and durations, and font-weight names used to reach `fromDTCG` as objects and land in the raw theme as `"[object Object]"`. On a real Figma export most such values came out this way. They now parse into canonical shapes; 2024-draft strings parse into the same shapes, so both versions import the same way. `srgb`, `srgb-linear`, `hsl`, `hwb`, `oklab` and `oklch` convert natively; other colour spaces are read through their `hex` fallback.

  **`$root`, `$ref`, `$extends`, `$deprecated`.** A group's `$root` token was skipped, leaving every `{group.$root}` alias unresolved; it is now read as the group's `base`. JSON Pointer `$ref`s resolve (including into part of another value), `$extends` groups are deep-merged, and `$deprecated` and every tool's `$extensions` are kept.

  **New: `parseDTCGGraph(doc)`** on `@theme-registry/refract/dtcg` returns the parsed document as a token graph: typed tokens with canonical values, alias edges kept rather than flattened, and a diagnostic for anything the spec doesn't allow, where the old walker fell back silently (an untyped token used to be read as a colour). `parseDTCGDocument` is now a view over the graph. A `#/…` pointer to nothing is an error rather than an external alias.

  Mapping groups onto subsystems is unchanged, including its known limits (colour-name collisions, shadows that don't build). The `./dtcg` size budget rises from 4.5 KB to 7.5 KB gzip for the parser.

- 1bcf6a5: Import places each DTCG token on its own, reports what it did, and no longer invents colours.

  **Colours keep their groups.** A colour's group path is now its property and its name the variant (`panel.alert.danger.hover` → `colors.panel-alert-danger.hover`), so tokens no longer overwrite each other because they share a second path segment: `border.primary`, `brand.primary` and `panel.main` used to collapse into one property. A group with no `$root` or `base` member takes its `default` member as base, else its first member in name order.

  **New colour option `tones: false`.** It turns off the generated tones (the named `light`/`lighter`/`dark`/`darker` set and `steps`), leaving only the base and the variants you write. Every imported colour sets it, so an imported palette comes out exactly as designed, with no colours nobody chose.

  **Tokens are placed one by one.** `$type` decides first, then the words in the token's path: radius → `borders.radius`, padding and gap → `layout.spacing`, font size → `typography.fontSize`, blur → `effects.blur`, and so on. A group mixing colours and dimensions is split rather than sent whole to one subsystem. Lengths keep their unit (`1.5rem` stays `"1.5rem"` instead of becoming `24`).

  **Shadows build.** They are imported as structured layers whose colour is the imported colour they alias. Before, they were written as CSS strings, which `effects.shadow` rejects.

  **Text styles become typography recipes**, one class per DTCG `typography` token, instead of anonymous per-property variants.

  **New: `importDTCG(doc) → { raw, report }`.** The report lists where every token landed, every token left out and why, every base that had to be chosen, renames and parse diagnostics; `refract import` prints it. `fromDTCG` returns the same raw theme. The `./dtcg` size budget rises to 9 KB gzip.

- 8a76d77: Importers are pluggable: change one placement rule without forking the rest.

  **New: `defineImporter({ name, version, extends?, parse?, place?, value?, finalize? })`.** Each hook you leave out comes from the importer you extend (default `dtcgImporter`, the rules `refract import` has always used); each hook you write receives that importer's hook as `next`, so it handles its own case and hands the rest back. Pass the result as `importDTCG(doc, { importer })` or `fromDTCG(doc, { importer })`.

  **New: `refract import tokens.json --importer <dtcg | ./path/to/importer.ts>`.** A path loads a `.ts`/`.mjs`/`.js` module whose default export is an importer. The generated `theme.raw.ts` now says which importer produced it.

  **The report stays complete whatever the hooks do.** The engine, not the hooks, collects members, picks bases, renames collisions and writes the report: a token no hook places, or whose value comes back empty, is listed in `unmapped`. Composite tokens (shadow, typography, border, transition) are read after every other token, so `ctx.placed(id)` returns final paths.

  **Experimental.** The importer contract may change in a patch release while it settles; a breaking change bumps `IMPORTER_CONTRACT_VERSION`. DTCG import with the default importer stays Stable. The full reference is in `docs/extending.md` ("Writing an importer") and on the site's DTCG page.

  **Versioned like adapters.** An importer pins `version` (`IMPORTER_CONTRACT_VERSION`, now `1`); one written against another version throws the new `REFRACT_E_IMPORTER`.

  The default importer's output is unchanged; `report.bases` is now listed in property order. The `./dtcg` size budget rises to 10 KB gzip.

## 0.1.18

### Patch Changes

- 1168dec: Round filled specimens, and make it obvious which string is a class name and what it is for.

  **Filled specimens are rounded.** A square-cornered swatch reads as a flush block, and a `colors.border` rule-set in particular needs the curve for its stroke to be legible as a border rather than as a frame around the stage. The radius is written with `:where()`, giving it **zero specificity** — a theme that declares its own `border-radius` overrides it without a fight, which matters because the radius is the theme's business, not the preview's.

  **The class name is now labelled.** Each specimen printed two monospace strings — a token address and a class name — with nothing saying which one you type into markup. The class now carries a `CLASS` chip beside it, so the two can't be confused.

  **Each section says what its classes are applied to**, once per section rather than per card, since the answer is a property of the subsystem: colours go on the element you want coloured (and a `border` rule-set carries only the colour, so pair it with a width); layout goes on the container rather than its children; components go on the component root, and a composed recipe emits a class **list** whose order matters.

## 0.1.17

### Patch Changes

- 42b0ee8: Draw lengths at true size, and separate `base` from its variants everywhere.

  **Scaling every set so its largest member fills the row was a lie about magnitude.** An 80px spacing drawn ~900px wide reads as ten times its value, and `4px` vs `8px` became indistinguishable from `40px` vs `80px` — the bars were identical in both cases. Lengths are now drawn at **true size**, so a specimen can be held against a ruler, which is the entire point of a measure. The plate says `true scale`.

  Proportional scaling remains only where true size is impossible — breakpoints run to 1280px in a column a fraction of that — and those plates say `scaled to fit` instead, so a reader is never left to assume.

  **`base` is now separated from its variants**, as colour families already did it. The base is the unit its variants are derived from; presenting it as the first row of an undifferentiated list hides that relationship entirely. Spacing, sizes, gutters, typography, radius, border widths, shadows and any unmapped group now band their base under a `Base` label with `Variants` beneath.

## 0.1.16

### Patch Changes

- bbb64ad: Render layout recipes in the idiom their own section already uses for tokens.

  `layout.spacing` tokens get purpose-built demos — a hatched inset with a solid core, a row of blocks with a gap between them. The **recipes made of those same tokens** were rendering as bare boxes: a padding rule-set with no contrast between inset and content, and a `gap` rule-set showing nothing whatsoever, because `gap` does literally nothing on an element with a single child.

  A layout recipe now borrows that idiom. Its real class still carries the measure; the preview supplies only what makes the measure legible — a content box for an inset, `display:flex` plus sample items for a gap — and discloses that it did, as with the colour-companion affordances.

  A rule-set that also sets a width, height or margin is a **structure** rather than a measure — a centring container, a grid — so it keeps its natural size and gets no demo. That distinction is what stops a `layout.container` from being drawn as a hatched swatch.

  **Gutters render as the space between content tracks.** A gutter is defined by what it separates — "spacing between content tracks, created in grid, flex and multi-column layout via `column-gap` / `row-gap` / `gap`" — and a bar gives the magnitude without the meaning. The specimen now draws three real content tracks with the gutter hatched between them, so `32px` and `16px` are read as different separations rather than different bar lengths, and a `0` gutter correctly shows tracks touching. The plate carries the definition. `sizes` is a magnitude rather than a separation, so it keeps its bar.

## 0.1.15

### Patch Changes

- 2520506: Make `preview.html` aware of CSS properties that paint nothing on their own, and stop presenting comparable colour recipes two different ways.

  **`border-color` was rendering as a blank box.** A `colors.border` recipe emits exactly one declaration — `border-color` — and `border-style` initially resolves to `none`, so nothing was drawn at all. The specimen now supplies the missing companion (`border-style` + `border-width`) so the declared colour can be seen, and **says on the page that it did**, because a reader must never conclude their theme sets a 3px border when the preview added it. The emitted stylesheet is untouched; this is a specimen affordance only. The same applies to `outline-color`, `text-decoration-color` and `column-rule-color`, and to the symmetric case where a rule-set sets a width but no style.

  **`colors.surface` and `colors.container` looked unrelated.** Both are background + foreground pairings, but `container` declares states, which routed it to the state matrix where cells rendered at text size — so one appeared as full swatches and the other as tiny blobs, for no reason a reader could see. Matrix cells now get the same swatch treatment as the grid.

  **Filling is for rule-sets that express a value, not for components.** A `components` recipe is shown at whatever size it really is, even when that is text-sized, because that is the truth about the recipe; stretching a button to fill its stage would misrepresent it.

  A rule-set that emits no declarations and composes nothing now says so rather than rendering an unexplained empty box.

## 0.1.14

### Patch Changes

- dd07f1c: Render each subsystem's recipes inside its own section, in that section's context.

  Every rule-set previously landed in one "Components" section at the foot of the page, so a `colors.solid` recipe — which is part of the colour story and made of the very palette above it — was read twenty plates away under a heading that didn't describe it. Recipes now file to their subsystem's section: `colors.*` beside the palette, `layout.*` with spacing, `borders.*`/`effects.*` with shape, `animation.*` with motion, `typography.*` with the type scale. Only genuinely composed rule-sets stay in Components, which is the honest home for "a thing built out of the others".

  A section now earns its place on tokens **or** recipes, so a subsystem that declares rule-sets but contributes no tokens of its own still appears. Section pills and rail counts report both. The "no recipes yet" notice stays in one place rather than repeating per section.

  Also fixes long token paths overflowing their swatch chips instead of wrapping.

## 0.1.13

### Patch Changes

- d963a5e: Fix unstyled plates in `preview.html`, and let a dimensionless recipe fill its stage.

  **Regression fix (shipped in 0.1.12).** The paper-and-cards rewrite renamed `.rfp-plate*` to `.rfp-card*` in the stylesheet but only updated the palette renderer, so the shared `plate()` helper kept emitting the old names. Eighteen elements — every plate below the palette — rendered with no CSS at all: no card, no spacing between a plate's name and its subtitle. Valid HTML, silently unstyled, which is why nothing caught it. A test now asserts that every `rfp-` class the page emits is also defined in the stylesheet it ships.

  **Dimensionless recipes fill their stage.** A pure colour recipe (`background` + `color`, nothing else) has nothing to size it, so it collapsed to a text-sized blob adrift on a large stage — which tells you almost nothing about the colour. Those now stretch edge to edge and read as a swatch. Recipes that size themselves are untouched, because that size is the thing being shown; composition is followed, so a variant that declares nothing but references a recipe with padding still keeps its natural size.

  The modes, base-elements and components section heads also now use the same heading + count pill as every other section, rather than a leftover eyebrow style that no longer had CSS behind it.

  **Every colour family gets its own card.** Previously only families with a numeric ladder did; everything else was merged into one "Semantic" grid, so three unrelated families ran together as fifteen undifferentiated chips — losing exactly the separation that makes a swatch sheet readable. Each family now shows its base swatch (carrying the WCAG readout for its declared `text` pairing), its ladder if it has one, and its own members. Only a family with no variants at all joins a shared "Single tokens" grid, since a whole card for one chip is waste.

  Contrast is now computed at **build time** rather than by a script in the page, so the readout can't drift from the swatch it sits on and the page is complete without JavaScript. Unmapped dimension tokens (breakpoints among them) render as scaled bars instead of bare labels — a dimension has magnitude, so the specimen should show magnitude.

## 0.1.12

### Patch Changes

- d1b737b: Rebuild `preview.html` as paper and cards, and commit it to a light sheet.

  The page is now a light paper with each plate as a white card, rather than a white ground with grey panels that left every plate flush and weightless — palettes in particular ran together. Colour becomes **one card per family**: a large base swatch, the family's lightness ladder, then its declared members, so separation comes from the card edge instead of a hairline rule.

  New on the page:

  - **A masthead in the theme's own first palette**, carrying headline counts — tokens, subsystems, recipes + elements, emitted size, and a **WCAG pass ratio** across declared `text` pairings. It is the one place the chrome takes a hue, and it takes the theme's rather than asserting one.
  - **An index cover** built from the sections that actually rendered, so it is the shape of the theme rather than a fixed contents list.
  - **`src` / `gen` provenance tags** — whether you authored a value or refract synthesised it. This is read from the model, not the token export: a literal `Ref` carries `value` while a derived one carries `ref`/`fn`/`modifiers`, and the DTCG export resolves both down to literals.
  - **Count pills** on every section head.

  **The sheet is deliberately light-only.** Colour cannot be judged against a moving backdrop — the same swatch reads lighter and more saturated on dark, which is why swatch books are printed on white. A flipping sheet would also add a second variable: you could no longer tell whether a swatch changed because the _theme's_ mode changed or because the page did. The appearance control moves the specimen; the sheet stays paper. The theme's own `prefers-color-scheme` rules still apply to what is being previewed.

## 0.1.11

### Patch Changes

- 821d673: Make `preview.html` fill the viewport.

  The page capped itself at 1260px while painting its background only on its own shell, so on a wide screen it floated as a panel over an unpainted body — with mismatched bands down both edges. Three causes, all fixed: the width cap is gone (the shell is now `width:100%` + `min-height:100vh`, so the ground covers the viewport), the UA's default 8px body margin is reset, and the page declares `color-scheme: light dark` so the browser's own canvas and scrollbars match in dark mode.

  The two document-level rules are written with `:where()`, giving them zero specificity — a theme's own `globals` rules still win, so the chrome never outranks the theme it is displaying. Per-element measure caps (prose at 64ch, leading samples at 52ch) are unchanged, so text stays readable at any window width while ladders, the state matrix and the swatch grid get the room they were being denied.

## 0.1.10

### Patch Changes

- bac693a: Fix two ways `preview.html` misrepresented a theme's palette, both found by rendering a real theme in a browser rather than by reading the code.

  **The base-rung marker never fired, and the page claimed otherwise.** The palette note read "the marked rung is the family's `base`", but the marker was chosen by comparing the base's hex against each rung's hex. A numeric `steps` ladder is an absolute lightness scale (`L = (1000 − label) / 10`) and refract deliberately does **not** snap the seed onto it — `refract create` reports where a seed lands rather than moving it — so that equality essentially never held and nothing was ever marked. The preview now finds the nearest rung by OKLCH lightness and says where the base _lands_ (`#14b8a6` → `lands ≈ 300`), which is both true and the question a reader actually has.

  **Contrast was scored on tokens that never declared a pairing.** Every member of a colour family was rendered against the family's `text`, including synthesized tints like `brand.dark` and `surface.lighter`. Those were never meant to carry that text, so the page filled with `fail` badges that read as a defect in the user's theme when nothing was wrong. Contrast is now scored only where the pairing is genuinely declared — the family base against its own `text` — and derived tints render as plain swatches.

## 0.1.9

### Patch Changes

- 87374bd: Redesign `preview.html` as a proper style guide.

  The first version was a token dump: a flat row per token, one at-rest specimen per recipe, and chrome that competed with the theme's own colours. It now reads as a specimen sheet — sticky section rail with counts, colour families as contiguous ladders with live WCAG contrast readouts on each `text` pairing, the type ramp set in its own sizes, leading shown on wrapped text, spacing rendered as a measure _and_ as an applied inset and gap, and a copy-on-click identifier beside every specimen. Sections appear only when the theme actually has tokens of that kind, and full DTCG coverage means `lineHeight`, `letterSpacing`, `borderWidth`, `borderStyle`, `outlineOffset`, `blur`, `opacity`, `zIndex`, `gutters`, `sizes`, `aspectRatio` and `transition` now all appear; an unrecognized group still renders rather than being dropped.

  Three additions show what only a compiler's specimen sheet can:

  - **State matrix.** Recipe states render side by side instead of on hover. A CSS pseudo-class can't be triggered from markup, so the CSS adapter emits parallel pinnable rules (`.cls.rfp-s-hover`) that are inlined into the page — and deliberately never added to the emitted stylesheet a consumer ships.
  - **Appearance-mode diff.** A table of the tokens that actually carry an override, base value → override value. The toggle shows the result; this shows the cause.
  - **Composition breakdown.** A component's class list split into its parts, each attributed to the recipe it came from.

  Bare elements themed by the `globals` subsystem get their own prose specimen, since they carry no class at all. `PreviewDescriptor` gains five optional fields for this (`tokenName`, `states`, `statePinClass`, `statePinCss`, `composition`); all are optional, so the adapter contract stays additive.

  Two legibility bugs fixed along the way: specimen geometry used the page ground on a barely-different stage, which made radius, border and padding specimens near-invisible in dark mode, and the chrome assumed a light theme. Geometry now uses a dedicated mid-tone that reads at the same weight on both grounds.

## 0.1.8

### Patch Changes

- 9316e60: Add `preview` — an opt-in, human-facing `preview.html` specimen of a built theme, the audience-flipped sibling of `guide`.

  Set `preview: true` on any emit target and `refract build` writes a rendered page into that target's `outDir`: colour swatches, the type ramp, spacing, radii, shadows, borders and breakpoints, plus every recipe rendered on its real class list. Stylesheets are inlined by default, so the page is a single self-contained file that survives being moved or forwarded (`inline: false` emits relative `<link>`s instead). A theme with appearance modes gets a light/dark toggle; one with breakpoints gets frame-width buttons.

  Token plates come from the format-neutral token export, so **every** adapter — including third-party ones — gets them with no code change. Live recipe plates need output a browser can load as-is, described by a new optional `describePreview(plan, files)` on the adapter contract. The CSS adapter implements it for all four emit modes (honoring `split`'s load-order contract and `components`' own-class markup); the SCSS, styled-components and JSON adapters explain why a live render isn't possible and the page degrades to tokens-only rather than showing unstyled boxes.

  `describePreview` is optional with no default, so the adapter contract stays additive — an existing third-party adapter keeps compiling and still produces a useful preview.

  Also constrain the optional `typescript` peer to `>=5.0.0 <6` (on both `refract` and `refract-mcp`) and fail loud when a resolved `typescript` doesn't expose the compiler API. `npm i -D typescript` now resolves to 7.x, whose main entry exports only `{ version, versionMajorMinor }` — the compiler API moved behind `./unstable/*`. Previously every `.ts` `theme.config` (and the `helpers` vendoring opt-in) died on the opaque `Cannot read properties of undefined (reading 'ESNext')`; it now throws an error naming the installed version, the missing entry points, and the two ways out (`typescript@5`, or a `.mjs`/`.js` config, which never loads typescript at all).

## 0.1.7

## 0.1.6

### Patch Changes

- 5a8f126: Fix `__dirname is not defined` when the `./build` subpath is used from an ESM consumer. Package-root
  discovery defaulted to `__dirname`, which only exists in the CJS bundle — so `runInit`, `runCreate`
  and `runSkillsInstall` all threw for ESM callers. It went unnoticed because the only consumer was
  refract's own CLI, which ships as CJS.

## 0.1.5

### Patch Changes

- 6a87cb1: Clearer prompts in `refract create` (and `npm create refract-theme`, which shares them). Multi-selects
  now draw a `❯` cursor alongside `[✓]`/`[ ]` checkboxes, so focus and selection are separate signals —
  previously only the label was bolded and it was hard to tell which row the keys would act on. The
  harmony prompt shows the actual derived hues as colour swatches, and option hints align into a column.

## 0.1.4

### Patch Changes

- e6861d2: Interactive prompts now respond to arrow keys. `refract create` (and `npm create refract-theme`,
  which shares the interview) navigates with ↑/↓, toggles multi-selects with space, `a` for all/none,
  and Enter to confirm — instead of typing option numbers. Falls back to the numbered prompts when a
  terminal refuses raw mode, and still takes defaults with no TTY at all.

## 0.1.3

### Patch Changes

- 1c439a1: Add `refract create` — generate a complete `RawTheme` from one seed colour, with a WCAG contrast pass
  that runs before the file is written. `refract init` now detects an existing `theme.raw.*` and writes
  a config that imports it instead of carrying its own starter palette (unchanged when no theme is
  found). Ships the `theme-scaffold` skill.

## 0.1.2

### Patch Changes

- Fail loud on bad input: `refract diff` rejects a mis-shaped candidate (e.g. a `defineConfig` passed where the raw theme was wanted) with a coded `REFRACT_E_RAW_SHAPE` — via a new exported `assertRawTheme` guard — instead of emitting a nonsense "everything removed" diff at exit 0. The CLI now surfaces a `RefractError`'s stable `code` and its collect-all failures. The `refract init` starter palette is retuned so it passes its own WCAG `audit` (all pairings clear AA). Skill docs links repointed to canonical URLs so they resolve once installed.

## 0.1.1

### Patch Changes

- Add a package README so the npm page renders documentation.

## 0.1.0

Initial public release.

- **Monorepo split.** Core ships zero adapter implementations — every adapter is its own installable
  package (`@theme-registry/refract-css`, `-styled-components`, `-scss`, `-json`). Core keeps
  everything adapter-_enabling_: the `createTheme` / `defineAdapter` / `ThemeAdapter` contract, the
  Model / RawTheme types, DTCG interop (`./dtcg`), OKLCH color-math (`./color-math`), the shared naming
  helpers (`./adapter-kit`), and the `refract` CLI.
- **Unified override grammar.** `modes`, `states`, and `responsive` are three arrays of overrides over
  one shared spine (WHEN · WHERE · WHAT), with cross-property derivations, a `target` write-channel, a
  top-level `modes` registry (undeclared modes throw), and colour derivation via a `modifiers` chain.
  `toDTCG(theme, { includeRecipes: true })` round-trips the whole Model losslessly via the
  `com.theme-registry.refract` extension.
- Eight subsystems (colors · typography · layout · effects · borders · animation · globals ·
  components), numeric scale synthesis, container queries, a WCAG contrast `audit`, structured
  `RefractError` codes with collect-all validation, and immutable `override()` child themes.
