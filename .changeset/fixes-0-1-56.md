---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-json": patch
"@theme-registry/refract-styled-components": patch
---

- Each package's build removes `dist/` first, so stale chunks no longer ship (the core tarball carried a dozen old ones).
- CSS writes every extra on a colour's base (`subtle`, a `{ ref }` one as `var(--…)`), not only `text`.
- A derivation variant keeps its own `text` (`{ modifiers: [{ darken: 10 }], text: "#eee" }`) instead of the property's.
- `{ ref, base }` on a variant or a mode fails with `REFRACT_E_VALIDATION` instead of dropping `base`.
- `refract init` suggests `createCssAdapter(/* { prefix: "app" } */)`.
- styled-components' `<GlobalStyle />` follows `modes.nesting`: outer modes' blocks first, and a mode listed before `theme` keeps its values under a `data-theme` set inside it (`:where([data-tone="danger"]) [data-theme="dark"]`), as in CSS.
- Source maps no longer embed the sources (`sourcesContent`); stack traces still name the TypeScript files and lines. The core package drops from 12 to 4.5 MB unpacked.
- `pnpm lint` works (ESLint 9 + typescript-eslint) and runs in CI; unused code it found is removed.
