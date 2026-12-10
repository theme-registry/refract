/**
 * The JSON adapter's output IR — a format-neutral **document fragment**.
 *
 * A JSON-specific lowering artifact, derived inside the adapter from the format-neutral
 * {@link ThemeModel}. Where the CSS adapter's `TUnit` is `string`, the JSON adapter's is
 * this {@link JsonDoc} object; `join` shallow-merges fragments per bucket (the buckets are
 * flat, full-address-keyed maps, so keys never collide across fragments).
 *
 * The doc mirrors the Model's two kinds of thing plus its config: **tokens** (property
 * leaves), **ruleSets** (recipes / layout presets / composition / reset), **keyframes**,
 * and the theme-global `breakpoints` / `containers`. Each leaf is the JSON mirror of the
 * Model's `Ref` — carrying the token `ref` path AND the resolved `value` (the parts a
 * tokens-only DTCG export cannot represent: recipes, states, responsive rule overrides,
 * and composition-by-reference all survive as data here).
 */

import type { Literal, Orientation, ResponsiveQueryKind, StructuredValue } from "@theme-registry/refract";

/**
 * A rendered leaf — the JSON mirror of the Model's `Ref`.
 *
 * - `value` — the resolved literal (present in `both` / `value` ref modes; and in `path`
 *   mode only for a pure literal that has no `ref`).
 * - `ref`   — the token path this leaf references (`"colors.primary.dark"`), or — on a
 *   derived token leaf — its derivation source. Present in `both` / `path` modes.
 * - `fn` / `arg` — the derivation carried on a derived token (`darken(colors.primary, 20)`).
 * - `wrap`  — an adapter output-wrap hint (e.g. `blur`) kept as data.
 * - `struct`— a structured compound value (§15) for shadow / transition tokens — an array of
 *   layers/parts kept as data; each layer's `color` is a `colors.*` token-path ref (the RN/JSON
 *   consumer resolves it). Present whenever the Model `Ref` carries structure, in any ref mode.
 */
export type JsonLeaf = {
  ref?: string;
  fn?: string;
  arg?: unknown;
  wrap?: string;
  value?: Literal;
  struct?: StructuredValue;
  /** §W6b — set (to the parent var name) when this token is an external passthrough; `value` is the `var(…)`. */
  external?: string;
  /** components: reads the variable of this name that the recipe group sets in `vars` (in every ref mode:
   *  its value depends on the state). */
  local?: string;
  /** components: a composite value, its parts written one after the other. */
  join?: JsonLeaf[];
};

/** One conditioned override on a rule-set — the Model's condition axes + its declarations. */
export type JsonOverride = {
  state?: string;
  breakpoint?: string;
  query?: ResponsiveQueryKind;
  orientation?: Orientation;
  container?: string;
  size?: string;
  variant?: string;
  target?: string;
  /** A condition on what the element contains — a state name (CSS `:has(<state>)`). */
  has?: string;
  /** Whose element the condition is on — the part (in the same recipe group) carrying `state` / `has`. */
  within?: string;
  /** The pseudo-element the override styles (`placeholder`, `before`, …), from a `pseudo` block. */
  pseudo?: string;
  /** A mode condition on the element: `"size.sm"`, or a combination (all apply) sorted by mode name. */
  mode?: string | readonly string[];
  /** §32, utilities: a mode value on the element or an ancestor (`"dark"`, `"tone.danger"`). */
  around?: string;
  /** §32, utilities: a media condition: `print`, `motion-reduce` or `motion-safe`. */
  env?: string;
  /** §32, utilities: the `state` is a marked parent's (`group`) or an earlier sibling's (`peer`). */
  marker?: "group" | "peer";
  /** components: the component-local variables it sets again, by name. */
  vars?: Record<string, JsonLeaf>;
  declarations: Record<string, JsonLeaf>;
};

/** One globals element variant (§9) as data — a delta-only modifier's declarations + overrides. */
export type JsonGlobalsVariant = {
  declarations: Record<string, JsonLeaf>;
  overrides: JsonOverride[];
};

/**
 * A rule-set as data — recipes / layout presets / composition (`references`) / globals
 * (`selector` + `kind:"reset"` preset layer or `kind:"globals"` themed element with `variants`).
 */
export type JsonRuleSet = {
  kind?: "recipe" | "utility" | "reset" | "globals";
  /** `kind:"utility"` only (§28): what the class sets — its family, token, and state or breakpoint. */
  utility?: { family: string; token: string; state?: string; breakpoint?: string; container?: string; size?: string };
  selector?: string;
  references?: string[];
  /** components: the recipe this variant sibling belongs to (`root-lg` → `root`), so another component's
   *  `within: "components:<group>.root"` can be expanded to every class a root may carry. */
  variantOf?: string;
  /** layout columns: a rule for the direct children of rule-set `of` (`class`: the child's own class;
   *  absent: every direct child, at zero specificity). */
  child?: { of: string; class?: string };
  /** components: modes the item fixes for its own subtree (`{ tone: "neutral", size: "sm" }`). */
  fixedModes?: Record<string, string>;
  /** components: the component-local variables the item sets, by name; `local` leaves of its group read them. */
  vars?: Record<string, JsonLeaf>;
  declarations: Record<string, JsonLeaf>;
  overrides: JsonOverride[];
  /** `kind:"globals"` only (§9): named delta-only element variants, kept as data. */
  variants?: Record<string, JsonGlobalsVariant>;
};

/** One keyframe step — its verbatim stop + the declarations at that stop. */
export type JsonKeyframeStep = { stop: string; declarations: Record<string, JsonLeaf> };

/** A named keyframe definition — an ordered list of steps. */
export type JsonKeyframe = { steps: JsonKeyframeStep[] };

/** One named query container (§10.5) as data. */
export type JsonContainer = { type: "inline-size" | "size"; sizes: Record<string, number> };

/**
 * The JSON adapter's output unit — a document fragment. Every bucket is a flat map keyed by
 * a full Model address (`"colors.primary.dark"`, `"colors.solid.primary"`), so `join` is a
 * shallow per-bucket merge. A whole theme is one {@link JsonDoc} with every bucket populated.
 */
export type JsonDoc = {
  breakpoints?: Record<string, number>;
  containers?: Record<string, JsonContainer>;
  tokens?: Record<string, JsonLeaf>;
  /**
   * Token values per mode: mode value (`"dark"` for the theme mode, `"tone.danger"` for another) →
   * token path → leaf. Only what each mode re-values; a path not listed keeps its `tokens` value.
   */
  modes?: Record<string, Record<string, JsonLeaf>>;
  ruleSets?: Record<string, JsonRuleSet>;
  keyframes?: Record<string, JsonKeyframe>;
};

/**
 * How a leaf renders its reference:
 * - `both`  — `ref` (+ `fn`/`arg`/`wrap`) AND the resolved `value` (default; strongest proof + most useful).
 * - `path`  — the `ref` only (a literal with no ref still emits its `value`).
 * - `value` — the resolved `value` only (DTCG-like literals, but with recipes/states/composition).
 */
export type RefsMode = "both" | "path" | "value";

/** Per-adapter knobs. JSON keys are Model addresses, so there are no CSS-style prefix options. */
export type JsonAdapterOptions = {
  /** How referenced leaves render (default `both`). */
  refs?: RefsMode;
  /** Pretty-print indent (spaces) for emitted files. Default `2`; `0` = minified. */
  indent?: number;
};
