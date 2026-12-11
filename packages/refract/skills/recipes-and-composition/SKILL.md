---
name: recipes-and-composition
description: How recipes work across every refract subsystem — the group → recipe → variant tiers, states, the variants modifier map, and cross-subsystem composition via components. Read this whenever authoring anything under a recipes block, not just colors or layout. Triggers: "add a recipe", "recipe variants", "compose a button/component", "components block", "recipe states", "variant vs recipe".
tier: core
---

# Recipes and composition

Every subsystem exposes the **same** recipe machinery under its `recipes` key (and `components`
is composition-only). Learn it once here; the domain guides just say "and it has recipes." For
the shared override axes (`responsive`, `variant:` / `target:`, `states`) see **theme-foundations**.

## Three tiers

`recipes: { <group>: { <recipe>: { …props } } }`

- **group** (`solid`) — a namespace of related recipes.
- **recipe** (`brand`) — the leaf that resolves to a class / export.
- **variant** (`muted`) — an optional modifier delta on a recipe (below).

```ts
colors: {
  recipes: {
    solid: {
      brand: {
        background: "brand", color: "brand.text",
        states: [{ state: "hover", background: "brand.dark" }],
        responsive: [{ breakpoint: "md", query: "min", state: "hover", background: "brand.darker" }],
      },
    },
  },
}
```

Values that name a token become references (`var(--…)` in CSS) so overrides cascade; unknown
names pass through as literals (see **theme-foundations** → References).

## States

`states` is validated against the **adapter's** known set (CSS: `hover` / `focus` / `disabled` /
…); an unknown state throws at build. It's a **LIST of override entries**, each
`{ state, target?, …deltas }` — author them directly, or put a `state` on a `responsive` entry to
gate on a breakpoint too. An optional `target` scopes a state onto a recipe **variant** sibling
(`<item>-<variant>`), so two same-state entries can differ per variant:
`states: [{ state: "hover", … }, { state: "hover", target: "lg", … }]`.

State names: `rtl` / `ltr` (→ `:dir(rtl)`, written first), a CSS state (`hover`, `focus-visible`, `checked`, `open` → `[open]`, `read-only`, `disabled`,
`placeholder` → `::placeholder`, …), `data-<name>` / `data-<name>=<value>` for a library's own state
attribute (`data-state=open` → `[data-state="open"]`, sorted after the rest),
`aria-<name>` (`aria-selected` → `[aria-selected="true"]`), or `aria-<name>=<value>` for an ARIA token
(`aria-current=page` → `[aria-current="page"]`, `aria-sort=ascending`, `aria-checked=mixed`,
`aria-expanded=false`). `state: "motion-reduce"` (or `"motion-safe"`) is the recipe's form for readers
who ask for less motion, written inside `@media (prefers-reduced-motion: reduce)` after the states (and
`!important` next to the CSS adapter's blanket `reducedMotion` rule): slow a spinner, don't stop it.
Component recipes also take:
- `has: "<state>"` — what the element **contains**: `{ has: "checked" }` → `.x:has(:checked)`. Refract
  state names only, never CSS selectors. An entry needs a `state`, a `has`, a `within` or a `mode`.
- `mode: "size.sm"` (or a list, all applying) — a mode attribute on the element itself:
  `.x[data-size="sm"]`; combine with `state` for `.x[data-size="sm"]:hover`. Not the theme mode (dark
  lives in tokens). See **theme-foundations** → Other modes.
- A component item's `modes: { tone: "neutral", size: "sm" }` (next to `css`, not in `states`) fixes
  those modes for the part and its subtree, as if it carried `data-tone="neutral" data-size="sm"`:
  its tokens re-value (CSS: the part's class joins the mode's blocks). Non-theme modes only; the value
  must be in the registry and used by some token. Recipe `mode` conditions still read the attribute.
- `within: "<recipe>"` — the condition belongs to a sibling recipe of the same component (usually
  `root`, and each of its variants): `{ has: "checked", within: "root" }` on `tick` →
  `.root:has(:checked) .tick`. `within: "root.sm"` names one variant; with no `state` / `has`, the
  part follows it: `{ within: "root.sm", css: { width: "12px" } }` → `.root-sm .icon`. Every adapter
  writes it: SCSS and styled-components nest `.root:hover & { … }` under the part, and styled-components
  finds the parent by Refract's class, so put it on the parent element from the `classNames` export
  (`styled.li.attrs({ className: classNames.components.list.item })`).
- **Another component** takes the full form: `within: "components:rating.root"` (and
  `"components:rating.root.lg"`) on `star.icon` → `.rating-root:hover .star-icon,
  .rating-root-lg:hover .star-icon`. Only `components:`; an unknown component / recipe fails the build.
  A bare `"rating.root"` is read as a recipe of your own component, and fails.

## Pseudo-elements — a `pseudo` block next to `states`

Component recipe items (and globals elements) style `::placeholder`, `::before`, … with a `pseudo`
block keyed by Refract names — never CSS selectors:

```ts
input: {
  css: { color: ref("colors.text") },
  pseudo: {
    placeholder: {
      css: { color: ref("colors.text.placeholder") },
      states: [{ state: "disabled", css: { opacity: "0.5" } }], // → .x:is(:disabled, [disabled])::placeholder
    },
    after: { css: { content: '"*"' } },                         // before/after MUST set content
  },
},
```

- Names: `before`, `after`, `placeholder`, `selection`, `marker`, `first-line`, `first-letter`,
  `backdrop`, `file-selector-button`, `range-thumb`, `range-track` (vendor selectors, written as
  separate rules). Unknown name → `REFRACT_E_PSEUDO`.
- Inside a block, `state` / `has` / `within` / `target` describe the **element**; the pseudo-element
  is written last (`.root:has(:checked) .box::before`). No `variants` / `pseudo` inside a block.
- A recipe variant carries its own `pseudo` delta (merged by name); `{ after: null }` drops a block.
- Not on other subsystems' recipes (it's an unknown property there). Container entries inside a
  block aren't supported yet.

