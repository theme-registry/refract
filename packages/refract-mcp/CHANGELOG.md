# @theme-registry/refract-mcp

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

- Updated dependencies [7d03c28]
  - @theme-registry/refract@0.1.56

## 0.1.55

### Patch Changes

- Updated dependencies [a50a8de]
  - @theme-registry/refract@0.1.55

## 0.1.54

### Patch Changes

- Updated dependencies [8416ab4]
- Updated dependencies [8416ab4]
- Updated dependencies [8416ab4]
  - @theme-registry/refract@0.1.54

## 0.1.53

### Patch Changes

- Updated dependencies [3ec57ba]
  - @theme-registry/refract@0.1.53

## 0.1.52

### Patch Changes

- Updated dependencies [3ed9f98]
  - @theme-registry/refract@0.1.52

## 0.1.51

### Patch Changes

- Updated dependencies [229768b]
  - @theme-registry/refract@0.1.51

## 0.1.50

### Patch Changes

- Updated dependencies [579b7f5]
  - @theme-registry/refract@0.1.50

## 0.1.49

### Patch Changes

- Updated dependencies [2879e47]
  - @theme-registry/refract@0.1.49

## 0.1.48

### Patch Changes

- @theme-registry/refract@0.1.48

## 0.1.47

### Patch Changes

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

- Updated dependencies [25adab5]
  - @theme-registry/refract@0.1.41

## 0.1.40

### Patch Changes

- Updated dependencies [e3bb637]
  - @theme-registry/refract@0.1.40

## 0.1.39

### Patch Changes

- @theme-registry/refract@0.1.39

## 0.1.38

### Patch Changes

- Updated dependencies [2e7284a]
  - @theme-registry/refract@0.1.38

## 0.1.37

### Patch Changes

- Updated dependencies [992a797]
  - @theme-registry/refract@0.1.37

## 0.1.36

### Patch Changes

- Updated dependencies [bd121ee]
- Updated dependencies [31a0b4f]
  - @theme-registry/refract@0.1.36

## 0.1.35

### Patch Changes

- Updated dependencies [704fbe2]
  - @theme-registry/refract@0.1.35

## 0.1.34

### Patch Changes

- Updated dependencies [45b173c]
  - @theme-registry/refract@0.1.34

## 0.1.33

### Patch Changes

- Updated dependencies [e83e60d]
  - @theme-registry/refract@0.1.33

## 0.1.32

### Patch Changes

- Updated dependencies [12698e8]
  - @theme-registry/refract@0.1.32

## 0.1.31

### Patch Changes

- Updated dependencies [01a36ea]
  - @theme-registry/refract@0.1.31

## 0.1.30

### Patch Changes

- Updated dependencies [f4b13d7]
  - @theme-registry/refract@0.1.30

## 0.1.29

### Patch Changes

- Updated dependencies [3d9d81c]
  - @theme-registry/refract@0.1.29

## 0.1.28

### Patch Changes

- Updated dependencies [b1280c1]
- Updated dependencies [611e589]
  - @theme-registry/refract@0.1.28

## 0.1.27

### Patch Changes

- Updated dependencies [b121520]
  - @theme-registry/refract@0.1.27

## 0.1.26

### Patch Changes

- Updated dependencies [b87a55b]
  - @theme-registry/refract@0.1.26

## 0.1.25

### Patch Changes

- Updated dependencies [9e2bfd5]
  - @theme-registry/refract@0.1.25

## 0.1.24

### Patch Changes

- Updated dependencies [445c75b]
- Updated dependencies [445c75b]
  - @theme-registry/refract@0.1.24

## 0.1.23

### Patch Changes

- Updated dependencies [2acb640]
  - @theme-registry/refract@0.1.23

## 0.1.22

### Patch Changes

- Updated dependencies [0c98557]
- Updated dependencies [658f7cd]
  - @theme-registry/refract@0.1.22

## 0.1.21

### Patch Changes

- Updated dependencies [555562f]
- Updated dependencies [2778e6b]
- Updated dependencies [3fe83c9]
  - @theme-registry/refract@0.1.21

## 0.1.20

### Patch Changes

- ca9e736: refract-mcp works with Refract DTCG profile files: a config whose `raw` is a profile path loads and reloads like any other, and the server also watches the profile's folder when it's outside the config's. `validateTheme` and `diffTheme` accept a candidate written as a profile (a token file, or `{ resolver, files }`). `loadConfig` returns the profile's absolute path as `profilePath`.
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

- 27719be: Fix an endless reload loop when the MCP server runs against a `.ts` `theme.config`.

  Loading a `.ts` config graph-compiles it to hidden `.<base>.<pid>-<n>.mjs` files emitted beside each
  compiled source (adjacency is what keeps relative sibling specifiers resolvable), which are imported and
  then unlinked. Those writes and deletes matched the config watcher's source pattern and weren't ignored,
  so every load woke the watcher, which reloaded, which emitted them again — a self-sustaining loop with no
  user edit involved, churning the config's directory (visible in an editor as a file tree that never stops
  refreshing).

  The watcher now skips any hidden path — which also stops spurious reloads from `.next` / `.turbo` /
  `.cache` build churn when the config sits at a monorepo root — and reloads no longer overlap, so nothing
  a load writes can start another one. Edits landing mid-reload are still picked up.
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

- The bin entry resolves symlinks on both sides, so the server starts when launched through a `node_modules/.bin/refract-mcp` symlink instead of silently exiting 0; a start-up failure now exits non-zero with a message. Documents the `reload` tool (the README listed 10 of 11) and the named-vs-positional `getClass` argument shapes.
- Updated dependencies
  - @theme-registry/refract@0.1.2

## 0.1.1

### Patch Changes

- Updated dependencies
  - @theme-registry/refract@0.1.1

## 0.1.0

Initial public release — a Model Context Protocol server that exposes a project's refract theme to an
AI agent as live tools (`resolveToken`, `listTokens`, `findToken`, `searchTokens`, `listRecipes`,
`getClass`, `renderRecipe`, `checkContrast`, `validateTheme`, `diffTheme`, `reload`) plus two resources
(`refract://llms.txt`, `refract://manifest.json`). Project-scoped: it loads the project's
`theme.config.(ts|js|mjs)` once at startup (auto-discovered, or via `--config`), serves queries against
the held theme without the agent resending it, and reloads on file change. Built on the official
`@modelcontextprotocol/sdk` over stdio.
