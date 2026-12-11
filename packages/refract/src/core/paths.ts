/**
 * §42 — typed token paths (0.1.63, opt-in). Types only, plus the `defineTheme` identity helper.
 *
 * Two ways to have `tsc` catch a mistyped path:
 *  - **Inferred** — wrap the theme literal in {@link defineTheme}. Every `ref("…")` / `{ ref: "…" }` that
 *    starts with a subsystem name must be a path the theme has, and every component composition field
 *    (`colors: "solid.primary"`) must name a recipe the theme defines.
 *  - **Generated** — `refract build` with `types` writes a `.d.ts` that fills {@link RefractPaths}; then
 *    `ref()` itself only accepts those paths (with editor completion), anywhere in the project.
 *
 * The inferred paths mirror the generators (colour tones and harmonies, scale steps, extras such as
 * `text`). Where the build decides at run time, the type accepts a little more than the build does; it
 * never rejects a path the build has. The build stays the final check.
 */
import type { RawTheme } from "./rawTheme";

/**
 * The project's token paths, filled by the `.d.ts` that `refract build` writes with `types`. Empty, it
 * leaves `ref()` accepting any string.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by declaration merging
export interface RefractPaths {}

/** A path `ref()` accepts: the generated list when there is one, else any string. */
export type KnownTokenPath = keyof RefractPaths extends never ? string : Extract<keyof RefractPaths, string>;

/** The subsystems whose tokens a path can name. */
export type TokenSubsystem = "colors" | "typography" | "effects" | "borders" | "animation" | "layout";

type Name<K> = K extends string | number ? `${K}` : never;
type KeysOf<O> = O extends object ? (O extends readonly unknown[] ? never : Name<keyof O>) : never;
type Elements<A> = A extends readonly (infer E)[] ? Name<E> : never;

/** The default step ladder of the type scale and the layout scales. */
type Ladder = "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl";
/** The named tones a colour gets unless it lists `steps` (then those) or sets `tones: false`. */
type Tones = "light" | "lighter" | "dark" | "darker";
type HarmonyNames = {
  complement: "complement";
  analogous: "analogous1" | "analogous2";
  "split-complement": "split1" | "split2";
  triadic: "triadic1" | "triadic2";
  tetradic: "tetradic1" | "complement" | "tetradic2";
};

/** Keys of a property object that are settings, not names of tokens. */
type Settings =
  | "base" | "variants" | "responsive" | "modes" | "steps" | "ratio" | "step" | "precision" | "unit"
  | "baseFontSize" | "algorithm" | "tones" | "lightenBy" | "darkenBy" | "harmony" | "external" | "ref"
  | "modifiers" | "range";

type StepNames<V> = V extends { steps: infer S } ? (S extends readonly unknown[] ? Elements<S> : KeysOf<S>) : never;
type ScaleNames<V> = V extends { ratio: unknown } | { step: unknown } | { algorithm: unknown }
  ? [StepNames<V>] extends [never] ? Ladder : StepNames<V>
  : StepNames<V>;
type Harmony<V> = V extends { harmony: infer H }
  ? H extends keyof HarmonyNames ? HarmonyNames[H]
  : H extends Record<string, readonly (infer N)[]> ? Name<N>
  : never
  : never;

type Variants<V> = V extends { variants: infer X } ? X : never;
/** A property's own extras (`text`, …): object keys that aren't settings. */
type Extras<V> = V extends object ? (V extends readonly unknown[] ? never : Exclude<KeysOf<V>, Settings>) : never;
/** `<variant>.<extra>` — a variant's own extras, and the property's extras on every variant. */
type VariantExtras<V, All extends string> = {
  [N in KeysOf<Variants<V>>]: `${N}.${Extras<Variants<V>[N & keyof Variants<V>]> | Extras<V>}`;
}[KeysOf<Variants<V>>] | (All extends string ? `${All}.${Extras<V>}` : never);

type GeneratedNames<S extends string, P extends string, V> =
  | ScaleNames<V>
  | (S extends "colors" ? Tones | Harmony<V> : never)
  | (S extends "layout" ? (P extends "spacing" | "gutters" ? "none" : never) : never);

type PropertyNames<S extends string, P extends string, V> =
  | KeysOf<Variants<V>>
  | GeneratedNames<S, P, V>
  | Extras<V>
  | VariantExtras<V, GeneratedNames<S, P, V>>;

