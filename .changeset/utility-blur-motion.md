---
"@theme-registry/refract": patch
---

Utility classes for blur and motion. `effects` gets `blur` and `backdrop-blur` from the `effects.blur`
scale (`filter: blur(var(…))`; one filter per element). A new `motion` category: `transition` (the
`effects.transitions` tokens), `duration`, `ease` and `delay` (transition-duration, -timing-function
and -delay from the `animation` scales), and `transition-none` with `keywords: true`. The CSS
adapter's `reducedMotion` block neutralises them. `shortNames()`: `df-blur-sm`, `df-backdrop-blur-sm`,
`df-transition-slow`, `df-duration-fast`, `df-ease-in`, `df-delay-short`.
