---
"@theme-registry/refract": patch
---

Utility classes: `families` can be a map giving each family its own `include` / `exclude` (token paths
or keyword names), narrowing after the category's. Spacing gets inset families (`inset`, `inset-x`,
`inset-y`, `top`, `right`, `bottom`, `left`, `inset-start`, `inset-end`), and `keywords: true` adds
`auto` to margins and insets. New opt-in keyword families: typography's `text-transform`,
`text-decoration`, `font-style` and `white-space`; layout's `visibility` and `object-fit`; and a
keyword-only `interaction` category (`cursor`, `pointer-events`, `user-select`). `shortNames()` names
them all (`df-mx-auto`, `df-start-sm`, `df-uppercase`, `df-invisible`, `df-object-cover`, `df-select-none`).
