# @theme-registry/refract-css

## 0.1.66

### Patch Changes

- Updated dependencies [cf17187]
  - @theme-registry/refract@0.1.66

## 0.1.65

### Patch Changes

- Updated dependencies [4bc0af7]
  - @theme-registry/refract@0.1.65

## 0.1.64

### Patch Changes

- Updated dependencies [21c076e]
  - @theme-registry/refract@0.1.64

## 0.1.63

### Patch Changes

- b2973d9: Typed token paths, opt-in. Output is unchanged.

  - **`defineTheme`.** Wrap a theme literal in `defineTheme({ … })` instead of `satisfies RawTheme`: every `ref("…")` / `{ ref: "…" }` path and every component composition field (`colors: "solid.primary"`) is checked against the theme by `tsc`, generated paths included (tones, steps, harmonies, scale steps, extras such as `text`, keyframes). A wrong one fails on its own line with `Unknown token path "…"`. The type never rejects a path the build has; a plain `string` path isn't checked.
  - **`types` in `theme.config`.** `refract build` writes the theme's token paths to a `.d.ts`; with it in the `tsconfig`, `ref()` accepts only those paths, with editor completion.
  - `ref()` keeps the literal path in its type (`{ ref: "colors.brand" }`). New exports: `defineTheme`, `TokenPaths`, `RecipePaths`, `RefractPaths`; `tokenPathsOf` / `tokenPathTypes` from `/build`.

- Updated dependencies [b2973d9]
  - @theme-registry/refract@0.1.63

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

- Updated dependencies [5bc313d]
  - @theme-registry/refract@0.1.62

## 0.1.61

### Patch Changes

- a5e9043: Fixes from the second outside review. **This is the last patch that changes emitted output:** from 0.1.62 a patch leaves an unchanged theme's output byte-identical, and anything that changes it waits for 1.0.0.

  - **Layout class names (output change).** Layout's structural classes no longer repeat the group: `dt-layout-stacks-stack-row` → `dt-layout-stack-row`, `dt-layout-grids-grid-cards` → `dt-layout-grid-cards`, `dt-layout-container-container` → `dt-layout-container` (variants `dt-layout-container-<name>`). With `shortNames()`: `dt-stack-row`, `dt-grid-cards`, `dt-container`. Update your markup.
  - **Column classes carry the prefix (output change).** The column grid's children were bare (`span-6`, `md-6`, `offset-2`) and could clash with other CSS. They are now `dt-span-6`, `dt-md-6`, `dt-offset-2`, `dt-md-offset-2` (your prefix). A naming override can rename them with `kind: "columns"`. `theme.classes.layout.columns` maps the old keys to the new names.
  - **Colour typos warn.** A colour recipe value that names no palette and no CSS colour (`background: "brnad"`) was written as literal CSS without a word. It now warns `REFRACT_W_UNKNOWN_KEY` with the palette it probably meant; from 1.0 it fails. Output is unchanged.
  - **No `typescript` peer in `refract-mcp`.** The MCP server declared an optional `typescript` peer that 0.1.60 had already made unnecessary.

- Updated dependencies [a5e9043]
  - @theme-registry/refract@0.1.61

## 0.1.60

### Patch Changes

- 1dd482f: Refract no longer declares a `typescript` peer, so it installs next to TypeScript 6 or 7. A `.ts` config is loaded
  by Node's own type stripping when no usable `typescript` (5 or 6) is installed, and the vendored colour helper ships
  as JS. Packages no longer include source maps (core: 4.7 MB → 2.5 MB unpacked). New warning
  `REFRACT_W_MODE_SHADE`: a generated shade used by the theme keeps its default-mode value in a mode that changes its
  colour's base (from 1.0 it follows the mode). Output is unchanged.
- Updated dependencies [1dd482f]
  - @theme-registry/refract@0.1.60

## 0.1.59

### Patch Changes

- 45759a1: The documentation moved to https://refract.style: package `homepage` fields and README links point there.
- Updated dependencies [45759a1]
- Updated dependencies [c3398a6]
  - @theme-registry/refract@0.1.59

## 0.1.58

### Patch Changes

