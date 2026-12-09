---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

Two authoring slips now fail the build with a clear message, instead of writing broken output or crashing.

- **A subsystem recipe naming a token that doesn't exist.** A borders, colours, typography, effects or animation recipe field that names a missing variant (`width: "nope"`) or a colour by its short name (`color: "ink"`) used to write `var(borders.width.nope)` / `var(ink)`. It now fails the build, collect-all, naming the recipe, the field and what exists: `borders.box.default: 'border-width' reads 'borders.width.nope', which doesn't exist (known: "thick")`, or `… a colour is written in full: "colors.ink"`. A missing keyframe reads `names keyframe 'missing', which doesn't exist (known: "fadeIn")`. Components and globals already had this check.
- **`modes` or `responsive` written as an object.** `modes: { dark: "#…" }` crashed with a bare `TypeError`. It now fails with `colors.accent: "modes" is a list of entries, not an object — write modes: [{ mode: "dark", base: … }]` (and the same for `responsive`).

A child theme that removes a token a recipe still names reports it through the first check, with the removed path noted.
