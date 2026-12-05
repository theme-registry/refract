---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

Pseudo-elements: a `pseudo` block on component recipe items and globals elements.

- `pseudo: { <name>: { css, states?, responsive? } }` next to `states` styles a part of the element
  (`::placeholder`, `::before`, …). Inside a block, `state` / `has` / `within` / `target` describe the
  element and the pseudo-element is written last: `.x[disabled]::placeholder`,
  `.root:has(:checked) .box::before`. Globals elements take the same block with flat declarations.
- Names: `before`, `after`, `placeholder`, `selection`, `marker`, `first-line`, `first-letter`,
  `backdrop`, `file-selector-button`, and `range-thumb` / `range-track`, whose vendor selectors are
  written as separate rules.
- A recipe variant carries its own `pseudo` delta, merged by name; `null` drops an inherited block.
- New error `REFRACT_E_PSEUDO`: an unknown name, a `before` / `after` block without `content`, or
  `variants` / `pseudo` inside a block.
- Adapter contract: optional `allowedPseudos` (next to `allowedStates`); `adapter-kit` adds
  `KNOWN_PSEUDOS`, `PSEUDO_SELECTORS`, `conditionSuffixes`, `elementConditionSuffix`, `pseudoSuffixes`.
  Subsystems opt in with `pseudo: true`.
- CSS, SCSS and styled-components render every name; JSON keeps `pseudo` on each override; the DTCG
  profile schema and reader/writer carry the block. `RawTheme` types it (`PseudoName`) on components
  and globals only.

Themes without `pseudo` emit byte-identical output.
