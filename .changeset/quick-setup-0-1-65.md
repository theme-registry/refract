---
"@theme-registry/refract": patch
---

Generated scales for borders, effects and animation, and a Quick setup guide.

- **`ratio` / `step` scales beyond layout.** Any numeric property in `borders` (`radius`, `width`, `offset`), `effects` (`opacity`, `zIndex`, `blur`) and `animation` (`duration`, `delay`) now generates its steps from a base, the way layout spacing does: `radius: { base: 2, ratio: 2, steps: ["sm", "md", "lg", "xl"] }` gives 2, 4, 8 and 16 px. Without `steps` the names are `xs`…`4xl`. Authored variants win over a generated step, `override()` of the base regenerates the steps, and the DTCG profile round-trips them. Before, these settings were silently ignored, and `defineTheme` accepted paths (`borders.radius.md`) that then failed the build. A theme that doesn't use them builds byte-identical output.
- **A `ratio` needs a number base:** `radius: { base: "4px", ratio: 2 }` fails with `REFRACT_E_PROPERTY`, naming the fix.
- **Docs:** a new Quick setup section on refract.style (five steps from a brand colour to a component, each compiled live) and the "since / before 0.1.x" notes removed from the guides; the Markdown pages keep the live editors' source.
