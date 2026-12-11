---
name: build-config
description: Wire the refract build — theme.config.ts (defineConfig, targets), the emit modes (single/split/subsystem/components), the refract CLI (init/build/import/tokens), and per-target dark-mode strategy. Use when emitting a theme to disk rather than building it at runtime. Triggers: "theme.config", "defineConfig", "refract build", "emit split/subsystem/components", "output multiple formats", "dark mode strategy", "refract init".
tier: core
---

# Build config

Two ways to realize a theme: **at runtime** via `createTheme(raw, { adapter })` (see
**adapter-usage**), or **to disk** via a `theme.config` + the `refract` CLI. This guide is the
disk path.

## `theme.config.(ts|mjs|js)`

The config is **your code** — it imports the adapter(s) and the raw theme, and that import *is*
the extensibility seam (like Rollup/Vite). Adapter options are passed at construction, not as CLI
flags. Multiple targets emit multiple formats from one theme. Keep the raw theme in a sibling
`theme.raw.ts` (the `.ts` config graph-compiles, so `import { raw } from "./theme.raw"` resolves).

```ts
import { defineConfig } from "@theme-registry/refract/build";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";
import { raw } from "./theme.raw";

export default defineConfig({
  raw,
  targets: [
    { name: "css", adapter: createCssAdapter(), outDir: "dist/theme" },
    { name: "sc",  adapter: createStyledComponentsAdapter({ language: "ts" }), outDir: "dist/sc" },
  ],
  // media / units / baseFontSize resolve once so every target emits identical units.
});
```

`ThemeConfig` = `{ raw, parent?, scope?, targets, media?, units?, baseFontSize?, shadesFollowModes?, types? }`. **`types`** writes
the theme's token paths to a `.d.ts` (`types: "src/theme-paths.d.ts"`, relative to the config); with it in the
`tsconfig`, `ref()` only accepts those paths, with completion — rebuild after adding a token. `raw` can also be the path of a
Refract DTCG profile file, relative to the config — `raw: "./tokens/resolver.json"` (or a
`.tokens.json`) — and every command reads it (see **dtcg-import**). **`parent`** makes the theme a
child: `raw` holds only the changes, merged over the parent to any depth (`null` removes; see
**overrides-and-child-themes**). It's a package name (`"@acme/base-theme"`, exporting `raw` or a default
raw theme), a config-relative module or profile `.json`, or a raw theme object. **`scope`** (with `parent`)
writes the child under a selector: `".brand-x"` = only what differs, `{ selector, isolate: true }` = the
whole child (CSS/SCSS; see **overrides-and-child-themes**). Each `EmitTarget` =
`{ adapter, outDir, name?, emit?, helpers?, guide?, preview?, banner? }`. Resolution order: `theme.config.ts` → `.mjs` →
`.js`. A `.ts` config needs no `typescript`: Node strips its types (relative imports name their file,
`./theme.raw.ts`; no `enum` / `namespace`). With `typescript` 5 or 6 installed, Refract compiles the
config instead, which also resolves extensionless imports.

## Emit modes (`emit` on a target)

Core owns the vocabulary; **each adapter decides which modes it honors** and throws a clear error
otherwise.

| Mode | Output | Notes |
|---|---|---|
| `single` (default) | one file | `{ file }` renames it |
| `split` | rules file + variables file | load-order contract, **no `@import`** |
| `subsystem` | a styles+variables pair per subsystem | `filename(subsystem, kind)` |
| `components` | one self-contained rule-set per component variant | `inline` defaults **true** (bakes values); `inline: false` emits `var()` + a tree-shaken variables file |

Only `single` / `split` may omit `type`. Support matrix: **CSS** and **JSON** = all four; **SCSS**
= single/split/components (subsystem throws); **styled-components** = single/split only (ES modules
tree-shake, so the CSS-only modes are redundant).

**Utility classes** (a `utilities` block in the raw theme): CSS and SCSS `split` / `components` take
`utilities: "utilities.css"` for their own file; otherwise they end the rules. `split` and `components` also take
`base: "base.css"` for the globals (in `<layer>.base` with a layer), so an app can leave them out. A target's `content`
(globs, relative to the config file) keeps only the utility classes the app's files use, plus `keep` (alone, `keep` is an allow-list):

```ts
{ adapter, outDir: "src/styles", emit: { type: "split", file: "components.css", variables: "variables.css", utilities: "utilities.css" },
  content: ["../src/**/*.{html,tsx,vue}"], keep: ["df-bg-danger"] }
```

