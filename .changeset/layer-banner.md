---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
---

`layer` works with every emit mode. The CSS adapter wraps each emitted file (split, subsystem and per-component files) in the same cascade layer, so several files behave like one; the SCSS adapter wraps its rules files but not a `$variables` partial. A dotted name nests (`layer: "vendor.diffract"`), and `layer: { name, order }` also writes `@layer <order>;` first in every file, for a theme whose app owns every layer (a published package should leave the order to the app). `reducedMotion` now goes in the file with the animations (the split styles file, or the subsystem `animation` file); it fails clearly with the `components` mode. A bad layer name is a build error.

`banner` on a build target starts every emitted stylesheet and module with `/*! <name> <version> | <license> | built with Refract <version> */`. `banner: true` reads the `package.json` closest to `outDir`, an object sets the fields, and a string is the exact text. JSON files, Sass partials, the guide and the preview get none, and no date or hash is added, so the output stays reproducible.
