---
name: overrides-and-child-themes
description: Derive brand variants and child themes from a base theme with theme.override(partial), extendTheme(parent, patch) or a build config's parent. Use for multi-brand, white-label, or sub-brand setups where several themes share one structure. Triggers: "child theme", "brand variant", "white-label", "theme.override", "extendTheme", "parent theme", "override a token", "multi-brand".
tier: core
---

# Overrides and child themes

A child theme is a parent plus only what changes. `theme.override(partial)` returns a **new theme**:
the partial merged over the base's raw theme, built in full. Use it for multi-brand / white-label
setups: author one structural base, then derive brands that change only what differs.

```ts
const base = createTheme(raw, { adapter: createCssAdapter() });

const acme = base.override({
  colors: { brand: { base: "#d6336c" } },   // only the token(s) that differ
});

acme.css;                                    // fully re-derived output
```

Three ways to write one, all merging the same way:

- `theme.override(partial)` — on a built theme, at run time;
- `extendTheme(parent, ...patches)` — on raw themes (scripts, tests);
- `parent: "@acme/base-theme"` in `theme.config.ts` — `raw` holds only the changes (see **build-config**).

## Scoped child themes (one page, several brands)

`theme.override(partial, { scope: ".brand-x" })` — or `scope` next to `parent` in the config — writes the
child **under a selector**, loaded after the parent's CSS: the changed variables, every variable that reads
them, and the changed rules (`.brand-x .df-…`). Modes follow in every nesting order, so dark, light and any
other mode work inside and around the scope. `{ selector, isolate: true }` writes the whole child under the
selector (a micro-frontend sharing the host's class names). For full separation, give a micro-frontend its
own `prefix` instead, with the host's `modePrefix`.

- The selector is one compound selector: `.brand-x` or `[data-brand="blue"]`, no spaces or lists.
- The child follows the parent's `modes` (it can't set its own) and the parent's `prefix`.
- CSS (`single` / `split`, not `inline`) and SCSS (`single`, values baked) scope; styled-components and
  JSON write the full child (nest a `ThemeProvider`).
- A brand next to a mode on the same tokens (a palette look on the steps) is a scope, not a second mode.

## The merge rules

- **Plain objects merge to any depth**: `{ colors: { brand: { base: "#d6336c" } } }` keeps the
  token's `text` and authored variants; `{ components: { recipes: { buttons: { primary: { css: { gap:
  "12px" } } } } } }` keeps the recipe's composition, other `css`, states and variants.
- **Values replace**: strings, numbers, arrays (`states` lists, `responsive`, `steps`), and `ref()` /
  `local()` / `join()` / `{ external }`. `brand: "#000"` replaces the whole token; write
  `brand: { base: "#000" }` to keep its variants.
- **`null` removes**: `accent: null`, `variants: { sm: null }`. On a recipe variant's field it also
  stops inheritance: `variants: { flat: { borders: null } }` → no borders at all.
- **A removal that breaks a reference fails**, naming what the child removed (a recipe still naming
  a removed token would otherwise become a CSS literal). Remove the token and its users together.

## What re-derives

The child is built in full, so **derived values recompute** — a palette `base` change
re-derives its `light`/`dark`/`steps`, a layout scale re-synthesizes its ramp, and every recipe
that references those tokens picks up the new values. **Cross-property derivations re-derive too:**
a variant or mode that reads *another* property (`{ ref: "colors.brand", modifiers: [{ darken: 12 }] }`)
recomputes when you override its **source** — even though the deriving property isn't in your
partial. This is why tokens are stored as derived refs, not frozen literals. The adapter surface
(`.css`, `.classes`, …) recomputes for the child.

## Guidelines

- **Override the smallest delta.** Change the `base` of a palette, not each derived variant, and
  let derivation do the rest.
- **Structure stays in the base.** Overrides are for *values* — keep recipes, breakpoints, and
  composition in the base theme so every brand shares one shape.
- **Chain freely.** A child can itself be overridden (`acme.override({...})`), building a small
  tree of brand → sub-brand.
- **See the blast radius first.** An override re-derives everything downstream — before you commit
  one, run `diffTheme(partial)` (via the MCP server, or `refract diff` in CI) to see exactly which
  tokens, classes and contrast pairings the delta moves. Plan, then apply. See **theme-authoring →
  Agent tools**.
- **Root settings are inherited** (`colors.lightness`); a child may set its own.

For emitting several brands to disk, give each its own build target (or run the build per
override) — see **build-config**.

## Extending a theme you don't own — external tokens

`override()` derives a child of a theme *you* built. To instead build ON TOP of a **published**
theme — reusing its variables without redefining them — declare the borrowed tokens as external:

```ts
extends: { prefix: "dt" },                     // the parent theme's CSS-variable prefix
colors: {
  brand:   { external: "colors.brand" },       // path form → var(--dt-colors-brand)
  surface: { external: "--mat-sys-surface" },  // literal form (leading --) → any var, verbatim
  accent:  "#e64980",                          // your own new token
  recipes: { solid: { cta: { background: "brand", color: "accent" } } },
}
```

An external token is a passthrough to the parent's CSS variable: referenceable everywhere, never
defined locally, never tonally derived, and it survives `override()`. Path form assumes the parent's
default naming (`extends.prefix`, any string incl. `""`); literal form (`--…`) points at any variable
(Material/Tailwind/hand-rolled). Best for individual tokens (colours, spacing, type). For a one-off,
`css: { color: "var(--dt-colors-brand)" }` also works — a bare string in a `css` block is a literal.
