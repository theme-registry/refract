---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

`within` works in every output, with the same selectors as the CSS adapter. Before, SCSS, styled-components and the CSS `components` emit mode stopped the build.

- **SCSS** nests the rule under the part with the parent selector: `.df-components-list-item:hover & { … }`, one parent per variant. Its `components` emit mode does the same.
- **styled-components** nests it inside the recipe's `css` and finds the parent by Refract's class name. When a recipe uses `within`, the module exports a typed `classNames` (also on the runtime theme), and the app puts the class on the parent: `styled.li.attrs({ className: classNames.components.list.item })`. A dark value gets its own block, with the theme attribute above the parent.
- **The CSS `components` emit mode** writes the rule in the part's own file (`list-title.css`).

`has`, `target`, pseudo-elements, breakpoints and another component's recipe (`components:rating.root`) work in all of them. Adapter authors get `withinRecipes`, `withinOverridesOf` and `orderWithin` from `@theme-registry/refract/adapter-kit`, so a new output writes the same rules.

Fix: the styled-components adapter's `language: "js"` output wrote `as const`, which isn't JavaScript; the `.js` files now parse.
