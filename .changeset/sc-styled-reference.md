---
"@theme-registry/refract-styled-components": patch
---

TS output: every emitted module starts with `/// <reference path="./styled.d.ts" />`, so `props.theme` is
typed even when an app compiles `theme.ts` on its own (a tsconfig `files` list, or `tsc theme.ts`).