/** Property keys of a subsystem block that hold no tokens of their own. */
type NotProperties = "recipes" | "container" | "columns" | "keyframes";

type SubsystemPaths<S extends string, B> = {
  [P in KeysOf<B>]: P extends NotProperties ? never : `${S}.${P}` | `${S}.${P}.${PropertyNames<S, P, B[P & keyof B]>}`;
}[KeysOf<B>];

/** Layout's structural tokens — the container's and the column grid's (`layout.container--inset`, …). */
type StructuralPaths = `layout.${"container" | "columns"}--${string}`;

type KeyframePaths<T> = T extends { animation: { keyframes: infer K } } ? `animation.keyframes.${KeysOf<K>}` : never;

/** Every token path a theme literal has (a superset where the build decides at run time). */
export type TokenPaths<T> =
  | { [S in keyof T & TokenSubsystem]: SubsystemPaths<S, T[S]> }[keyof T & TokenSubsystem]
  | KeyframePaths<T>
  | ("layout" extends keyof T ? StructuralPaths : never);

/** `group.item` for each recipe a subsystem defines — what a component composition field names. */
export type RecipePaths<T, S extends string> = T extends { [K in S]: { recipes: infer R } }
  ? { [G in KeysOf<R>]: `${G}.${KeysOf<R[G & keyof R]>}` }[KeysOf<R>]
  : never;

type CheckRefs<X, Paths> = X extends { ref: infer R extends string }
  ? R extends `${TokenSubsystem}.${string}`
    ? R extends Paths ? X : { ref: `Unknown token path "${R}"` }
    : X
  : X extends (...args: never[]) => unknown ? X
  : X extends readonly unknown[] ? { [I in keyof X]: CheckRefs<X[I], Paths> }
  : X extends object ? { [K in keyof X]: CheckRefs<X[K], Paths> }
  : X;

/** Keys whose string values are names (a state, a mode, a breakpoint, a sibling variant), not values. */
type ConditionKey = "state" | "has" | "within" | "mode" | "target" | "breakpoint" | "query" | "variant" | "orientation" | "container" | "size" | "side" | "as";

/**
 * §43 — where CSS is expected (a component's `css` / `vars`, a globals element), a bare string is literal
 * CSS; one that reads like a token path is almost always a missing `ref()`.
 */
type CheckCss<X, Paths> = X extends string
  ? X extends `${TokenSubsystem}.${string}` ? `Write ref("${X}"): a bare string here is literal CSS` : X
  : X extends { ref: string } ? CheckRefs<X, Paths>
  : X extends (...args: never[]) => unknown ? X
  : X extends readonly unknown[] ? { [I in keyof X]: CheckCss<X[I], Paths> }
  : X extends object ? { [K in keyof X]: K extends ConditionKey ? X[K] : CheckCss<X[K], Paths> }
  : X;

type CheckGlobals<X, Paths> = { [K in keyof X]: K extends "elements" ? CheckCss<X[K], Paths> : CheckRefs<X[K], Paths> };

type ColorNames<T> = T extends { colors: infer C } ? Exclude<KeysOf<C>, "recipes"> : never;
type Scoped<Base extends string, V extends string> = V extends "base" ? Base : `${Base}.${V}`;
type SpacingVerb = "paddingX" | "paddingY" | "marginX" | "marginY" | "gap";
type SizeVerb = "width" | "minWidth" | "maxWidth" | "height" | "minHeight" | "maxHeight";
type EffectsField = { boxShadow: "shadow"; backgroundImage: "gradient"; opacity: "opacity"; blur: "blur"; transition: "transitions"; zIndex: "zIndex" };
type TypographyField = "fontFamily" | "fontSize" | "fontWeight" | "lineHeight" | "letterSpacing" | "fontStyle" | "textTransform" | "textDecoration" | "textAlign";

