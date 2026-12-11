---
"@theme-registry/refract": patch
---

Generated shades can follow modes now (opt-in), and the docs no longer cite internal notes.

- **`shadesFollowModes: true`** (a `createTheme` option, and in `theme.config`): in every mode that changes a colour's base, the colour's generated shades (tones, steps, harmonies, and shades built from other shades) are recomputed from the mode's base, the same way they were generated. A shade the mode sets itself (`target`) wins. `override()` children keep the option. Off by default until 1.0, then on; with it off, output is byte-identical. `REFRACT_W_MODE_SHADE` now names the option.
- **Messages:** two error messages cited internal design records ("ADR 0003", "ADR 0005"); they no longer do. Codes and paths are unchanged.
- **Docs:** internal section references removed from the guides and site; the contract page says what holds until 1.0 and heads its tiers "at 1.0"; the Colors page points to the contrast audit; the Components example lists rules in the order they're emitted; the diff page's comparison is stated precisely.
