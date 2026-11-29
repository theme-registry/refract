/**
 * Type-level gate for raw-theme aliases and recipe variant deltas, authored as `satisfies RawTheme`
 * (checked by `npm run typecheck`, never at runtime — see `rawTheme.satisfies.ts`).
 *
 * - The docs' "Aliases" example verbatim (docs/authoring.md): a whole-property alias, an aliased
 *   `base`, alias variants, an alias mode and a cross-subsystem alias variant.
 * - A semantic colour layer: `tones: false` + aliased base / variants / targeted mode, and an alias
 *   responsive `base`.
 * - A derivation on an aliased palette (`{ ref, modifiers }` sourcing another palette's step).
 * - A recipe variant delta carrying `states` (map and list form), `responsive`, and the `null`
 *   removal sentinel.
 */
import type { RawTheme } from "../../src/core";

export const docsAliases = {
  colors: {
    accent: { base: "#e64980", modes: [{ mode: "dark", base: "#f783ac" }] },
    highlight: { ref: "colors.accent" },
    link: {
      base: { ref: "colors.accent" },
      variants: { hover: { ref: "colors.accent.dark" }, visited: { ref: "hover" } },
      modes: [{ mode: "dark", ref: "colors.accent.light" }],
    },
  },
  borders: { radius: { base: 6, variants: { card: { ref: "layout.spacing.md" } } } },
} satisfies RawTheme;

export const semanticLayer = {
  breakpoints: { md: 768 },
  colors: {
    neutral: { base: "#868e96", steps: [50, 100, 900] },
    surface: {
      base: { ref: "colors.neutral.50" },
      tones: false,
      variants: { canvas: { ref: "colors.neutral.100" }, raised: { base: { ref: "colors.neutral.50" } } },
      modes: [
        { mode: "dark", ref: "colors.neutral.900" },
        { mode: "dark", target: "canvas", ref: "colors.neutral.900" },
      ],
      responsive: [{ breakpoint: "md", base: { ref: "colors.neutral.100" } }],
    },
    ink: {
      base: { ref: "colors.neutral.900" },
      tones: false,
      variants: { "6": { ref: "colors.neutral.900", modifiers: [{ alpha: 6 }] } },
    },
  },
} satisfies RawTheme;

export const variantDeltas = {
  colors: { primary: "#4dabf7" },
  borders: { width: 1 },
  components: {
    recipes: {
      table: {
        row: {
          borders: "box.default",
          css: { color: "red" },
          variants: {
            loud: { css: { color: "blue" }, states: { hover: { css: { color: "green" } } } },
            list: { states: [{ state: "aria-disabled", within: "row", css: { opacity: 0.5 } }] },
            wide: { responsive: [{ breakpoint: "md", css: { padding: "1rem" } }] },
            flat: { borders: null },
          },
        },
      },
    },
  },
} satisfies RawTheme;
