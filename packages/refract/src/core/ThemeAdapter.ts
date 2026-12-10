/**
 * The adapter contract — the ONE interface `src/next/` core commits to.
 *
 * An adapter turns the format-neutral `ThemeModel` into some output format (CSS,
 * SCSS, styled-components, JSON, React-Native). Core builds and enumerates the
 * Model; it knows no output format — the adapter does. Core imports only this
 * interface, never a concrete adapter.
 *
 * Two-level shape:
 *   ThemeAdapter   identity (`name`/`version`) + `bind(model, ctx)`
 *   BoundAdapter   the render surface, with `model`/`ctx` already bound so the
 *                  methods read cleanly: `renderRecipe(subsystem, group, variant)`.
 *
 * `createTheme` builds the Model, calls `bind(model, ctx)` ONCE, and curries the
 * bound surface onto the public theme (`theme.renderRecipe(group, variant)`, …).
 *
 * @typeParam TUnit the output unit. CSS/SCSS → `string`; JSON → a doc fragment;
 *   React-Native → a style object. Only `join` + the render methods vary by it;
 *   `recipeName` is always `string` (identity is format-independent).
 */

import type { ThemeModel, Literal } from "./model";
import type { MediaDescriptor, ContainerDescriptors } from "./media";

/**
 * Build-time emit output — self-contained files an adapter writes to disk.
 *
 * `files` are the static artifacts a downstream project consumes directly (a CSS stylesheet, a
 * theme module, …). `vendorHelpers` are **live** helper modules the adapter vendors for the app's
 * runtime needs (color-math for adjusting a colour live, an SC media module, …); each MUST be
 * self-contained ES-module source — zero refract import — so the app keeps working after it drops
 * refract at runtime. The build layer (`emitTheme`) writes both to disk.
 */
export interface EmitOutput {
  /** Static consume-as-is artifacts, keyed by filename (`"theme.css"`). */
  files: Record<string, string>;
  /** Self-contained live helper modules, keyed by filename (`"color-math.js"`, `"media.ts"`). */
  vendorHelpers?: Record<string, string>;
}

/**
 * `emit` — the per-target directive for HOW a theme is written to disk (§9). Core owns only this
 * **vocabulary** (so config authors get autocomplete) + light normalization (see `resolveEmitPlan`
 * in `src/build/emit.ts`); each ADAPTER decides which modes it honors and how it realizes them.
 * An adapter that doesn't recognize a mode throws a clear error rather than mis-emitting.
 *
 * The four intents:
 *  - `single`     — one file (default `theme.css`); `file` renames it.
 *  - `split`      — two files: rules (`file`, default `styles.css`) + variables (`variables`,
 *                   default `variables.css`). Load-order contract, no `@import`.
 *  - `subsystem`  — a styles+variables pair per subsystem (`filename(subsystem, kind)` names both).
 *  - `components` — the merged/flattened per-component export (`inline` defaults true).
 *
 * Discriminator inference (only `single`/`split` may omit `type`): `undefined`/`{}`/`{ file }` →
 * single; presence of the `variables` key → split. `subsystem`/`components` always need `type` (or
 * the string form).
 *
 * ---
 * **CSS adapter semantics** (the reference realization — the only adapter shipping `emit` today; SC
 * and future adapters may honor a subset or map the intent onto their own shape):
 *
 * - **single** — one stylesheet: all subsystems' `:root` variables + every rule, in one file.
 *   The global adapter `inline` option bakes resolved values instead of `var(--…)` whole-file.
 *
 * - **split / subsystem** — every multi-file mode obeys a **load-order contract, NO `@import`**: the
 *   styles file(s) reference vars by name and assume the variables file loads first. Responsive
 *   `:root` var overrides route to the variables side, responsive rule overrides to the styles side.
 *   The global `inline` option is **rejected** here (baking values leaves no variables to split out —
 *   the adapter throws). In `subsystem` mode the `components` subsystem owns no properties, so it
 *   emits **styles only** (no `components.variables.css`), and that file is the normal option-C
 *   composition (delta classes referencing sibling-subsystem classes) — NOT flattened.
 *
 * - **components** — the ONLY mode that flattens each component variant into one self-contained
 *   rule-set (its referenced recipes' declarations + own `css` delta, delta winning on conflict).
 *   `inline` **defaults true** → baked literal values, zero `var(`, fully portable/dependency-free.
 *   `inline: false` → the same rules with `var(--…)` refs PLUS a **tree-shaken** variables file
 *   containing ONLY the tokens the exported components reference. `variables` names that file
 *   (default `variables.css`); `variables: false` **suppresses** it (the consumer supplies the vars).
 *   **File assignment = the `filename` return value** — variants returning the same name are
 *   concatenated into that file (default `` `${group}-${variant}.css` `` = one file per variant;
 *   `() => "components.css"` collapses all; a per-group fn bundles a group while others stay split).
 *
 * - **utilities** (§28) — `split` and `components` take `utilities: "<file>"` for the utility classes'
 *   own file. Without it, `split` keeps them at the end of the styles file and `components` writes none.
 * - **base** (§30) — `split` and `components` take `base: "<file>"` for the globals (element rules and resets), so an app
 *   can leave them out. Without it they open the styles file. With a `layer` they sit in `<layer>.base`.
 *
 * NOTE (docs location): post-cutover author docs (AGENT / examples) were removed in the clean-room
 * rebuild and not yet re-authored, so this TSDoc + the `tmp-build-example/theme.config.ts` comments
 * are the current author-facing reference for `emit`.
 */
