---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-json": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-mcp": patch
---

- CSS: a scoped child theme under `reducedMotion` no longer rewrites every `motion-reduce` rule; its rules are marked `!important` like the parent's, so the unchanged ones drop out of the scoped file (a 0.1.55 regression).
- CSS: `reducedMotion: "scoped"` writes the reduce block only for elements carrying one of the theme's classes (`:where([class^="df-"], [class*=" df-"])`, zero specificity), so a theme added to an existing app leaves the app's own animations alone. `true` keeps the blanket `*` rule.
- Build: `refract build` removes the files the previous build wrote into `outDir` and this one didn't (an emptied split part, a trimmed component), listed in `outDir/.refract-build.json` per adapter, and reports them. `emitTheme` does the same with `removeStale: true` (off by default) and returns them as `removed`. A file the build didn't write is never touched.
- npm keywords on the core and adapter packages.
