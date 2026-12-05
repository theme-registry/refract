---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-json": patch
"@theme-registry/refract-styled-components": patch
---

General modes: besides light/dark, a theme can switch tokens and recipes by any attribute in the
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