export type Emit =
  | undefined
  | "single"
  | "split"
  | "subsystem"
  | "components"
  | { type?: "single"; file?: string }
  | { type?: "split"; file?: string; variables?: string; utilities?: string; base?: string }
  | { type: "subsystem"; filename?: (subsystem: string, kind: "styles" | "variables") => string }
  | {
      type: "components";
      inline?: boolean;
      filename?: (c: { group: string; variant: string }) => string;
      variables?: string | false;
      utilities?: string;
      base?: string;
    };

/**
 * The normalized, discriminated form of {@link Emit} — every default filled, `type` always present.
 * `resolveEmitPlan` (build layer) produces it; an adapter's `emit(plan)` switches on `plan.type`.
 */
export type NormalizedEmit =
  | { type: "single"; file: string }
  | { type: "split"; file: string; variables: string; utilities?: string; base?: string }
  | { type: "subsystem"; filename: (subsystem: string, kind: "styles" | "variables") => string }
  | {
      type: "components";
      inline: boolean;
      filename: (c: { group: string; variant: string }) => string;
      variables: string | false;
      utilities?: string;
      base?: string;
    };

/** One recipe's real identity in a format — a CSS class, an SC export, a JSON key. */
export interface UsageRecipe {
  readonly subsystem: string;
  readonly group: string;
  readonly variant: string;
  /** The name a downstream consumer actually uses (`recipeName` for this rule-set). */
  readonly name: string;
}

/**
 * How to consume an adapter's built output — the source the build-time self-documenting guide
 * (`llms.txt` + `manifest.json`) is rendered from. The adapter that produced the format is the
 * thing that knows its consumption shape, so it describes it here from its REAL naming surface;
 * `defineAdapter` supplies a generic default (recipe identities via `recipeName`) for adapters that
 * don't override it.
 */
export interface UsageDescriptor {
  /** The output format id (the adapter's `name`). */
  readonly format: string;
  /** Prose lines describing how to consume the output — the `llms.txt` narrative. Relative-path first. */
  readonly summary: readonly string[];
  /** The real recipe identities in this format, so a downstream agent never guesses a name. */
  readonly recipes: readonly UsageRecipe[];
  /**
   * General modes: the attribute that switches a mode in this format (`"tone"` → `"data-tone"`, with a
   * `modePrefix` `"data-df-tone"`; `"theme"` → the theme attribute). Absent ⇒ the format has no
   * attributes (JSON); the guide then lists modes without one.
   */
  readonly modeAttributeOf?: (mode: string) => string;
}

/** How one recipe is marked up in a preview document. `tag` omitted ⇒ the preview picks a sensible element. */
export interface PreviewMarkup {
  /** The element to render (`"button"`, `"div"`, …). Omit to let the preview choose by group name. */
  readonly tag?: string;
  /** Attributes to set on it — for CSS, `{ class: "<the real class list>" }`. */
  readonly attrs: Readonly<Record<string, string>>;
}