/** The token a subsystem recipe's bare value names (`never` where the value is a literal, unchecked). */
type RecipeToken<T, S, F, V extends string> =
  S extends "colors" ? (V extends ColorNames<T> | `${ColorNames<T>}.${string}` ? `colors.${V}` : never)
  : S extends "typography" ? (F extends TypographyField ? Scoped<`typography.${F}`, V> : never)
  : S extends "layout" ? (F extends SpacingVerb ? Scoped<"layout.spacing", V> : F extends SizeVerb ? Scoped<"layout.sizes", V> : never)
  : S extends "effects" ? (F extends keyof EffectsField ? Scoped<`effects.${EffectsField[F]}`, V> : never)
  : S extends "animation" ? (F extends "duration" | "easing" | "delay" ? Scoped<`animation.${F}`, V> : F extends "keyframes" ? `animation.keyframes.${V}` : never)
  : S extends "borders" ? (F extends "width" | "style" | "offset" | "radius" ? Scoped<`borders.${F}`, V> : F extends "color" ? (V extends `${TokenSubsystem}.${string}` ? V : never) : never)
  : never;

/** §43 — a subsystem recipe's bare values, each checked against the token it names. */
type CheckRecipeValues<X, T, S, Paths> = X extends { ref: string } ? CheckRefs<X, Paths>
  : X extends readonly unknown[] ? { [I in keyof X]: CheckRecipeValues<X[I], T, S, Paths> }
  : X extends object
    ? {
        [F in keyof X]: F extends ConditionKey ? X[F]
          : X[F] extends string
            ? string extends X[F] ? X[F]
            : [RecipeToken<T, S, F, X[F]>] extends [never] ? X[F]
            : RecipeToken<T, S, F, X[F]> extends Paths ? X[F]
            : `Unknown ${S & string} token "${RecipeToken<T, S, F, X[F]>}"`
          : CheckRecipeValues<X[F], T, S, Paths>;
      }
    : X;

type CheckSubsystem<B, T, S, Paths> = {
  [P in keyof B]: P extends "recipes" ? { [G in keyof B[P]]: { [I in keyof B[P][G]]: CheckRecipeValues<B[P][G][I], T, S, Paths> } } : CheckRefs<B[P], Paths>;
};

/** Inside components: a subsystem-named field with a string value names a recipe of that subsystem. */
type CheckComponents<X, T, Paths> = X extends { ref: string } ? CheckRefs<X, Paths>
  : X extends (...args: never[]) => unknown ? X
  : X extends readonly unknown[] ? { [I in keyof X]: CheckComponents<X[I], T, Paths> }
  : X extends object
    ? {
        [K in keyof X]: K extends TokenSubsystem
          ? X[K] extends string
            ? string extends X[K] ? X[K] : X[K] extends RecipePaths<T, K> ? X[K] : `Unknown ${K} recipe "${X[K]}"`
            : CheckComponents<X[K], T, Paths>
          : K extends "css" | "vars" ? CheckCss<X[K], Paths> : CheckComponents<X[K], T, Paths>;
      }
    : X;

/**
 * The literal without `readonly`: `const` inference reads `steps: [50, 100]` as a readonly tuple, which the
 * authoring types (`number[]`) don't accept. A constraint would make TypeScript give up on inference
 * silently, so the shape is checked against `RawTheme` here and the result handed back writable.
 */
export type Writable<X> = X extends (...args: never[]) => unknown ? X
  : X extends readonly unknown[] ? { -readonly [I in keyof X]: Writable<X[I]> }
  : X extends object ? { -readonly [K in keyof X]: Writable<X[K]> }
  : X;

/** The theme literal with every unknown path replaced by a type that names it — the shape `defineTheme` asks for. */
export type CheckedTheme<T> = {
  [K in keyof T]: K extends "components" ? CheckComponents<T[K], T, TokenPaths<T>>
    : K extends "globals" ? CheckGlobals<T[K], TokenPaths<T>>
    : K extends TokenSubsystem ? CheckSubsystem<T[K], T, K, TokenPaths<T>>
    : CheckRefs<T[K], TokenPaths<T>>;
};

/**
 * Write a theme with its token paths checked by `tsc`: a `ref("colors.brnd")` or a `colors: "solid.nope"`
 * that the theme doesn't have fails on its own line, naming the path. Returns the theme unchanged; use it
 * where you'd write `satisfies RawTheme`.
 *
 * ```ts
 * export const raw = defineTheme({ colors: { brand: "#3366ff" }, components: { … } });
 * ```
 */
export function defineTheme<const T>(
  raw: T extends CheckedTheme<T> ? (Writable<T> extends RawTheme ? T : RawTheme) : CheckedTheme<T>,
): Writable<T> {
  return raw as Writable<T>;
}
