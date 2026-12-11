/**
 * Type-level gate for §42 typed token paths (checked by `pnpm typecheck`, never at runtime).
 *
 * `full` uses every generator `TokenPaths` mirrors — named tones, numeric steps, a harmony (both forms),
 * extras on a colour and on its variants, the type scale's default ladder, a layout scale with `none`,
 * keyframes, component composition — and must pass. Each `@ts-expect-error` below must fail.
 */
import { defineTheme, ref, type RecipePaths, type TokenPaths } from "../../src/core";
import type { RawTheme } from "../../src/core";

export const full = defineTheme({
  colors: {
    brand: { base: "#3366ff", text: "#fff", variants: { soft: { base: "#e6ecff", text: "#123" } } },
    neutral: { base: "#888888", steps: [100, 500, 900], variants: { "ink-6": { ref: "900", modifiers: [{ alpha: 6 }] } } },
    hue: { base: "#ff6600", harmony: "triadic" },
    pair: { base: "#00aa88", harmony: { analogous: ["mint", "sea"] } },
    flat: { base: "#000000", tones: false },
    recipes: { solid: { brand: { background: "brand", color: "brand.text" } } },
  },
  typography: { fontSize: { base: 16, ratio: "major-third" }, fontWeight: { base: 400, variants: { bold: 700 } } },
  layout: { spacing: { base: 16, step: 4, steps: { sm: 2, lg: 6 } }, gutters: { base: 24 } },
  animation: { keyframes: { spin: { from: { transform: "rotate(0)" }, to: { transform: "rotate(360deg)" } } } },
  components: {
    recipes: {
      button: {
        primary: {
          colors: "solid.brand",
          css: {
            padding: ref("layout.spacing.lg"),
            gap: ref("layout.gutters.none"),
            fontSize: ref("typography.fontSize.2xl"),
            borderColor: ref("colors.brand.darker"),
            background: ref("colors.brand.soft.text"),
            outlineColor: ref("colors.neutral.500"),
            color: ref("colors.hue.triadic2"),
            caretColor: ref("colors.pair.sea"),
            accentColor: ref("colors.brand.text"),
            animationName: ref("animation.keyframes.spin"),
          },
        },
      },
    },
  },
});

// The result is still a RawTheme.
export const asRaw: RawTheme = full;

// A path the theme has is a TokenPaths member; one it doesn't isn't.
export const known: TokenPaths<typeof full> = "colors.neutral.ink-6";
// @ts-expect-error — a typo is not a path of the theme
export const unknownPath: TokenPaths<typeof full> = "colors.brnd";
export const recipe: RecipePaths<typeof full, "colors"> = "solid.brand";

// A plain string isn't checked: computed paths keep working.
const computed: string = ["colors", "brand"].join(".");
export const dynamic = defineTheme({ colors: { brand: "#123456" }, components: { recipes: { b: { x: { css: { color: ref(computed) } } } } } });

// A bare name is a colour's sibling step, not a path: never checked.
export const sibling = defineTheme({ colors: { ink: { base: "#111111", steps: [900], variants: { faint: { ref: "900", modifiers: [{ alpha: 10 }] } } } } });

export const typo = defineTheme({
  colors: { brand: "#3366ff" },
  components: {
    recipes: {
      b: {
        x: {
          css: {
            // @ts-expect-error — unknown token path, reported on its own line
            color: ref("colors.brnd"),
          },
        },
      },
    },
  },
});

export const badRecipe = defineTheme({
  colors: { brand: "#3366ff", recipes: { solid: { brand: { background: "brand" } } } },
  components: {
    recipes: {
      b: {
        // @ts-expect-error — no colors recipe "solid.nope"
        x: { colors: "solid.nope" },
      },
    },
  },
});

export const badShape = defineTheme({
  // @ts-expect-error — not a RawTheme: a colour can't be a number
  colors: { brand: 5 },
});

// §43 — subsystem recipe values are checked against the tokens they name; a literal passes.
export const recipeValues = defineTheme({
  colors: { brand: { base: "#3366ff", text: "#fff" }, recipes: { solid: { brand: { background: "brand", color: "brand.text", borderColor: "transparent" } } } },
  typography: { fontSize: { base: 16, variants: { lg: 20 } }, recipes: { body: { lg: { fontSize: "lg" }, base: { fontSize: "base" } } } },
  layout: { spacing: { base: 16, variants: { lg: 24 } }, sizes: { base: 40 }, recipes: { box: { card: { paddingX: "lg", height: "base", background: "white" } } } },
  borders: { width: { base: 1 }, recipes: { edge: { lead: { side: "start", width: "base", color: "colors.brand" } } } },
});

export const badRecipeValues = defineTheme({
  colors: { brand: "#3366ff", recipes: { solid: {
    // @ts-expect-error — colors.brand.nope doesn't exist
    brand: { background: "brand.nope" } } } },
  typography: { fontSize: { base: 16 }, recipes: { body: {
    // @ts-expect-error — typography.fontSize.xxl doesn't exist
    big: { fontSize: "xxl" } } } },
  layout: { spacing: { base: 16 }, recipes: { box: {
    // @ts-expect-error — layout.spacing.huge doesn't exist
    card: { paddingX: "huge" } } } },
});

// §43 — a token path as a bare string where CSS is expected is a missing ref().
export const literalPath = defineTheme({
  colors: { ink: "#222222" },
  components: { recipes: { b: { x: { css: {
    // @ts-expect-error — bare string in css is literal CSS
    color: "colors.ink",
  } } } } },
  globals: { elements: { a: {
    // @ts-expect-error — bare string in a globals element is literal CSS
    color: "colors.ink",
  } } },
});

// §44 — generated scales on borders / effects / animation name real paths.
export const moreScales = defineTheme({
  borders: { radius: { base: 2, ratio: 2, steps: ["sm", "md", "lg"] }, width: { base: 1, step: 1, steps: { thin: 1, thick: 2 } },
    recipes: { card: { base: { radius: "lg", width: "thin" } } } },
  animation: { duration: { base: 200, ratio: 1.5 } },
  components: { recipes: { c: { x: { css: { borderRadius: ref("borders.radius.md"), transitionDuration: ref("animation.duration.xl") } } } } },
});

export const badScale = defineTheme({
  borders: { radius: { base: 2, ratio: 2, steps: ["sm", "md"] }, recipes: { card: {
    // @ts-expect-error — borders.radius.xl isn't one of the named steps
    base: { radius: "xl" } } } },
});