- 625f6a2: Deprecations before 1.0 (each still builds exactly as before; removed at 1.0):

  - A recipe or globals element `states` **map** (`{ hover: { css } }`) warns `REFRACT_W_DEPRECATED`, naming the list to write instead.
  - The `pressed` state warns `REFRACT_W_DEPRECATED`: write `aria-pressed` (recipe states, `has`, utilities `states`).
  - `toDTCG(theme, { includeModel: true })` is the new name for `includeRecipes` (it stores the whole Model); `includeRecipes` still works and is marked `@deprecated`.
  - `PropertyOverride` is exported; the `PropertyResponsiveOverride` alias is marked for removal. The CSS adapter uses the new name.

- Updated dependencies [625f6a2]
  - @theme-registry/refract@0.1.58

## 0.1.57

### Patch Changes

- 71cd09f: - CSS: a scoped child theme under `reducedMotion` no longer rewrites every `motion-reduce` rule; its rules are marked `!important` like the parent's, so the unchanged ones drop out of the scoped file (a 0.1.55 regression).
  - CSS: `reducedMotion: "scoped"` writes the reduce block only for elements carrying one of the theme's classes (`:where([class^="df-"], [class*=" df-"])`, zero specificity), so a theme added to an existing app leaves the app's own animations alone. `true` keeps the blanket `*` rule.
  - Build: `refract build` removes the files the previous build wrote into `outDir` and this one didn't (an emptied split part, a trimmed component), listed in `outDir/.refract-build.json` per adapter, and reports them. `emitTheme` does the same with `removeStale: true` (off by default) and returns them as `removed`. A file the build didn't write is never touched.
  - npm keywords on the core and adapter packages.
- Updated dependencies [71cd09f]
  - @theme-registry/refract@0.1.57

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
- Updated dependencies [7d03c28]
  - @theme-registry/refract@0.1.56

## 0.1.55

### Patch Changes

- a50a8de: - CSS adapter `minify: true`: the CSS without the whitespace and comments a browser doesn't need, in every output; values are never rewritten and `/*!` comments stay.
  - `createTheme` is typed by its adapter: `.json` is a `JsonDoc` with the JSON adapter, `.css` / `.scss` strings with CSS / SCSS, with no casts.
  - A build target's `trimComponents: true`: with `content` / `keep`, a component is written only when one of its classes is used, and then whole.
  - CSS and SCSS `colorScheme: "light-dark"`: each colour the theme mode changes is written once as `light-dark(<light>, <dark>)`, with `color-scheme` on `:root` and under `[data-theme]`. The theme mode must be exactly light and dark.
  - A recipe's `state: "motion-reduce"` (or `"motion-safe"`): a calmer form inside `@media (prefers-reduced-motion: …)`, after every state, and `!important` next to the CSS adapter's blanket `reducedMotion` rule.
- Updated dependencies [a50a8de]
  - @theme-registry/refract@0.1.55

## 0.1.54

### Patch Changes

- 8416ab4: With `modes.nesting`, the theme on the root (the OS preference, or `data-theme` on `<html>`) is around every mode whatever the declared order: a mode listed before `theme` and set on a wrapper now turns dark on a dark OS.
- 8416ab4: `shareVariantBase: true` writes the declarations a component's consecutive variants share once, under a selector list, and only each variant's differences. States, modes and breakpoints are untouched. Off by default.
- 8416ab4: Utility `states` take mode values (`dark`, `tone.danger`), `print`, `motion-reduce`, `motion-safe`, and `group-<state>` / `peer-<state>`; `stack: true` adds breakpoint × state classes and `containers` a class per container size. A `families` map entry narrows `states` and switches `breakpoints` / `containers` per family. JSON carries each class's mode, media, marker and container.
- Updated dependencies [8416ab4]
- Updated dependencies [8416ab4]
- Updated dependencies [8416ab4]
  - @theme-registry/refract@0.1.54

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

- Updated dependencies [3ec57ba]
  - @theme-registry/refract@0.1.53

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

- Updated dependencies [3ed9f98]
  - @theme-registry/refract@0.1.52

## 0.1.51

### Patch Changes

