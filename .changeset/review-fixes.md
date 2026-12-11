---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-json": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-mcp": patch
"create-refract-theme": patch
---

Refract no longer declares a `typescript` peer, so it installs next to TypeScript 6 or 7. A `.ts` config is loaded
by Node's own type stripping when no usable `typescript` (5 or 6) is installed, and the vendored colour helper ships
as JS. Packages no longer include source maps (core: 4.7 MB → 2.5 MB unpacked). New warning
`REFRACT_W_MODE_SHADE`: a generated shade used by the theme keeps its default-mode value in a mode that changes its
colour's base (from 1.0 it follows the mode). Output is unchanged.
