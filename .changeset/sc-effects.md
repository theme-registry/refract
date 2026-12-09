---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

styled-components writes shadows, transitions and keyframes. Before, it silently dropped a declaration that referenced one: a focus ring's `box-shadow`, a card shadow, a spinner's `animation-name`.

- **Shadow and transition tokens** are composed strings on the theme object (`theme.effects.shadowFocus`), with the same text as the CSS adapter's and colours resolved. When one of a shadow's colours has a dark value, the shadow gets a `theme.modes.dark` value too, and recipes switch to it like any other moded token.
- **Keyframes** are written in the `GlobalStyle` as `@keyframes <prefix>-<name>`, named as the CSS adapter names them, and `animationName: ref("animation.keyframes.spin")` writes that name. A keyframe colour with a dark value reads a CSS variable that the `GlobalStyle` sets per mode, so the animation follows the theme. Render `<GlobalStyle />` once inside the provider.

Adapter authors get `composeEffect` and `effectColors` from `@theme-registry/refract/adapter-kit`: the shadow, transition and gradient text the CSS adapter writes, with each colour written by a callback. The SCSS adapter now uses them too (same output).