/**
 * How to render a **human-facing** preview of an adapter's built output — the audience-flipped sibling
 * of {@link UsageDescriptor} (which serves the machine-facing `llms.txt` guide). Feeds `preview.html`.
 *
 * The build layer can always render *token* plates on its own (they come from the format-neutral DTCG
 * export), so this describes only the half it cannot know: whether the emitted artifacts are **loadable
 * by a browser as-is**, and if so, in what order and with what markup. That is true for CSS and, today,
 * nothing else — SCSS needs compiling, styled-components emits JS modules, JSON has no rendered form.
 * Those adapters return an empty `stylesheets` with an honest {@link PreviewDescriptor.unavailable}
 * message, and the page degrades to tokens-only instead of rendering unstyled boxes.
 *
 * It is passed the **normalized emit plan and the real emitted file names**, because both answers
 * depend on them: `split` has a load-order contract, `subsystem`/`components` name files through a
 * user-supplied function (so names can never be re-derived from the plan alone), and `components`
 * emits self-contained merged rules keyed by a different class than the composition list every other
 * mode uses.
 */
export interface PreviewDescriptor {
  /**
   * Emitted file names that a browser can load as-is, **in load order** (e.g. `split` puts its
   * variables file first). Empty ⇒ no live rendering is possible for this format; say why in
   * {@link unavailable}. The build layer intersects this with the files actually written, so a
   * stale name can never produce a page pointing at a missing artifact.
   */
  readonly stylesheets: readonly string[];
  /** Mark up one recipe. Omit ⇒ recipes are listed by name only, never rendered. */
  readonly markup?: (recipe: UsageRecipe) => PreviewMarkup | undefined;
  /**
   * Optional grouping key per recipe, used for page layout only — `subsystem` mode groups by
   * subsystem, `components` mode by the file each component was written to. Omit ⇒ one flat section.
   */
  readonly groupBy?: (recipe: UsageRecipe) => string | undefined;
  /**
   * The attribute to set on `<html>` to force an appearance mode (CSS emits `:root[data-theme="…"]`,
   * so the CSS adapter answers `"data-theme"`). Absent ⇒ the preview renders no mode toggle, because
   * it would have no way to switch. The theme's own `prefers-color-scheme` blocks still apply.
   */
  readonly modeAttribute?: string;
  /** The attribute for any mode (`"tone"` → `"data-tone"`), for a toggle per mode. Absent ⇒ theme only. */
  readonly modeAttributeOf?: (mode: string) => string;
  /** Why a live render isn't possible, in the author's own words. Shown when `stylesheets` is empty. */
  readonly unavailable?: string;
  /** Caveats worth surfacing on the page even when rendering does work (e.g. "`variables: false` — …"). */
  readonly notes?: readonly string[];

  /**
   * A token path → the name the emitted output gives it (`colors.brand` → `--dt-colors-brand`).
   * Shown beside each value, so a reader can go straight from the specimen to the thing they type.
   * Return `undefined` for a path that mints no name.
   */
  readonly tokenName?: (path: string) => string | undefined;

  /**
   * The states a recipe actually declares (`["hover", "focus", "disabled"]`), so the page can render
   * a state matrix instead of one at-rest specimen. Only states that also answer to
   * {@link statePinClass} are rendered — a state nobody can pin can't be shown at rest.
   */
  readonly states?: (recipe: UsageRecipe) => readonly string[];

  /**
   * The class that forces `state` to render at rest. CSS states are pseudo-classes (`:hover`) and
   * attribute selectors (`[aria-invalid="true"]`) that markup cannot switch on, so the adapter emits a parallel
   * pinnable rule (see {@link statePinCss}) and names its class here.
   */
  readonly statePinClass?: (state: string) => string | undefined;

  /**
   * Extra stylesheet the page inlines to make {@link statePinClass} work. Kept out of the emitted
   * theme on purpose: these rules exist only to drive a specimen sheet and must never reach a
   * consumer's bundle.
   */
  readonly statePinCss?: string;

  /**
   * A composed recipe's identity broken into its parts — each emitted class plus the recipe address
   * it came from (`undefined` ⇒ this rule-set's own delta). Rendering the joined string without
   * saying why it's two classes reads as a bug.
   */
  readonly composition?: (
    recipe: UsageRecipe,
  ) => ReadonlyArray<{ readonly className: string; readonly from?: string }> | undefined;
}

