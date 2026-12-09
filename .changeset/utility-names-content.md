---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
---

Utility classes: short names and a content scan. `naming.className` sees utilities as `kind: "utility"`
with their family, token, state and breakpoint; `shortNames()` from `@theme-registry/refract/naming`
gives `df-p-md`, `df-md-p-lg`, `df-hover-bg-accent`, `df-flex` and short recipe classes
(`df-button-solid`), with `rename` and `recipes: false`. A build target's `content` globs (and
`refract build --content`) keep only the utility classes an app's files use; `keep` adds more.