- 229768b: `forcedColors`: edge fixes are now written before focus fixes, so a focused part that also matches an edge
  rule at the same specificity (`.button:focus-visible` and `.button[aria-pressed="true"]`) shows its ring instead
  of the 1px edge. Applies to CSS, SCSS and styled-components (and to `within` rules); the adapter kit exports
  `isForcedColorsFocus` for the ordering.
- Updated dependencies [229768b]
  - @theme-registry/refract@0.1.51

## 0.1.50

### Patch Changes

- Updated dependencies [579b7f5]
  - @theme-registry/refract@0.1.50

## 0.1.49

### Patch Changes

- 2879e47: New opt-in `forcedColors` option on the CSS, SCSS and styled-components adapters, for Windows High Contrast,
  which drops backgrounds and box-shadows. Refract reads the recipes and writes a `@media (forced-colors: active)`
  block: a rule that paints a background with no border or outline gets `outline: 1px solid transparent;
outline-offset: -1px` (an edge, nothing moves); a focus rule whose ring is a box-shadow with no outline gets a
  transparent outline as wide as the ring's widest layer. CSS and SCSS write one block outside the layer, in every
  file with recipe rules (each `components` file its own); styled-components ends each recipe with its own block.
  Globals and utility classes are left alone. The rule is shared from the adapter kit as `forcedColorsFix`.
- Updated dependencies [2879e47]
  - @theme-registry/refract@0.1.49

## 0.1.48

### Patch Changes

- @theme-registry/refract@0.1.48

## 0.1.47

### Patch Changes

- f9f7aee: styled-components: a breakpoint that isn't an identifier is read as `theme.media["2xl"]`, and a digit-led
  column class (`.\32 xl-6`) is escaped correctly in template source. A `js` emit imports `./media.js` /
  `./scheme.js`, so Node's ESM loader resolves them. The TS output's vendored `media.ts` / `scheme.ts`
  type-check under `strict`, and the `DefaultTheme` augmentation is now `styled.d.ts`: TypeScript skipped
  `theme.d.ts` beside `theme.ts` (delete the old file from the output folder). A root `data-theme="light"`
  now beats a dark OS, and with `scheme: "attribute" | "both"` light and dark islands nest two levels deep.

  CSS `components` mode, `inline: false`: the variables file now carries the used tokens' mode blocks
  (dark, `[data-theme]`, non-theme modes) and keeps references as written, defining the variables they read.
  - @theme-registry/refract@0.1.47

## 0.1.46

### Patch Changes

- Updated dependencies [b22e0ff]
  - @theme-registry/refract@0.1.46

## 0.1.45

### Patch Changes

- Updated dependencies [71d6b45]
  - @theme-registry/refract@0.1.45

## 0.1.44

### Patch Changes

- Updated dependencies [0ff2d22]
  - @theme-registry/refract@0.1.44

## 0.1.43

### Patch Changes

- Updated dependencies [758ed1e]
  - @theme-registry/refract@0.1.43

## 0.1.42

### Patch Changes

- Updated dependencies [39a49a4]
  - @theme-registry/refract@0.1.42

## 0.1.41

### Patch Changes

- 25adab5: Utility classes: short names and a content scan. `naming.className` sees utilities as `kind: "utility"`
  with their family, token, state and breakpoint; `shortNames()` from `@theme-registry/refract/naming`
  gives `df-p-md`, `df-md-p-lg`, `df-hover-bg-accent`, `df-flex` and short recipe classes
  (`df-button-solid`), with `rename` and `recipes: false`. A build target's `content` globs (and
  `refract build --content`) keep only the utility classes an app's files use; `keep` adds more.
- Updated dependencies [25adab5]
  - @theme-registry/refract@0.1.41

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
- Updated dependencies [e3bb637]
  - @theme-registry/refract@0.1.40

## 0.1.39

### Patch Changes

- 5b29fb4: Inline CSS and the `components` variables file now bake a composite token whole. A shadow such as
  `0px 4px 8px var(--ink)` used to come out as just its colour (`box-shadow: rgb(17, 17, 17)`); every
  `var()` in the value is now resolved.
  - @theme-registry/refract@0.1.39