/** The Model-derived context bound alongside the Model. */
export interface RenderContext<TBreakpoint extends string = string> {
  /** Core-built media descriptor (breakpoints → `@media` builder) for responsive rules. */
  readonly media: MediaDescriptor<TBreakpoint>;
  /** Per-named-container descriptors (§10.5) — `name → @container builder`. Empty when no `containers`. */
  readonly containers: ContainerDescriptors;
  /** Resolve a token path to its concrete literal — for inline / value-mode output. */
  readonly resolve: (path: string) => Literal;
  /**
   * Utility classes to keep (§28), by final class name — set by a build with `content` / `keep`. An
   * adapter that writes utility classes drops the rest. Absent ⇒ every utility class is written.
   */
  readonly keepClass?: (name: string) => boolean;
  /**
   * §33 — `keepClass` applies to the components too: an adapter that writes component classes writes a
   * component (recipe group, whole) only when `keepClass` keeps one of its variants' classes.
   */
  readonly trimComponents?: boolean;
  /**
   * A scoped child theme (§30, ADR 0005): write the output under `selector`. With `isolate`, the whole
   * theme; otherwise only what differs from `parent` (changed variables, every variable that reads them,
   * changed rules). An adapter that can't scope (JSON, styled-components) writes the full child.
   */
  readonly scope?: RenderScope;
}

/** The scope a child theme is written under, with its parent's Model and context to diff against. */
export interface RenderScope {
  /** One compound selector (`.brand-x`, `[data-df-brand="blue"]`): no combinators, no list. */
  readonly selector: string;
  /** Write the whole child under the selector, not only the difference from the parent. */
  readonly isolate: boolean;
  /** The parent theme, as built: its Model and render context. */
  readonly parent: { readonly model: ThemeModel; readonly ctx: RenderContext };
}

/** How a child theme is scoped: a selector (delta), or `{ selector, isolate }`. */
export type ScopeOption = string | { readonly selector: string; readonly isolate?: boolean };

/**
 * The render surface an author's `bind` returns: the required primitives, plus
 * optional overrides / lifecycle. All methods are already bound to `model`/`ctx`,
 * so none of them take those. `defineAdapter` fills in the defaulted aggregators.
 */
export interface BoundSpec<TUnit = string> {
  // ── REQUIRED — the only genuinely format-specific work ──

  /** A recipe's identity in this format (CSS class, SCSS mixin, RN key, …). Always a string. */
  recipeName(subsystem: string, group: string, variant: string): string;

  /** Render ONE rule-set: base declarations + all its state/responsive rules. */
  renderRecipe(subsystem: string, group: string, variant: string): TUnit;

  /** Render ONE subsystem's tokens (its `:root` variables in CSS). */
  renderVariables(subsystem: string): TUnit;

  /** Combine units — the one primitive the defaulted aggregators need.
   *  CSS/SCSS: `parts.join("\n\n")`; JSON: merge fragments; RN: merge objects. */
  join(parts: TUnit[]): TUnit;

  // ── DEFERRED — lazy per-recipe delivery (not wired yet) ──

  /** Render ONE variable by token path, e.g. `"colors.primary"` → `"--dt-color--primary: #4dabf7;"`.
   *  The finer-grained sibling of `renderVariables`; feeds the core `renderRecipeStandalone`
   *  helper. Optional until lazy delivery lands. (*Which* paths a recipe needs is core
   *  knowledge — a Model walk — not an adapter concern.) */
  renderToken?(path: string): TUnit;

  // ── OPTIONAL aggregator overrides (defaults cover the common case) ──

  renderAllRecipes?(): TUnit;
  renderAllVariables?(): TUnit;
  renderAll?(): TUnit;

  /**
   * The colour format this adapter writes (§30): `theme.resolveToken` returns colours in it unless the
   * caller asks for another (`{ format }`). Omitted → `rgb`, the Model's canonical form.
   */
  readonly colorFormat?: ColorFormat;

  // ── OPTIONAL lifecycle ──

  /** Attach runtime-only helpers to the theme root (the `theme.media` pattern). */
  extend?(theme: Record<string, unknown>): Record<string, unknown>;

  /**
   * Describe how to consume this output — feeds the build-time self-documenting guide (`llms.txt` +
   * `manifest.json`) so a published/zipped theme travels with instructions for a downstream agent
   * that has neither refract nor its skills. Optional: `defineAdapter` supplies a generic default
   * (recipe identities via `recipeName`); an adapter overrides it to add format-specific import prose. */
  describeUsage?(): UsageDescriptor;