## Variants — a modifier map on any recipe

Add a `variants` map of deltas to any recipe in any subsystem. Each desugars to a flat sibling
`<recipe>-<variant>`; the bare recipe still emits. **Opt-in + additive** — no `variants` key
means unchanged output.

```ts
solid: {
  brand: {
    background: "brand", color: "brand.text",
    variants: { muted: { background: "brand.light" } },   // → solid.brand + solid.brand-muted
  },
}
```

Merge rules, per field:

- a **ref** replaces the base ref;
- **`css`** shallow-merges by property;
- **`states`** merge by state name — a shared state's `css` merges per property, so a variant can
  change one declaration of `hover` and keep the rest;
- **`responsive[]`** concatenates;
- a prop set to **`null`** drops an inherited ref (`borders: null`) — `null`, not `"none"`
  (which stays a real value like `border: none`).

The emitted class joins with `-` (`primary-sm`). A desugared name that collides with an existing
sibling throws. Variants are a flat axis — no nesting. **Independent axes (size × tone) are modes, not
variants:** colours react to `tone.*` (`modes: [{ mode: "tone.danger", base: … }]`), the recipe's `states`
react to `size.*` (`{ mode: "size.sm", css: { … } }`), and one class takes `data-tone` + `data-size` for
every combination. A pair that needs more gets `{ mode: ["size.sm", "tone.ghost"], css: { … } }`. Don't
write a `sm-ghost` variant per pair (it repeats what it shares and multiplies classes).

**Naming a variant in a reference** — a dot between every level, like a token path, read relative to
where it's written: `colors: "solid.primary.sm"`, `variant: "primary.sm"`, `within: "root.sm"`.
Leaving your scope takes the full form (`within: "components:rating.root"`). The
dash form (`"solid.primary-sm"`) is still accepted.

## Composition — the `components` subsystem

`components` owns no primitive tokens; each recipe **references other subsystems' recipes** and
adds an own `css` delta (which wins on conflict):

```ts
import { ref } from "@theme-registry/refract";

components: { recipes: { buttons: { primary: {
  colors: "solid.brand", typography: "button.large", layout: "padding.button", borders: "outline.hairline",
  css: { cursor: "pointer", border: "none", color: ref("colors.brand.text") },   // see the rule below
  states: [{ state: "hover", css: { transform: "translateY(-1px)" } }],
} } } }
```

**The `css` block is literal-first:** a **bare string / number is a raw CSS literal** (`cursor:
"pointer"` just works), and a **token reference** uses `ref("…")` or the JSON-safe `{ ref: "…" }`
object. This differs from the composition fields above (`colors: "solid.brand"`), where a bare
string is always a reference — those compose tokens; the `css` block writes CSS. Prefer `ref()`
explicitly. (Full rule in **theme-foundations**.)

A value that states change or other parts read goes in `vars`, and `local()` reads it (any item of the same
component; every name needs a base value). `join()` puts a token inside a longer value. Never hand-type
`var(--dt-…)`: nothing checks it.

```ts
mark: {
  vars: { on: ref("colors.accent") },
  css: { background: local("on"), margin: join("calc(-1 * ", ref("borders.width.thin"), ")") },
  states: [{ has: "aria-invalid", within: "root", vars: { on: ref("colors.danger") } }],
}
// JSON: { "local": "on" } · { "join": ["calc(-1 * ", { "ref": "borders.width.thin" }, ")"] }
```

The referenced recipes are spread in (their resolved declarations), then the own `css` delta is
applied on top. In CSS this emits a class list; in styled-components it spreads the referenced
`css` blocks — see **adapter-usage** and **consuming-the-output** for how each adapter realizes
composition. `variants` works here too (a component recipe can carry its own modifier map).

Don't hand-derive the composed class name — read the **real** one: `theme.getClass("components",
"buttons", "primary")` returns the full class list, or, with an MCP server connected, the `getClass`
/ `renderRecipe` tools return the real class / emitted CSS live (configured prefix and all). See
**theme-authoring → Agent tools**.

**Precedence.** refract emits low, even specificity (single classes; zero-specificity `:where()` for
globals) and relies on **source order** at equal specificity — the delta class is emitted last, so it
wins. If you compose refract with an existing stylesheet or utility framework and want precedence that
doesn't depend on load order, wrap the output in a cascade **`@layer`** via the CSS adapter's `layer`
option (`createCssAdapter({ layer: true })` → `@layer refract`). Layered rules always lose to unlayered
app CSS, so your styles win by default. Every emitted file gets the same layer; a published package
leaves the layer order to the app's entry CSS (`@layer reset, theme, app;`). Off by default (byte-identical).