## 0.1.38

### Patch Changes

- 2e7284a: Two authoring slips now fail the build with a clear message, instead of writing broken output or crashing.

  - **A subsystem recipe naming a token that doesn't exist.** A borders, colours, typography, effects or animation recipe field that names a missing variant (`width: "nope"`) or a colour by its short name (`color: "ink"`) used to write `var(borders.width.nope)` / `var(ink)`. It now fails the build, collect-all, naming the recipe, the field and what exists: `borders.box.default: 'border-width' reads 'borders.width.nope', which doesn't exist (known: "thick")`, or `… a colour is written in full: "colors.ink"`. A missing keyframe reads `names keyframe 'missing', which doesn't exist (known: "fadeIn")`. Components and globals already had this check.
  - **`modes` or `responsive` written as an object.** `modes: { dark: "#…" }` crashed with a bare `TypeError`. It now fails with `colors.accent: "modes" is a list of entries, not an object — write modes: [{ mode: "dark", base: … }]` (and the same for `responsive`).

  A child theme that removes a token a recipe still names reports it through the first check, with the removed path noted.

- Updated dependencies [2e7284a]
  - @theme-registry/refract@0.1.38

## 0.1.37

### Patch Changes

- 992a797: styled-components writes shadows, transitions and keyframes. Before, it silently dropped a declaration that referenced one: a focus ring's `box-shadow`, a card shadow, a spinner's `animation-name`.

  - **Shadow and transition tokens** are composed strings on the theme object (`theme.effects.shadowFocus`), with the same text as the CSS adapter's and colours resolved. When one of a shadow's colours has a dark value, the shadow gets a `theme.modes.dark` value too, and recipes switch to it like any other moded token.
  - **Keyframes** are written in the `GlobalStyle` as `@keyframes <prefix>-<name>`, named as the CSS adapter names them, and `animationName: ref("animation.keyframes.spin")` writes that name. A keyframe colour with a dark value reads a CSS variable that the `GlobalStyle` sets per mode, so the animation follows the theme. Render `<GlobalStyle />` once inside the provider.

  Adapter authors get `composeEffect` and `effectColors` from `@theme-registry/refract/adapter-kit`: the shadow, transition and gradient text the CSS adapter writes, with each colour written by a callback. The SCSS adapter now uses them too (same output).

- Updated dependencies [992a797]
  - @theme-registry/refract@0.1.37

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

- Updated dependencies [bd121ee]
- Updated dependencies [31a0b4f]
  - @theme-registry/refract@0.1.36

## 0.1.35

### Patch Changes

- 704fbe2: Child themes: a parent plus only what changes, written three ways that merge the same way. `theme.override(partial)` on a built theme, `extendTheme(parent, ...patches)` on raw themes, and `parent` in `theme.config.ts` (a package name, a config-relative module or DTCG profile file, or a raw theme object), with `raw` holding only the changes.

  The merge: plain objects merge key by key to any depth, values and arrays replace (strings, numbers, `states` lists, `responsive`, `steps`, `ref()` / `local()` / `join()` / `{ external }`), and `null` removes. On a recipe variant's field `null` also keeps its meaning of "inherit nothing" (`variants: { flat: { borders: null } }`). A removal that breaks a reference fails the build and names what the child removed, including a recipe that still names a removed token, which would otherwise pass through as a CSS literal.

  **Breaking:** `override()` now merges to any depth. It used to replace a whole token or a whole recipe item, so `override({ colors: { primary: { base: "#e8590c" } } })` dropped the parent's `text` and authored `variants`, and a recipe item in the partial dropped the fields it didn't repeat. Those are now kept. To replace a token whole, write it as a bare value (`primary: "#e8590c"`), or remove what you don't want with `null`. A child is now built in full from the merged raw theme (about the cost of `createTheme`), and may set a root setting such as `colors.lightness` instead of failing. DTCG `"as": "themes"` child themes use the same merge.

- Updated dependencies [704fbe2]
  - @theme-registry/refract@0.1.35

## 0.1.34

### Patch Changes