  /**
   * Describe how to render a human-facing `preview.html` of this emit — see {@link PreviewDescriptor}.
   * Receives the normalized plan and the file names `emit(plan)` actually produced.
   *
   * **Unlike `describeUsage`, this has NO default**: an absent implementation means "I don't know how
   * to show this in a browser", and the preview falls back to token plates only. That's the correct
   * behavior for a third-party adapter that has never heard of previews, so the contract stays additive. */
  describePreview?(plan: NormalizedEmit, files: readonly string[]): PreviewDescriptor;

  /**
   * Build-time emit: self-contained files (adapter vendors its own runtime helpers). `plan` is the
   * normalized output-shape directive (§9); omitted ⇒ `single`/`theme.css` (back-compat). The
   * adapter switches on `plan.type` and throws a clear error for modes it doesn't support. */
  emit?(plan?: NormalizedEmit): EmitOutput;
}

/**
 * The full bound render surface — a `BoundSpec` with the DEFAULTED aggregators
 * guaranteed present (supplied by `defineAdapter`). This is what `createTheme`
 * curries onto the public theme.
 */
/** A colour serialization: `rgb()` (canonical), `#hex`, or `oklch()`. */
export type ColorFormat = "rgb" | "hex" | "oklch";

export interface BoundAdapter<TUnit = string> extends BoundSpec<TUnit> {
  /** All rule-sets combined (default: `join` over every `renderRecipe`). */
  renderAllRecipes(): TUnit;
  /** All subsystems' variables combined (default: `join` over every `renderVariables`). */
  renderAllVariables(): TUnit;
  /** The full output (default: `join([renderAllVariables, renderAllRecipes])`). */
  renderAll(): TUnit;
  /** How to consume the output (default: format + recipe identities from `recipeName`). */
  describeUsage(): UsageDescriptor;
}

/** What an adapter AUTHOR writes: identity + a `bind` that returns the render surface. */
export interface AdapterSpec<TUnit = string> {
  /** Stable adapter id, e.g. `"css"`, `"scss"`, `"styled-components"`, `"json"`. */
  readonly name: string;
  /** Contract version external packages pin to. */
  readonly version: number;
  /**
   * The states this adapter can render (`["hover", "disabled", …]`) — the validation set for recipe
   * `state:` refs. **The adapter owns state knowledge** (CSS knows `:hover`/`:disabled`; an inline
   * or JSON adapter may know none). Surfaced at the adapter level (not `bind`) because recipe
   * normalization runs *before* `bind`; core threads it into `normalizeRecipeGroup` generically,
   * with no CSS import. Absent ⇒ no state validation (any state name accepted).
   */
  readonly allowedStates?: ReadonlyArray<string>;
  /**
   * The pseudo-elements this adapter can render (`["placeholder", "before", …]`) — the validation set
   * for the names in a recipe / globals element's `pseudo` block. Same reasoning as `allowedStates`:
   * the adapter owns the selector knowledge. Absent ⇒ any name accepted (JSON keeps it as data).
   */
  readonly allowedPseudos?: ReadonlyArray<string>;
  /** Bind the Model + context once; return the render primitives. */
  bind(model: ThemeModel, ctx: RenderContext): BoundSpec<TUnit>;
}

/** What an adapter adds to the theme (`theme.css`, `theme.json`, …): nothing, unless the adapter says so. */
export type NoExtension = Record<never, never>;

/**
 * The full adapter core/`createTheme` consumes: `bind` returns a complete `BoundAdapter`. `TExtension` types
 * what the adapter's `extend` puts on the theme, so `createTheme(raw, { adapter })` returns `Theme & TExtension`
 * (§33): `theme.json` for the JSON adapter, `theme.css` for the CSS adapter.
 */
export interface ThemeAdapter<TUnit = string, TExtension extends object = NoExtension> {
  /** Type only: never set at run time. Carries `TExtension` to `createTheme`'s return type. */
  readonly __extension?: TExtension;
  readonly name: string;
  readonly version: number;
  /** The adapter's known-state set (see {@link AdapterSpec.allowedStates}); core validates against it. */
  readonly allowedStates?: ReadonlyArray<string>;
  /** The adapter's known pseudo-element names (see {@link AdapterSpec.allowedPseudos}). */
  readonly allowedPseudos?: ReadonlyArray<string>;
  bind(model: ThemeModel, ctx: RenderContext): BoundAdapter<TUnit>;
}
