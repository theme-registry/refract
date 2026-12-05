/**
 * Type-level gate for `pseudo` blocks, authored as `satisfies RawTheme` (checked by `npm run
 * typecheck`, never at runtime — see `rawTheme.satisfies.ts`).
 *
 * - The docs' "Pseudo-elements" example: a component part with a `placeholder` block (own states),
 *   a `before` block with `has` + `within`, a variant delta dropping a block with `null`.
 * - A globals element `pseudo` block (flat declarations) and one on a globals variant.
 * - Negative cases: an unknown pseudo-element name, and `pseudo` on a subsystem that doesn't take it.
 */
import type { RawTheme } from "../../src/core";

export const docsPseudo = {
  components: {
    recipes: {
      field: {
        input: {
          css: { color: { ref: "colors.text" } },
          pseudo: {
            placeholder: {
              css: { color: { ref: "colors.text.placeholder" } },
              states: [{ state: "disabled", css: { opacity: "0.5" } }],
            },
          },
          variants: { bare: { pseudo: { placeholder: null } } },
        },
      },
      checkbox: {
        root: { css: { display: "inline-flex" } },
        box: {
          pseudo: {
            before: {
              css: { content: '""', inset: "3px", opacity: "0" },
              states: [{ has: "checked", within: "root", css: { opacity: "1" } }],
              responsive: [{ breakpoint: "md", query: "min", css: { inset: "4px" } }],
            },
          },
        },
      },
    },
  },
  globals: {
    elements: {
      input: {
        pseudo: { placeholder: { color: { ref: "colors.text.placeholder" } } },
        variants: { quiet: { pseudo: { placeholder: { opacity: "0.6" } } } },
      },
    },
  },
} satisfies RawTheme;

export const unknownPseudo = {
  // @ts-expect-error — not a known pseudo-element name
  components: { recipes: { field: { input: { pseudo: { nope: { css: {} } } } } } },
} satisfies RawTheme;

export const pseudoOnColours = {
  // @ts-expect-error — colour recipes don't take `pseudo` blocks
  colors: { brand: "#3355ff", recipes: { solid: { primary: { pseudo: { before: {} } } } } },
} satisfies RawTheme;
