import type { NamingOverrides } from "@theme-registry/refract/adapter-kit";
/**
 * The SCSS adapter's option + output types.
 *
 * `TUnit = string` (like CSS) — SCSS is a text format. What differs from the CSS adapter:
 * tokens lower to compile-time Sass **`$variables`** (not `:root` custom properties), refs render
 * as `$dt-…` (not `var(--…)`), and rule-sets nest their state/breakpoint overrides with `&` /
 * `@media` in idiomatic Sass. Recipes are emitted as **classes** (composition = class list, the CSS
 * option-C model), so the output compiles to the same class surface as CSS from a Sass source.
 */

/** SCSS output unit — a string of Sass source. */
export type ScssUnit = string;

/** The resolved composition class for one component variant (referenced classes + own delta). */
export type ResolvedComponentClass = { className: string; classList: string[] };

export type ScssAdapterOptions = {
  /** Identifier prefix for `$variables` and class names (`$dt-colors-primary`, `.dt-colors-solid-primary`). Default `dt`. */
  prefix?: string;
  /** Bake resolved literal values into declarations instead of `$var` references (drops the `$variables`). */
  inline?: boolean;
  /** Indent width (spaces) for nested Sass blocks. Default `2`. */
  indent?: number;
  /**
   * §W9 — wrap the emitted rules in a named cascade `@layer` (compiles to a CSS `@layer`). `true` uses
   * `"refract"`; a string sets a custom name (a dotted one nests). Off by default (byte-identical). Every
   * rules file is wrapped; a `$variables` partial isn't (it writes no CSS, and a block would make its
   * variables local). `{ name, order }` also writes `@layer <order>;` first — for an app's own theme only.
   */
  layer?: string | boolean | { readonly name: string; readonly order?: readonly string[] };
  /**
   * §30 — append a `@media (forced-colors: active)` block for Windows High Contrast, as the CSS adapter's
   * `forcedColors` does: an edge for recipe rules that paint a background with no border or outline, a
   * transparent outline for focus rings drawn with a box-shadow. Outside any `layer`, in every rules file.
   * Off by default (byte-identical).
   */
  forcedColors?: boolean;
  /**
   * §32 — component variants that repeat their base (`button-solid` / `-soft` / `-ghost`, written one after
   * another) write the declarations they share once, under a selector list (`.a, .b, .c { … }`), and only the
   * differences in each variant's block. A declaration is shared only when no variant's states, modes or
   * breakpoints set a property of its family, so the compiled cascade is the same. Off by default.
   */
  shareVariantBase?: boolean;
  /**
   * §33 — `"light-dark"`: the CSS adapter's option. A colour the theme mode re-values is a custom property
   * written once as `light-dark(<light>, <dark>)`, with `color-scheme` on the root and under `[data-theme]`.
   */
  colorScheme?: "blocks" | "light-dark";
  /**
   * General modes — an optional prefix for the mode attributes in recipe / globals mode rules: `"df"` →
   * `&[data-df-size="sm"]`. Give every adapter of a theme the same prefix. Default none (`data-size`).
   */
  modePrefix?: string;
  /**
   * Rename classes (§7B / §28): the CSS adapter's `NamingOverrides` — `className(address, defaults)` for
   * recipe, column and utility classes (`shortNames()` from `@theme-registry/refract/naming`). Two
   * classes that come out the same fail the build. Absent ⇒ the built-in names.
   */
  naming?: NamingOverrides;
};
