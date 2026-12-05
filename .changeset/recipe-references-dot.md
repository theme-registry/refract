---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
---

Every reference to a recipe names a variant with a dot, like a token path:
`colors: "solid.primary.sm"`, `variant: "primary.sm"`, `within: "root.sm"`. The emitted class keeps the
dash (`.t-colors-solid-primary-sm`), and the dash form is still accepted.

A part can follow its root's variant: a state entry with `within` needs no `state` or `has` of its own,
so `{ within: "root.sm", css: { width: "12px" } }` on a badge's `icon` emits
`.t-components-badge-root-sm .t-components-badge-icon { width: 12px; }`.
