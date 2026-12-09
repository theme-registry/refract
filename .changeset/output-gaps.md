---
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-css": patch
---

styled-components: a breakpoint that isn't an identifier is read as `theme.media["2xl"]`, and a digit-led
column class (`.\32 xl-6`) is escaped correctly in template source. A `js` emit imports `./media.js` /
`./scheme.js`, so Node's ESM loader resolves them. The TS output's vendored `media.ts` / `scheme.ts`
type-check under `strict`, and the `DefaultTheme` augmentation is now `styled.d.ts`: TypeScript skipped
`theme.d.ts` beside `theme.ts` (delete the old file from the output folder). A root `data-theme="light"`
now beats a dark OS, and with `scheme: "attribute" | "both"` light and dark islands nest two levels deep.

CSS `components` mode, `inline: false`: the variables file now carries the used tokens' mode blocks
(dark, `[data-theme]`, non-theme modes) and keeps references as written, defining the variables they read.