`trimComponents: true` on the target lets `content` / `keep` trim the components too: a component is written
only when one of its classes appears, and then whole (every variant, state and mode). Other recipes, the
globals and the variables stay.

## The `refract` CLI

- `refract init [--js|--mjs] [--force]` — scaffold a runnable `theme.config`.
- `refract build [--config <path>] [--target <name|index>] [--out <dir>] [--content <glob>…]` — emit
  each target; `--content` (repeatable, from the working directory) keeps only the utility classes used,
  and warns (`REFRACT_W_UTILITY_UNKNOWN`, per file) about names that look like utilities but aren't any.
- `refract import <tokens.json> […]` — seed a theme from a DTCG document (see **dtcg-import**).
- `refract tokens [--config <path>] [--out <file>] [--profile]` — DTCG export; `--profile` writes
  Refract DTCG profile files (`tokens/resolver.json` + token files) instead (see **dtcg-import**).
- `refract validate <resolver.json | file.tokens.json>` — read and build a profile, report what it found.
- `refract help`.

Run via `npx refract <cmd>`. `outDir` resolves relative to the config file's directory.

## Emitted extras (`guide` / `preview` on a target)

Both are **off by default** and land inside the target's `outDir`, so they travel with any
distribution form. A build with neither set is byte-identical to before.

- `guide: true` → `llms.txt` + `manifest.json` — the **machine-facing** consumption guide (real
  class names / export ids / token paths). Object form: `{ packageName?, llmsFile?, manifestFile? }`.
- `preview: true` → `preview.html` — the **human-facing** rendered specimen. Object form:
  `{ file?, title?, inline? }`; `inline` defaults **true** (one self-contained shareable file), set
  it `false` to emit relative `<link>`s that reflect a rebuilt stylesheet on refresh.

**What `preview` shows depends on the adapter, and you should say so rather than over-promise.**
Token plates (colours, type ramp, spacing, radii, shadows, breakpoints) render from the
format-neutral token export, so **every** adapter gets them. *Live* recipe plates need output a
browser can load as-is — **CSS only** today. An SCSS / styled-components / JSON target still renders
every token and lists every recipe by its real identity, and states why it can't render them live.
If a user wants a live design-review page from an SC or SCSS theme, tell them to **add a CSS target
to the same config** — same recipes through the same core, so it's a faithful specimen.

The page is a **style guide**, not a token dump: sticky section rail, colour families as contiguous
ladders with live WCAG contrast readouts on each `text` pairing, the type ramp set in its own sizes,
spacing as a measure *and* an applied inset (there is no `padding` token — spacing IS the padding
scale), a **state matrix** per recipe, an **appearance-mode diff** of the tokens that actually carry
an override, **composition** broken into its parts, and a prose specimen for the bare elements the
`globals` subsystem themes. Sections appear only when the theme has tokens of that kind.

It follows the target's `emit` mode (variables load before styles in `split`; plates group by
subsystem or by component file), gains a light/dark toggle when the theme declares `modes`, and
frame-width buttons when it declares `breakpoints`. A theme with **no recipes** (e.g. straight out of
`refract create`) renders its tokens and says explicitly that recipes are missing.

**State rules never reach the shipped stylesheet.** A CSS pseudo-class can't be triggered from
markup, so the adapter emits parallel pinnable rules (`.cls.rfp-s-hover`) that are inlined into
`preview.html` only. If a user asks why those classes aren't in `theme.css`, that's why.

## Dark-mode strategy (differs by target)

- **CSS** — dark rides the *referenced token's own `modes`* (see **theme-foundations**); a token with
  a `dark` value emits the OS block plus `[data-theme]` blocks. Other modes (`tone.danger`) emit
  `[data-tone="danger"]` variable blocks and a `[data-tone="default"]` reset.
- **SCSS** — a token a mode changes is a CSS custom property (`$df-colors-fill: var(--df-colors-fill);`),
  its `:root` and mode blocks written next to the `$variables` with the CSS adapter's selectors; other
  tokens stay plain values. `inline` bakes base values. Recipe mode rules are emitted.
- **JSON** — a `modes` section (mode value → token path → value); overrides carry `mode`.
- **styled-components** — an explicit `scheme` option: `"media"` (OS), `"attribute"`
  (`[data-theme="dark"]` manual toggle), or `"both"`. A token with another mode reads
  `var(--…, <base>)`; render `<GlobalStyle />` to set the variables.
- `modePrefix: "df"` on every adapter → `data-df-tone`, `data-df-theme`.

## Vendored helpers

`helpers: ["color-math"]` on a target materializes a shared helper module (live `lighten`/`darken`/
`alpha`) next to the output — opt-in, only when named.