- 45b173c: `layer` works with every emit mode. The CSS adapter wraps each emitted file (split, subsystem and per-component files) in the same cascade layer, so several files behave like one; the SCSS adapter wraps its rules files but not a `$variables` partial. A dotted name nests (`layer: "vendor.diffract"`), and `layer: { name, order }` also writes `@layer <order>;` first in every file, for a theme whose app owns every layer (a published package should leave the order to the app). `reducedMotion` now goes in the file with the animations (the split styles file, or the subsystem `animation` file); it fails clearly with the `components` mode. A bad layer name is a build error.

  `banner` on a build target starts every emitted stylesheet and module with `/*! <name> <version> | <license> | built with Refract <version> */`. `banner: true` reads the `package.json` closest to `outDir`, an object sets the fields, and a string is the exact text. JSON files, Sass partials, the guide and the preview get none, and no date or hash is added, so the output stays reproducible.

- Updated dependencies [45b173c]
  - @theme-registry/refract@0.1.34

## 0.1.33

### Patch Changes

- e83e60d: Component-local variables and composite values. `vars: { on: ref("colors.accent") }` on a component item (or its states, responsive entries and variants) sets a variable that any item of the same component reads with `local("on")`; an unknown name is a build error, and the adapter writes the prefixed CSS name. `join("calc(-1 * ", ref("borders.width.thin"), ")")` puts tokens and variables inside a longer value, checked like any `ref()`. Both have JSON forms (`{ "local": "on" }`, `{ "join": [...] }`), work in the DTCG profile, and stay data in the JSON adapter.

  Fixes: SCSS interpolates a token inside a custom property (`--x: #{$dt-colors-accent}`; Sass doesn't evaluate a bare `$var` there). The DTCG profile reads a component's fixed `modes` and `mode` conditions. The CSS `components` files keep the text around a token when they inline its value (`blur(4px)`, not `4px`). A `css` or globals value that is an unknown object is a build error.

- Updated dependencies [e83e60d]
  - @theme-registry/refract@0.1.33

## 0.1.32

### Patch Changes

- 12698e8: A component item can fix modes for its own subtree: `header: { modes: { tone: "neutral", size: "sm" }, css: {…} }` gives the part what `data-tone="neutral" data-size="sm"` would, without that markup. CSS adds the part's class to each mode's variable blocks (dependents and breakpoint values included). styled-components writes the mode's variables first in the part's styles. JSON keeps `fixedModes` on the rule-set. SCSS has no token modes and ignores it. Non-theme modes only; the value must be known to the `modes` registry and used by some token.
- Updated dependencies [12698e8]
  - @theme-registry/refract@0.1.32

## 0.1.31

### Patch Changes

- 01a36ea: CSS: a token declared on `:root` from another token now follows a mode on a subtree. A custom property's `var()` resolves where it's declared, so `--…-colors-fill: var(--…-colors-accent)` or a column gap from a gutter step kept the page's value inside a `data-*` subtree or a theme island. Such tokens are now written again under every mode block that re-values what they point at, with their breakpoint values. A token with its own value in another mode keeps it inside a theme island through a combined selector (`[data-tone="danger"] [data-theme="dark"]`). Themes without such chains emit the same CSS.
- Updated dependencies [01a36ea]
  - @theme-registry/refract@0.1.31

## 0.1.30

### Patch Changes

- f4b13d7: `layout.columns.gap` sets the space between columns and rows (a `gutters` step): `gap: "compact"` writes `column-gap` and `row-gap`, `gap: { x, y }` each, and a side left out isn't written (`gap: { y: "compact" }` is a row gap only). `gutter` is deprecated: it still builds with the same output (the column gap only) and adds a `REFRACT_W_DEPRECATED` warning to `theme.warnings`; it's removed at 1.0. `gap` and `gutter` together fail.
- Updated dependencies [f4b13d7]
  - @theme-registry/refract@0.1.30

## 0.1.29

### Patch Changes

- 3d9d81c: `layout.columns` now writes the grid itself. The parent class `<prefix>-columns` sets up the grid (`size` tracks, the gutter as `column-gap`, the inset as `padding-inline`), every direct child takes the full row by default (`:where(.df-columns > *)`, zero specificity), and short child classes scoped under it set spans and offsets: `span-N` / `offset-N` at every width, `<bp>-N` / `<bp>-offset-N` from each breakpoint up (`.df-columns > .md-8`). **Replaces** the `<prefix>-layout-columns-col-<bp>-<n>` / `offset-<bp>-<n>` classes, which never laid anything out without a hand-written parent: use `<div class="df-columns"><main class="md-8">`. Offsets run `0…size − 1`; a breakpoint at width 0 adds no classes; a breakpoint named `span` or `offset` fails. The model gains `RuleSet.child` (also in the JSON output); the naming override sees the grid as `kind: "columns"`; styled-components nests the children in `recipes.layout.columns.grid`.
- Updated dependencies [3d9d81c]
  - @theme-registry/refract@0.1.29

## 0.1.28

### Patch Changes

- b1280c1: Add `colors.lightness: [hi, lo]`, a theme-wide range numeric colour `steps` map into (label 0 → hi, 1000 → lo, linear between). Unset keeps the existing mapping. `override()` children inherit it and may not set it; the DTCG profile carries it.
- 611e589: A recipe state's `within` can name another component's recipe in the full form: `within: "components:rating.root"` (or `"components:rating.root.lg"` for one variant). The CSS adapter writes the rule for that recipe and each of its variants; an unknown component or recipe fails the build. Component variant rule-sets now carry `variantOf` in the Model and the JSON output.
- Updated dependencies [b1280c1]
- Updated dependencies [611e589]
  - @theme-registry/refract@0.1.28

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

- Updated dependencies [b121520]
  - @theme-registry/refract@0.1.27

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

- Updated dependencies [b87a55b]
  - @theme-registry/refract@0.1.26

## 0.1.25

### Patch Changes

- 9e2bfd5: Every reference to a recipe names a variant with a dot, like a token path:
  `colors: "solid.primary.sm"`, `variant: "primary.sm"`, `within: "root.sm"`. The emitted class keeps the
  dash (`.t-colors-solid-primary-sm`), and the dash form is still accepted.

  A part can follow its root's variant: a state entry with `within` needs no `state` or `has` of its own,
  so `{ within: "root.sm", css: { width: "12px" } }` on a badge's `icon` emits
  `.t-components-badge-root-sm .t-components-badge-icon { width: 12px; }`.

- Updated dependencies [9e2bfd5]
  - @theme-registry/refract@0.1.25

## 0.1.24

### Patch Changes

- 445c75b: `disabled` now compiles to `:is(:disabled, [disabled])` instead of `[disabled]`, so a control disabled by
  a `<fieldset disabled>` ancestor gets its disabled look too. An element carrying the attribute still
  matches, and the specificity is unchanged. **Output change:** every `[disabled]` rule's selector changes.
- Updated dependencies [445c75b]
- Updated dependencies [445c75b]
  - @theme-registry/refract@0.1.24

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

- Updated dependencies [2acb640]
  - @theme-registry/refract@0.1.23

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

- Updated dependencies [0c98557]
- Updated dependencies [658f7cd]
  - @theme-registry/refract@0.1.22

## 0.1.21

### Patch Changes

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

- Updated dependencies [555562f]
- Updated dependencies [2778e6b]
- Updated dependencies [3fe83c9]
  - @theme-registry/refract@0.1.21

## 0.1.20

### Patch Changes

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

- Updated dependencies [53b2543]
- Updated dependencies [1ddc055]
- Updated dependencies [f2839f3]
- Updated dependencies [55857e6]
- Updated dependencies [ca9e736]
- Updated dependencies [4577d7d]
- Updated dependencies [5040ea4]
  - @theme-registry/refract@0.1.20

## 0.1.19

### Patch Changes

- Updated dependencies [39752bd]
- Updated dependencies [1bcf6a5]
- Updated dependencies [8a76d77]
  - @theme-registry/refract@0.1.19

## 0.1.18

### Patch Changes

- Updated dependencies [1168dec]
  - @theme-registry/refract@0.1.18

## 0.1.17

### Patch Changes

- Updated dependencies [42b0ee8]
  - @theme-registry/refract@0.1.17

## 0.1.16

### Patch Changes

- Updated dependencies [bbb64ad]
  - @theme-registry/refract@0.1.16

## 0.1.15

### Patch Changes

- Updated dependencies [2520506]
  - @theme-registry/refract@0.1.15

## 0.1.14

### Patch Changes

- Updated dependencies [dd07f1c]
  - @theme-registry/refract@0.1.14

## 0.1.13

### Patch Changes

- Updated dependencies [d963a5e]
  - @theme-registry/refract@0.1.13

## 0.1.12

### Patch Changes

- Updated dependencies [d1b737b]
  - @theme-registry/refract@0.1.12

## 0.1.11

### Patch Changes

- Updated dependencies [821d673]
  - @theme-registry/refract@0.1.11

## 0.1.10

### Patch Changes

- Updated dependencies [bac693a]
  - @theme-registry/refract@0.1.10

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

- Updated dependencies [87374bd]
  - @theme-registry/refract@0.1.9

## 0.1.8

### Patch Changes

- 9316e60: Add `preview` — an opt-in, human-facing `preview.html` specimen of a built theme, the audience-flipped sibling of `guide`.

  Set `preview: true` on any emit target and `refract build` writes a rendered page into that target's `outDir`: colour swatches, the type ramp, spacing, radii, shadows, borders and breakpoints, plus every recipe rendered on its real class list. Stylesheets are inlined by default, so the page is a single self-contained file that survives being moved or forwarded (`inline: false` emits relative `<link>`s instead). A theme with appearance modes gets a light/dark toggle; one with breakpoints gets frame-width buttons.

  Token plates come from the format-neutral token export, so **every** adapter — including third-party ones — gets them with no code change. Live recipe plates need output a browser can load as-is, described by a new optional `describePreview(plan, files)` on the adapter contract. The CSS adapter implements it for all four emit modes (honoring `split`'s load-order contract and `components`' own-class markup); the SCSS, styled-components and JSON adapters explain why a live render isn't possible and the page degrades to tokens-only rather than showing unstyled boxes.

  `describePreview` is optional with no default, so the adapter contract stays additive — an existing third-party adapter keeps compiling and still produces a useful preview.

  Also constrain the optional `typescript` peer to `>=5.0.0 <6` (on both `refract` and `refract-mcp`) and fail loud when a resolved `typescript` doesn't expose the compiler API. `npm i -D typescript` now resolves to 7.x, whose main entry exports only `{ version, versionMajorMinor }` — the compiler API moved behind `./unstable/*`. Previously every `.ts` `theme.config` (and the `helpers` vendoring opt-in) died on the opaque `Cannot read properties of undefined (reading 'ESNext')`; it now throws an error naming the installed version, the missing entry points, and the two ways out (`typescript@5`, or a `.mjs`/`.js` config, which never loads typescript at all).

- Updated dependencies [9316e60]
  - @theme-registry/refract@0.1.8

## 0.1.7

### Patch Changes

- @theme-registry/refract@0.1.7

## 0.1.6

### Patch Changes

- Updated dependencies [5a8f126]
  - @theme-registry/refract@0.1.6

## 0.1.5

### Patch Changes

- Updated dependencies [6a87cb1]
  - @theme-registry/refract@0.1.5

## 0.1.4

### Patch Changes

- Updated dependencies [e6861d2]
  - @theme-registry/refract@0.1.4

## 0.1.3

### Patch Changes

- Updated dependencies [1c439a1]
  - @theme-registry/refract@0.1.3

## 0.1.2

### Patch Changes

- Updated dependencies
  - @theme-registry/refract@0.1.2

## 0.1.1

### Patch Changes

- Add a package README so the npm page renders documentation.
- Updated dependencies
  - @theme-registry/refract@0.1.1

## 0.1.0

Initial public release. The CSS adapter for refract — lowers a `ThemeModel` to CSS custom properties +
class rules, with single / split / subsystem / components emit modes, inline value baking, scope
namespacing, an opt-in cascade `@layer`, and naming overrides. Peer-depends on
`@theme-registry/refract`.
