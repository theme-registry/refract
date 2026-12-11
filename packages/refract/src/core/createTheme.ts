/**
 * The clean-room `createTheme` — the public entry point.
 *
 * A **walking skeleton** (Step 0d): a live spine that grows one seam per step, so every
 * later step is reviewed through the real entry point rather than isolated unit tests.
 * The control flow is fixed; coverage grows by pushing a {@link Subsystem} onto `SUBSYSTEMS`
 * or filling a hook — never by editing the spine.
 *
 * `adapter` is a **required** option (no `createCssAdapter()` default), which is what lets
 * this module stay in core importing nothing but the `ThemeAdapter` interface.
 *
 * Flow: read breakpoints → build the media descriptor → normalize each subsystem's slice
 * into a per-subsystem Model input (`buildSubsystemInput`) → `buildThemeModel` → assemble the
 * theme surface (`assembleTheme`: token map + `resolveToken` + `adapter.bind` + `extend`).
 *
 * `theme.override(partial)` builds a **child theme**: the theme keeps its raw input, merges the partial
 * over it with {@link extendTheme} (objects to any depth, values replace, `null` removes) and builds the
 * result with the same options. The parent is untouched, and a child built this way is the same theme a
 * build config's `parent` or `extendTheme` gives.
 */

import { unknownColorWarnings, unknownKeyWarnings } from "./unknownKeys";
import { followModeShades, modeShadeWarnings } from "./modeShades";
import { collectModeIssues, normalizeModeRegistry, type ModeRegistry, type RefractWarning } from "./modes";
import type { ThemeAdapter, NoExtension, RenderContext, RenderScope, ScopeOption, ColorFormat } from "./ThemeAdapter";
import { toHexColor, toOklchColor } from "../subsystems/colors/utils";
import { RefractError } from "./errors";
import { extendTheme, removedPaths, removedReferenceErrors } from "./extendTheme";
import type { Subsystem, RecipeInterpretContext, NormalizedProperties } from "./subsystem";
import type {
  Literal,
  Ref,
  ThemeModel,
  SubsystemModel,
  PropertyModel,
  VariantModel,
  RuleSetGroup,
  Keyframe,
  ContainerModel,
  SubsystemModelInput,
  BuildThemeModelInput,
} from "./model";
import type { InterpretedRecipeVariant } from "./model";
import {
  buildThemeModel,
  buildTokenMap,
  buildRuleSetFromInterpreted,
  buildComponentRuleSetFromInterpreted,
} from "./model";
import { literalPathWarnings } from "./literalPaths";
import { resolveModelUnits, type UnitsConfig, type UnitResolutionConfig } from "./units";
import type { RawTheme } from "./rawTheme";
import { buildUtilities } from "./utilities";
import { normalizeRecipeGroup, createRecipeVariantResolver } from "./normalize";
import { buildDerivationRegistry, resolveToken, bakeCrossPropertyDerivations, resolveAliases } from "./derive";
import {
  buildMediaDescriptor,
  buildContainerDescriptors,
  mediaQueryString,
  resolveMediaConfig,
  DEFAULT_BREAKPOINTS,
  type MediaDescriptor,
  type MediaConfig,
} from "./media";
import { colorsSubsystem } from "../subsystems/colors";
import { typographySubsystem } from "../subsystems/typography";
import { layoutSubsystem } from "../subsystems/layout";
import { effectsSubsystem } from "../subsystems/effects";
import { bordersSubsystem } from "../subsystems/borders";
import { animationSubsystem } from "../subsystems/animation";
import { componentsSubsystem } from "../subsystems/components";
import { globalsSubsystem } from "../subsystems/globals";


/** A colour literal in `format` (§30); anything that isn't a colour passes through. */
const formatColorLiteral = (value: Literal, format: ColorFormat | undefined): Literal => {
  if (!format || format === "rgb" || typeof value !== "string" || !/^(rgba?\(|#[0-9a-f]{3,8}$)/i.test(value)) return value;
  try {
    return format === "hex" ? toHexColor(value) : toOklchColor(value);
  } catch {
    return value;
  }
};
/**
 * The subsystems the spine drives, in order. Grows as later steps port each subsystem.
 * `globals` is last: its themed element refs resolve late against every subsystem's tokens (like
 * `components`), so it only needs the others' Model present, not their array position.
 */
const SUBSYSTEMS: readonly Subsystem[] = [
  colorsSubsystem,
  typographySubsystem,
  layoutSubsystem,
  effectsSubsystem,
  bordersSubsystem,
  animationSubsystem,
  componentsSubsystem,
  globalsSubsystem,
];

/**
 * The generic recipe path — normalize each `<subsystem>.recipes.<group>`, drive the shared
 * cycle-safe resolver through the subsystem's `interpretRecipe` hook, and build the Model
 * rule-set group from the interpreted (ref-carrying) output. Subsystem-agnostic: the only
 * subsystem-specific knowledge is the `interpretRecipe` hook itself.
 */
function buildSubsystemRuleSets(
  subsystem: Subsystem,
  rawRecipes: Record<string, unknown> | undefined,
  ctx: {
    breakpoints: Record<string, number>;
    media: MediaDescriptor<string>;
    properties: RecipeInterpretContext["properties"];
    allowedBreakpoints: string[];
    allowedStates?: ReadonlyArray<string>;
    allowedPseudos?: ReadonlyArray<string>;
    allowedContainers?: ReadonlyMap<string, ReadonlySet<string>>;
  },
): Record<string, RuleSetGroup> {
  if (!subsystem.interpretRecipe || !rawRecipes || !Object.keys(rawRecipes).length) {
    return {};
  }

  const groups: Record<string, RuleSetGroup> = {};
  for (const [groupName, groupDef] of Object.entries(rawRecipes)) {
    const groupPath = `${subsystem.key}.recipes.${groupName}`;
    const normalized = normalizeRecipeGroup(groupDef as Record<string, Record<string, unknown>>, {
      propertyPath: groupPath,
      allowedBreakpoints: ctx.allowedBreakpoints,
      allowedStates: ctx.allowedStates,
      allowedPseudos: ctx.allowedPseudos,
      pseudo: subsystem.pseudo === true,
      allowedContainers: ctx.allowedContainers,
    });

    const resolver = createRecipeVariantResolver<
      Record<string, unknown>,
      string,
      InterpretedRecipeVariant<string>
    >(
      normalized,
      (variantName, variant, resolve) =>
        subsystem.interpretRecipe!(variantName, variant, {
          breakpoints: ctx.breakpoints,
          media: ctx.media,
          properties: ctx.properties,
          resolveRecipeVariant: resolve,
          groupPath,
        }),
      { groupPath },
    );

    // Build each variant's rule-set. When the subsystem extracts cross-subsystem references
    // (composition), keep them as Model pointers via `buildComponentRuleSetFromInterpreted`; else
    // a plain structural copy. Per-variant so the reference extraction reads the normalized base.
    const interpreted = resolver.resolveAll();
    const group: RuleSetGroup = {};
    // Desugared variant sibling → its recipe (`root-lg` → `root`), so another component's
    // `within: "components:<group>.root"` can reach every class a root element may carry.
    const variantOf = new Map<string, string>();
    for (const [name, def] of Object.entries(groupDef as Record<string, Record<string, unknown>>)) {
      for (const v of Object.keys((def?.variants as object | undefined) ?? {})) variantOf.set(`${name}-${v}`, name);
    }
    for (const [variantName, interpretedVariant] of Object.entries(interpreted)) {
      if (subsystem.extractReferences) {
        const references = subsystem.extractReferences(normalized[variantName]?.base ?? {});
        group[variantName] = buildComponentRuleSetFromInterpreted(interpretedVariant, references);
        const parent = variantOf.get(variantName);
        if (parent) group[variantName].variantOf = parent;
        // Fixed modes; a variant sibling that only inherits its recipe's adds nothing (the recipe's class is on the element too).
        const fixed = (normalized[variantName]?.base as { modes?: unknown } | undefined)?.modes;
        if (fixed !== undefined && !(parent && JSON.stringify(fixed) === JSON.stringify((normalized[parent]?.base as { modes?: unknown } | undefined)?.modes))) {
          group[variantName].fixedModes = fixed as Record<string, string>;
        }
      } else {
        group[variantName] = buildRuleSetFromInterpreted(interpretedVariant);
      }
    }
    groups[groupName] = group;
  }
  return groups;
}

/** Breakpoints → the core media descriptor. `mediaConfig` controls the emitted unit (px default, em/rem — §10.5 D6). */
const buildMedia = (
  breakpoints: Record<string, number>,
  mediaConfig?: MediaConfig,
): MediaDescriptor<string> =>
  buildMediaDescriptor(breakpoints, opts => mediaQueryString(opts, resolveMediaConfig(mediaConfig)));

/**
 * Normalize the authored `containers` config (§10.5) → the Model container map: default each
 * `container-type` to `inline-size` (D2), keep the `sizes` scale. Returns `undefined` for an absent /
 * empty config (additive — no `containers` field on the Model → byte-identical output).
 */
const normalizeContainers = (raw: unknown): Record<string, ContainerModel> | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, ContainerModel> = {};
  for (const [name, def] of Object.entries(
    raw as Record<string, { type?: "inline-size" | "size"; sizes?: Record<string, number> }>,
  )) {
    if (!def || typeof def !== "object" || !def.sizes || !Object.keys(def.sizes).length) continue;
    out[name] = { type: def.type ?? "inline-size", sizes: { ...def.sizes } };
  }
  return Object.keys(out).length ? out : undefined;
};

/** Container model → `name → Set(sizeNames)`, the allowed-set recipe normalization validates container refs against. */
const containerSizeSets = (
  containers?: Record<string, ContainerModel>,
): ReadonlyMap<string, ReadonlySet<string>> | undefined => {
  if (!containers) return undefined;
  const map = new Map<string, ReadonlySet<string>>();
  for (const [name, c] of Object.entries(containers)) map.set(name, new Set(Object.keys(c.sizes)));
  return map;
};

/**
 * §W6b — resolve an authored `external` string to the literal parent CSS-variable name. A leading
 * `--` is a literal var (verbatim, any naming); otherwise it's a refract token path lowered to
 * `--<prefix>-<dashed-path>` — the parent's *default* naming (document that assumption).
 */
const resolveExternalVar = (external: string, prefix: string): string => {
  if (external.startsWith("--")) return external;
  const dashed = external.split(".").join("-").toLowerCase();
  return prefix ? `--${prefix}-${dashed}` : `--${dashed}`;
};

/**
 * §W6b — split a raw subsystem slice into its external-token properties (a value with a string
 * `external` key) and the remaining slice. The externals are pulled out BEFORE the subsystem runs, so
 * a `var(…)` passthrough never hits colour coercion / scale synthesis / unit tagging; they re-join as
 * normalized properties carrying `external` (the resolved parent var name).
 */
const extractExternals = (
  slice: Record<string, unknown> | undefined,
  prefix: string,
): { clean: Record<string, unknown> | undefined; externals: NormalizedProperties } => {
  if (!slice) return { clean: slice, externals: {} };
  const clean: Record<string, unknown> = {};
  const externals: NormalizedProperties = {};
  for (const [key, value] of Object.entries(slice)) {
    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      typeof (value as { external?: unknown }).external === "string"
    ) {
      const varName = resolveExternalVar((value as { external: string }).external, prefix);
      externals[key] = { base: `var(${varName})`, external: varName, responsive: [] } as NormalizedProperties[string];
    } else {
      clean[key] = value;
    }
  }
  return { clean, externals };
};

/** Context threaded into {@link buildSubsystemInput}. */
interface SubsystemBuildContext {
  readonly breakpoints: Record<string, number>;
  /** §W6b — the parent theme's var prefix (from `raw.extends.prefix`, default `"dt"`). */
  readonly extendsPrefix: string;
  readonly media: MediaDescriptor<string>;
  /** Media unit config (§10.5) — threaded to `buildStructural` for breakpoint-derived container widths. */
  readonly mediaConfig?: MediaConfig;
  readonly allowedBreakpoints: string[];
  readonly allowedStates?: ReadonlyArray<string>;
  readonly allowedPseudos?: ReadonlyArray<string>;
  /** Container queries (§10.5): `name → allowed size-names`, validated on container recipe overrides. */
  readonly allowedContainers?: ReadonlyMap<string, ReadonlySet<string>>;
}

/**
 * The per-subsystem "raw slice → {@link SubsystemModelInput}" build. Pure: normalize the slice's
 * properties, drive the generic recipe path, and run the structural generator hook. No spine control
 * flow — a subsystem is data.
 */
/** A subsystem's root settings, read from the raw slice. */
function subsystemSettings(
  subsystem: Subsystem,
  rawSlice: Record<string, unknown> | undefined,
): Readonly<Record<string, unknown>> {
  const keys = (subsystem.settingsKeys ?? []).filter(k => rawSlice?.[k] !== undefined);
  return Object.fromEntries(keys.map(k => [k, rawSlice![k]]));
}

function buildSubsystemInput(
  subsystem: Subsystem,
  rawSlice: Record<string, unknown> | undefined,
  ctx: SubsystemBuildContext,
): SubsystemModelInput {
  // §W6b — external-token properties are pulled out of the slice so the subsystem never coerces or
  // synthesizes a `var(…)` passthrough; they re-join as normalized properties carrying `external`.
  const { clean, externals } = extractExternals(rawSlice, ctx.extendsPrefix);
  const settings = subsystemSettings(subsystem, rawSlice);
  const properties = subsystem.normalizeProperties(clean, {
    allowedBreakpoints: ctx.allowedBreakpoints,
    settings,
  });
  Object.assign(properties, externals);

  const recipeGroups = buildSubsystemRuleSets(
    subsystem,
    rawSlice?.recipes as Record<string, unknown> | undefined,
    {
      breakpoints: ctx.breakpoints,
      media: ctx.media,
      properties,
      allowedBreakpoints: ctx.allowedBreakpoints,
      allowedStates: ctx.allowedStates,
      allowedPseudos: ctx.allowedPseudos,
      allowedContainers: ctx.allowedContainers,
    },
  );

  // Generator-driven rule-sets (layout's columns/grids/stacks/container). Structural groups insert
  // **ahead of** recipe groups; the config knobs merge into the subsystem's tokens as extraProperties.
  let ruleSetGroups = recipeGroups;
  let extraProperties: Record<string, PropertyModel> | undefined;
  let keyframes: Record<string, Keyframe> | undefined;
  if (subsystem.buildStructural && rawSlice) {
    const structural = subsystem.buildStructural(rawSlice, {
      breakpoints: ctx.breakpoints,
      media: ctx.media,
      mediaConfig: ctx.mediaConfig,
      // §9: a structural subsystem whose rule-sets carry recipe-style conditions (globals element
      // `states` / container `responsive`) validates them against the same sets the recipe path uses.
      allowedStates: ctx.allowedStates,
      allowedPseudos: ctx.allowedPseudos,
      allowedContainers: ctx.allowedContainers,
      properties,
    });
    ruleSetGroups = { ...structural.ruleSetGroups, ...recipeGroups };
    if (Object.keys(structural.configProperties).length) {
      extraProperties = structural.configProperties;
    }
    // Keyframes (§10.2, animation) ride their own Model slot — neither rule-set nor token.
    if (structural.keyframes && Object.keys(structural.keyframes).length) {
      keyframes = structural.keyframes;
    }
  }

  const input: SubsystemModelInput = {};
  if (Object.keys(properties).length) input.properties = properties;
  if (Object.keys(ruleSetGroups).length) input.ruleSetGroups = ruleSetGroups;
  if (extraProperties) input.extraProperties = extraProperties;
  if (keyframes) input.keyframes = keyframes;
  if (Object.keys(settings).length) input.settings = settings;
  return input;
}

/**
 * Immutable per-subsystem merge — **property-level replace** (a property in the partial replaces
 * the whole {@link PropertyModel}; untouched properties keep their reference) + **rule-set
 * variant-level replace within a group** (a variant in the partial replaces that variant; untouched
 * variants and untouched groups keep their references). New objects only at the touched levels;
 * everything else is shared. No per-subsystem branch — the shape is the same for all five.
 */
function mergeSubsystemModel(
  current: SubsystemModel | undefined,
  partial: SubsystemModel,
): SubsystemModel {
  if (!current) return partial;
  const merged: SubsystemModel = { ...current };
  if (partial.properties) {
    merged.properties = { ...(current.properties ?? {}), ...partial.properties };
  }
  if (partial.ruleSets) {
    const ruleSets: Record<string, RuleSetGroup> = { ...(current.ruleSets ?? {}) };
    for (const [group, groupRuleSets] of Object.entries(partial.ruleSets)) {
      ruleSets[group] = { ...(current.ruleSets?.[group] ?? {}), ...groupRuleSets };
    }
    merged.ruleSets = ruleSets;
  }
  // Keyframes (§10.2): name-level replace — a keyframe in the partial replaces that keyframe;
  // untouched ones keep their reference. Same rule as rule-set variants; additive when absent.
  if (partial.keyframes) {
    merged.keyframes = { ...(current.keyframes ?? {}), ...partial.keyframes };
  }
  return merged;
}

/**
 * DTCG round-trip: splice a prebuilt IR overlay (rule-sets / keyframes / containers) into a resolved
 * Model, reusing {@link mergeSubsystemModel} for the per-subsystem merge (no new merge logic). Returns
 * the model unchanged when no overlay option is set, so the standard build path stays byte-identical.
 */
function applyModelOverlay(model: ThemeModel, options: CreateThemeOptions): ThemeModel {
  const { propertiesOverlay, ruleSetsOverlay, keyframesOverlay, containersOverlay } = options;
  if (!propertiesOverlay && !ruleSetsOverlay && !keyframesOverlay && !containersOverlay) return model;
  const subsystems = { ...model.subsystems };
  const keys = new Set([
    ...Object.keys(propertiesOverlay ?? {}),
    ...Object.keys(ruleSetsOverlay ?? {}),
    ...Object.keys(keyframesOverlay ?? {}),
  ]);
  for (const key of keys) {
    subsystems[key] = mergeSubsystemModel(subsystems[key], {
      properties: propertiesOverlay?.[key],
      ruleSets: ruleSetsOverlay?.[key],
      keyframes: keyframesOverlay?.[key],
    });
  }
  const next: ThemeModel = { ...model, subsystems };
  if (containersOverlay) next.containers = { ...(model.containers ?? {}), ...containersOverlay };
  return next;
}

/** The stable engine an initial theme and every child derived from it share. */
interface ThemeEngine {
  readonly adapter: ThemeAdapter;
  readonly derivationRegistry: ReturnType<typeof buildDerivationRegistry>;
  readonly allowedStates?: ReadonlyArray<string>;
  readonly allowedPseudos?: ReadonlyArray<string>;
  /** Media unit config (§10.5 D6) — shared by the viewport `@media` + container `@container` descriptors. */
  readonly mediaConfig?: MediaConfig;
  /** Length-unit resolution config (§21) — `units` role map + `baseFontSize`. Stable across children. */
  readonly unitConfig?: UnitResolutionConfig;
  /** The root theme's mode registry; child themes are checked against it too. */
  readonly modeRegistry: ModeRegistry;
  /** §30 — the scope this theme is written under, with its parent. */
  readonly scope?: RenderScope;
}

export interface CreateThemeOptions<TAdapter extends ThemeAdapter = ThemeAdapter> {
  /** Required — the format target. Core ships no default adapter. */
  readonly adapter: TAdapter;
  /**
   * Media-query output config (§10.5) — `{ unit: "px" | "em" | "rem"; baseFontSize }`. Breakpoint and
   * container thresholds are authored as px numbers; `unit` controls the emitted unit (em/rem = value ÷
   * baseFontSize). Defaults to px. Stable across `override()` children.
   */
  readonly media?: MediaConfig;
  /**
   * Declaration-value length units (§21) — a token-path-prefix role map. `units.default` (global),
   * `units["<subsystem>"]`, `units["<subsystem>.<property>"]`; most-specific wins, over a built-in seed
   * (length subsystems → px, `lineHeight` → none, `letterSpacing` → em). A bare authored number is
   * deferred (resolved here); an explicit unit (`"1.5rem"`) is pinned. Unit intent is a theme fact, so it
   * lives here (not on the adapter): every adapter receives a Model with fully-resolved `{ value, unit }`.
   */
  readonly units?: UnitsConfig;
  /** Divisor for a deferred length resolving to `rem` (§21). Defaults to 16. */
  readonly baseFontSize?: number;
  /**
   * §45 — a colour's generated shades (tones, steps, harmonies) follow a mode that changes its base: each is
   * recomputed from the mode's base, unless the mode sets it. Off by default until 1.0, then on. Stable across
   * `override()` children.
   */
  readonly shadesFollowModes?: boolean;
  /**
   * DTCG round-trip (§12 Phase 2) — prebuilt property Model to splice in **after** property build,
   * keyed `subsystem → property`. Carries the lossless bits the resolved DTCG token surface can't
   * (appearance `modes` / `responsive` / derivation refs / `external`); a property present here
   * REPLACES the one the standard tokens rebuilt (property-level merge). `fromDTCGTheme` sets it from
   * the `com.theme-registry.refract` extension. Absent → the standard build is untouched.
   */
  readonly propertiesOverlay?: Record<string, Record<string, PropertyModel>>;
  /**
   * DTCG round-trip — prebuilt, already-interpreted rule-set IR to splice into the Model **after**
   * property build, keyed `subsystem → group → variant`. Bypasses authoring/normalization (the IR is
   * a built Model slice, lengths already resolved), then flows through the normal `{ ref }` validation.
   * `fromDTCGTheme` sets this to restore recipes a DTCG document carried in its
   * `com.theme-registry.refract` extension. Rarely set by hand. Absent → the standard build is untouched.
   */
  readonly ruleSetsOverlay?: Record<string, Record<string, RuleSetGroup>>;
  /** DTCG round-trip — prebuilt keyframes to splice in, keyed `subsystem → name`. See {@link ruleSetsOverlay}. */
  readonly keyframesOverlay?: Record<string, Record<string, Keyframe>>;
  /** DTCG round-trip — prebuilt query containers to splice into the Model root. See {@link ruleSetsOverlay}. */
  readonly containersOverlay?: Record<string, ContainerModel>;
  /**
   * §30 — write this theme as a **scoped child** of `scopeParent`: under a selector, either only what
   * differs from the parent (a string) or the whole theme (`{ selector, isolate: true }`). Usually set
   * through `theme.override(partial, { scope })` or a config's `scope` next to `parent`.
   */
  readonly scope?: ScopeOption;
  /** The parent a `scope` is written against. Required with `scope`. */
  readonly scopeParent?: Theme;
}

/** `theme.override`'s options. */
export interface OverrideOptions {
  /** Write the child under a selector (§30): see {@link CreateThemeOptions.scope}. */
  readonly scope?: ScopeOption;
}

/** The public theme surface. Grows: `css`/recipe helpers (step 1). */
export interface Theme<TExtension extends object = NoExtension> {
  /** The format-neutral held state — the single source of truth. */
  readonly model: ThemeModel;
  /**
   * Flat, lazy, cached `path -> Ref` view of the Model's property tokens
   * (`"<subsystem>.<property>[.<variant|extra>]"`). Aliases / derived steps stay as refs
   * (`{ ref }` / `{ ref, fn, arg }`), so the map is override-safe. Rule-sets are excluded.
   */
  readonly tokens: Record<string, Ref>;
  /**
   * Resolve one token path to its concrete literal — following aliases and running derivations
   * (`lighten` / `darken` / …) through the subsystem derivation registry. Throws on unknown paths.
   * A colour comes back in the adapter's format (the CSS adapter's `colorFormat`), or in `format`.
   */
  readonly resolveToken: (path: string, options?: { readonly format?: ColorFormat }) => Literal;
  /**
   * Derive a **child** theme: `partial` merged over this theme's raw input with {@link extendTheme}
   * (plain objects merge to any depth, values and arrays replace, `null` removes) and built with the
   * same options. The parent theme is untouched — call it again to derive siblings. Removing something
   * another part still references fails, naming what the child removed.
   */
  readonly override: (partial: RawTheme, options?: OverrideOptions) => Theme<TExtension> & TExtension;
  /**
   * What built but probably isn't what was meant: near-duplicate mode names, a mode named like an ARIA
   * state, two recipe modes setting one property without a combination entry. Empty when there's none.
   */
  readonly warnings: readonly RefractWarning[];
}

/**
 * The theme, with what the adapter adds to it (§33): `createTheme(raw, { adapter: createJsonAdapter() }).json`,
 * `createTheme(raw, { adapter: createCssAdapter() }).css`, typed.
 */
export function createTheme<TExtension extends object = NoExtension>(
  rawTheme: RawTheme,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any unit: the theme surface doesn't depend on it
  options: CreateThemeOptions<ThemeAdapter<any, TExtension>>,
): Theme<TExtension> & TExtension;
export function createTheme(
  rawTheme: RawTheme,
  options: CreateThemeOptions,
): Theme {
  const { adapter } = options;

  // Bridge the strict authoring type to the loose spine once, at the boundary: subsystem hooks
  // still consume each `raw[key]` slice as `Record<string, unknown>` (types-only, no runtime change).
  const raw = rawTheme as Record<string, unknown>;
  const breakpoints = (raw.breakpoints as Record<string, number> | undefined) ?? DEFAULT_BREAKPOINTS;
  const allowedBreakpoints = Object.keys(breakpoints);
  // §W6b — the parent theme's var prefix for external-token passthroughs (default `"dt"`).
  const extendsPrefix = (raw.extends as { prefix?: string } | undefined)?.prefix ?? "dt";
  // The adapter owns the known-state set; core validates recipe `state:` refs against it (no CSS import).
  const allowedStates = adapter.allowedStates;
  // Pseudo-element names (`placeholder`, `before`, …) — the adapter owns them too; absent ⇒ any name.
  const allowedPseudos = adapter.allowedPseudos;
  // The optional mode registry (typo checking only): a list = theme values (default `["dark", "light"]`),
  // a map = every mode it lists. Checked post-build by `collectModeIssues`; a malformed registry fails here.
  const modeRegistry = normalizeModeRegistry(raw.modes);
  const mediaConfig = options.media;
  const media = buildMedia(breakpoints, mediaConfig);

  // Named query containers (§10.5): normalize the config, derive the allowed-size sets container
  // recipe overrides validate against. Absent → additive (no `containers` on the Model).
  const containers = normalizeContainers(raw.containers);
  const allowedContainers = containerSizeSets(containers);

  // Loop the subsystem list into per-subsystem Model inputs. Generic by construction:
  // a new subsystem is a push onto SUBSYSTEMS, never a change here.
  const subsystemInputs: Record<string, SubsystemModelInput> = {};
  for (const subsystem of SUBSYSTEMS) {
    const input = buildSubsystemInput(subsystem, raw[subsystem.key] as Record<string, unknown> | undefined, {
      breakpoints,
      extendsPrefix,
      media,
      mediaConfig,
      allowedBreakpoints,
      allowedStates,
      allowedPseudos,
      allowedContainers,
    });
    if (Object.keys(input).length) subsystemInputs[subsystem.key] = input;
  }

  const built = buildThemeModel({ breakpoints, containers, ...subsystemInputs } as BuildThemeModelInput);

  // §21: resolve every length leaf to a concrete `{ value, unit }` — the single format-neutral pass
  // that consults the `units` role map. Adapters downstream never see a deferred length. Default (no
  // `units`) tags px, and rem for font sizes (§41). `unitConfig` is stable across `override()` children.
  // §41 — `typography.fontSize.unit` is the theme's own choice for its font sizes (it was read as a scale
  // setting only, before 0.1.62); a `units["typography.fontSize"]` build option still wins over it.
  const fontSize = (raw as { typography?: { fontSize?: unknown } }).typography?.fontSize;
  const fontUnit = fontSize && typeof fontSize === "object" ? (fontSize as { unit?: unknown }).unit : undefined;
  const units: UnitsConfig | undefined =
    (fontUnit === "px" || fontUnit === "rem") && options.units?.["typography.fontSize"] === undefined
      ? { ...options.units, "typography.fontSize": fontUnit }
      : options.units;
  const unitConfig: UnitResolutionConfig = { units, baseFontSize: options.baseFontSize };
  const resolved = resolveModelUnits(built, unitConfig);

  // DTCG round-trip: splice any prebuilt IR overlay (recipes/keyframes/containers a DTCG document
  // carried in its `com.theme-registry.refract` extension) into the Model AFTER unit resolution (the
  // overlay came from a built Model, so its lengths are already resolved) and BEFORE the ref-validation
  // below — so a restored rule-set's `{ ref }`s are validated exactly like an authored one.
  const overlaid = applyModelOverlay(resolved, options);

  // One derivation registry, collected generically from each subsystem's `derivations` map —
  // no subsystem-specific import here (spine stays control-flow-generic). Stable across children.
  const derivationRegistry = buildDerivationRegistry(
    SUBSYSTEMS.flatMap(subsystem => (subsystem.derivations ? [subsystem.derivations] : [])),
  );

  // dec.4 — fill every CROSS-property derived variant / mode value (a `{ ref, modifiers }` sourcing
  // another property) against the full token map, now that it exists. Byte-identical for a Model with
  // no cross-property derivation (returned by reference). Runs before validation so an unknown-source
  // ref fails loud here.
  const baked = bakeCrossPropertyDerivations(inheritVariantExtras(overlaid), derivationRegistry);

  // Raw-theme aliases (`{ ref }` with no modifiers): fill each alias's value / unit / struct from its
  // target now that every token exists. Missing targets and kind mismatches join the validation below.
  const { model: resolvedAliases, errors: aliasErrors } = resolveAliases(baked, derivationRegistry);
  // §45 — opt-in: generated shades follow a mode that changes their colour's base.
  const aliased = options.shadesFollowModes ? followModeShades(resolvedAliases, derivationRegistry) : resolvedAliases;

  // §28 utility classes: built from every subsystem's tokens, so after aliases resolve.
  const utilities = buildUtilities(raw.utilities, aliased, allowedStates, modeRegistry);
  const withUtilities: ThemeModel = utilities
    ? { ...aliased, subsystems: { ...aliased.subsystems, utilities: { ruleSets: utilities } } }
    : aliased;
  // §30 — the registry's mode nesting order travels to the adapters on the Model.
  const model: ThemeModel = modeRegistry.nesting ? { ...withUtilities, modeNesting: modeRegistry.nesting } : withUtilities;

  // §19 / §9 — post-build ref validation, collect-all (P2-3). A component `css` delta and a globals
  // element declaration are literal-first: a bare string is raw CSS; a `ref("…")` / `{ ref }` marks a
  // token path. Every marked `{ ref }` must resolve to a real token BEFORE any adapter runs, so a
  // mistyped path fails loud here instead of lowering to a dangling `var(--…)`. Both passes ACCUMULATE
  // their failures so an invalid theme reports every bad ref at once, as one `REFRACT_E_VALIDATION`.
  const modeIssues = collectModeIssues(model, modeRegistry);
  const validationErrors = [
    ...collectComponentReferenceErrors(model),
    ...collectComponentCssRefErrors(model),
    ...collectGlobalsRefErrors(model),
    ...collectRecipeRefErrors(model),
    ...collectLayoutRefErrors(model),
    ...collectGradientColorErrors(model),
    ...modeIssues.errors,
    ...aliasErrors,
  ];
  if (validationErrors.length > 0) {
    const list = validationErrors.map(e => `  - ${e}`).join("\n");
    throw new RefractError(
      "REFRACT_E_VALIDATION",
      `refract: ${validationErrors.length} validation error(s):\n${list}`,
      validationErrors,
    );
  }

  return assembleTheme(
    model,
    {
      adapter, derivationRegistry, allowedStates, allowedPseudos, mediaConfig, unitConfig, modeRegistry,
      ...(options.scope !== undefined ? { scope: renderScopeOf(options.scope, options.scopeParent, mediaConfig) } : {}),
    },
    [...modeIssues.warnings, ...modeShadeWarnings(model), ...deprecationWarnings(raw), ...unknownKeyWarnings(raw), ...unknownColorWarnings(raw), ...literalPathWarnings(raw)],
    (partial, overrideOptions, self) => buildChildTheme(rawTheme, model, partial, options, overrideOptions, self),
  );
}

/**
 * `theme.override(partial)`: the partial merged over this theme's raw input ({@link extendTheme}) and
 * built with the same options. A DTCG round-trip overlay is kept only where the partial doesn't
 * change the same property, recipe group or keyframe, so the child's change wins. When the child
 * fails validation after removing something (`null`), the error names what it removed.
 */
function buildChildTheme(
  parent: RawTheme,
  parentModel: ThemeModel,
  partial: RawTheme,
  options: CreateThemeOptions,
  overrideOptions: OverrideOptions | undefined,
  self: Theme,
): Theme {
  const removed = removedPaths(parent, partial);
  // A child of a scoped theme isn't scoped itself unless asked; a scope is written against this theme.
  const { scope: _scope, scopeParent: _scopeParent, ...inherited } = options;
  const scope = overrideOptions?.scope;
  if (scope !== undefined) assertScopedChild(partial);
  const childOptions: CreateThemeOptions = scope !== undefined ? { ...inherited, scope, scopeParent: self } : inherited;
  let child: Theme;
  try {
    child = createTheme(extendTheme(parent, partial), withoutPatchedOverlays(childOptions, partial));
  } catch (error) {
    if (!(error instanceof RefractError) || !removed.length) throw error;
    throw removedNote(error, removed);
  }
  const errors = removed.length ? removedReferenceErrors(parentModel, child.model, child.tokens, removed) : [];
  if (errors.length) throw validationError(errors);
  return child;
}

/**
 * ADR 0005 rule 3 — a scoped child follows its parent's modes: its changes can't carry a `modes`
 * registry of their own.
 */
export function assertScopedChild(partial: RawTheme): void {
  if ((partial as { modes?: unknown }).modes !== undefined) {
    throw new RefractError(
      "REFRACT_E_VALIDATION",
      "scope: a scoped child theme follows its parent's modes, so its changes can't set `modes`. Remove `modes` from the child.",
    );
  }
}

/** A selector a scope can be written under: one compound selector that adds specificity. */
const SCOPE_SELECTOR = /^[^\s,>+~]+$/;

/**
 * §30 — a `scope` option read into the adapter's {@link RenderScope}: the selector checked, the parent's
 * Model and render context attached. Used by `createTheme` and by the build's emit rebind.
 */
export function renderScopeOf(scope: ScopeOption, parent: Theme | undefined, mediaConfig?: MediaConfig): RenderScope {
  const { selector, isolate = false } = typeof scope === "string" ? { selector: scope } : scope;
  if (typeof selector !== "string" || !SCOPE_SELECTOR.test(selector.trim()) || /:where\(/.test(selector)) {
    throw new RefractError(
      "REFRACT_E_VALIDATION",
      `scope: "${String(selector)}" must be one compound selector (".brand-x", '[data-brand="blue"]'): no spaces, ` +
        "combinators or lists, and not :where(), so the scoped blocks can outrank the parent's (ADR 0005).",
    );
  }
  if (!parent) {
    throw new RefractError("REFRACT_E_VALIDATION", "scope: a scoped child theme needs the parent it is written against (`scopeParent`).");
  }
  const ctx: RenderContext = {
    media: buildMedia(parent.model.breakpoints, mediaConfig),
    containers: buildContainerDescriptors(parent.model.containers, mediaConfig),
    resolve: parent.resolveToken,
  };
  return { selector: selector.trim(), isolate, parent: { model: parent.model, ctx } };
}

/** A child theme's validation error, with what the child removed appended. */
const removedNote = (error: RefractError, removed: readonly string[]): RefractError =>
  new RefractError(error.code, `${error.message}\n  (the child theme removed: ${removed.join(", ")})`, error.failures);

const validationError = (errors: readonly string[]): RefractError =>
  new RefractError(
    "REFRACT_E_VALIDATION",
    `refract: ${errors.length} validation error(s):\n${errors.map(e => `  - ${e}`).join("\n")}`,
    errors,
  );

const withoutPatchedOverlays = (options: CreateThemeOptions, partial: RawTheme): CreateThemeOptions => {
  const { propertiesOverlay, ruleSetsOverlay, keyframesOverlay } = options;
  if (!propertiesOverlay && !ruleSetsOverlay && !keyframesOverlay) return options;
  const patch = partial as Record<string, Record<string, unknown> | undefined>;
  const drop = <T,>(overlay: Record<string, Record<string, T>> | undefined, touchedIn: (sub: string) => unknown) =>
    overlay &&
    Object.fromEntries(
      Object.entries(overlay).map(([sub, entries]) => {
        const touched = touchedIn(sub);
        if (!touched || typeof touched !== "object") return [sub, entries];
        return [sub, Object.fromEntries(Object.entries(entries).filter(([k]) => !(k in touched)))];
      }),
    );
  return {
    ...options,
    propertiesOverlay: drop(propertiesOverlay, sub => patch[sub]),
    ruleSetsOverlay: drop(ruleSetsOverlay, sub => patch[sub]?.recipes),
    keyframesOverlay: drop(keyframesOverlay, sub => patch[sub]?.keyframes),
  };
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Authored forms that still build but are on their way out (removed at 1.0). */
function deprecationWarnings(raw: Record<string, unknown>): RefractWarning[] {
  const warnings: RefractWarning[] = [];
  const columns = (raw.layout as { columns?: unknown } | undefined)?.columns;
  if (columns && typeof columns === "object" && (columns as { gutter?: unknown }).gutter !== undefined) {
    const step = JSON.stringify((columns as { gutter: unknown }).gutter);
    warnings.push({
      code: "REFRACT_W_DEPRECATED",
      path: "layout.columns.gutter",
      message: `layout.columns.gutter is deprecated (removed at 1.0): write gap: { x: ${step} }.`,
    });
  }
  // §37 — a `states` map and the `pressed` state, looked for only where states live: every subsystem's
  // `recipes`, `globals.elements`, and the utilities' `states` lists (a colour group may be named `states`).
  const pressed = (path: string): void => {
    warnings.push({
      code: "REFRACT_W_DEPRECATED",
      path,
      message: `the "pressed" state is deprecated (removed at 1.0): write "aria-pressed".`,
    });
  };
  const isHas = (has: unknown): boolean =>
    has === "pressed" || (isPlainObject(has) && (has as { state?: unknown }).state === "pressed");
  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${path}[${i}]`));
      return;
    }
    if (!isPlainObject(node)) return;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      const at = `${path}.${key}`;
      if (key === "states" && isPlainObject(value)) {
        const names = Object.keys(value as Record<string, unknown>);
        warnings.push({
          code: "REFRACT_W_DEPRECATED",
          path: at,
          message: `a states map is deprecated (removed at 1.0): write a list, states: [${names.map(n => `{ state: ${JSON.stringify(n)}, … }`).join(", ")}].`,
        });
        if (names.includes("pressed")) pressed(`${at}.pressed`);
      } else if (key === "state" && value === "pressed") {
        pressed(at);
      } else if (key === "has" && (isHas(value) || (Array.isArray(value) && value.some(isHas)))) {
        pressed(at);
      }
      walk(value, at);
    }
  };
  for (const [key, subsystem] of Object.entries(raw)) {
    if (!isPlainObject(subsystem)) continue;
    const recipes = (subsystem as { recipes?: unknown }).recipes;
    if (recipes !== undefined) walk(recipes, `${key}.recipes`);
  }
  const elements = (raw.globals as { elements?: unknown } | undefined)?.elements;
  if (elements !== undefined) walk(elements, "globals.elements");
  const utilities = raw.utilities;
  if (isPlainObject(utilities)) {
    for (const [category, options] of Object.entries(utilities as Record<string, unknown>)) {
      if (!isPlainObject(options)) continue;
      const lists: Array<[string, unknown]> = [[`utilities.${category}.states`, (options as { states?: unknown }).states]];
      const families = (options as { families?: unknown }).families;
      if (isPlainObject(families)) {
        for (const [family, f] of Object.entries(families as Record<string, unknown>)) {
          if (isPlainObject(f)) lists.push([`utilities.${category}.families.${family}.states`, (f as { states?: unknown }).states]);
        }
      }
      for (const [at, list] of lists) {
        if (Array.isArray(list)) list.forEach((s, i) => s === "pressed" && pressed(`${at}[${i}]`));
      }
    }
  }
  return warnings;
}

/**
 * A component variant references sibling recipes cross-subsystem (`colors: "solid.primary"` → stored as
 * `"colors:solid.primary"`). Those pointers are what compose the class-list at emit time — a reference
 * to a recipe that doesn't exist would silently drop from the composition and ship a button missing its
 * colours. Assert each `subsystem:group.variant` reference resolves to a real recipe in the built Model,
 * collect-all so every dangling reference is reported at once.
 */
function collectComponentReferenceErrors(model: ThemeModel): string[] {
  const ruleSets = model.subsystems.components?.ruleSets;
  if (!ruleSets) return [];
  const errors: string[] = [];
  for (const [group, ruleSetGroup] of Object.entries(ruleSets)) {
    for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
      // Another component's `within` (`components:rating.root`): the recipe must exist.
      for (const { within } of ruleSet.overrides ?? []) {
        if (!within?.startsWith("components:")) continue;
        const [refGroup, refRecipe] = splitWithin(within);
        if (!ruleSets[refGroup]?.[refRecipe]) {
          errors.push(
            `components.${group}.${variant}: \`within: "${within}"\` names no recipe — components:${refGroup} ` +
              (ruleSets[refGroup] ? `has no "${refRecipe}".` : `doesn't exist.`),
          );
        }
      }
      for (const reference of ruleSet.references ?? []) {
        const [subsystem, rest = ""] = reference.split(":");
        const dot = rest.indexOf(".");
        const refGroup = dot >= 0 ? rest.slice(0, dot) : rest;
        const refVariant = dot >= 0 ? rest.slice(dot + 1) : "";
        if (!model.subsystems[subsystem]?.ruleSets?.[refGroup]?.[refVariant]) {
          errors.push(
            `components.${group}.${variant}: Recipe variant "${refVariant}" is not defined in ` +
              `"${subsystem}:${refGroup}". Check the subsystem:group.variant reference against what the ` +
              `subsystem declares.`,
          );
        }
      }
    }
  }
  return errors;
}

/** `components:rating.root-lg` → `["rating", "root-lg"]`. */
const splitWithin = (within: string): [string, string] => {
  const rest = within.slice("components:".length);
  const dot = rest.indexOf(".");
  return [rest.slice(0, dot), rest.slice(dot + 1)];
};

/**
 * The token map plus every keyframe path (`animation.keyframes.<name>`) — keyframes aren't tokens, but
 * a component `css` / globals declaration may name one (`animationName: ref("animation.keyframes.spin")`),
 * which the adapter lowers to the emitted keyframe identifier.
 */
function referenceablePaths(model: ThemeModel): Record<string, unknown> {
  const keyframes = model.subsystems.animation?.keyframes ?? {};
  const paths: Record<string, unknown> = { ...buildTokenMap(model) };
  for (const name of Object.keys(keyframes)) paths[`animation.keyframes.${name}`] = true;
  return paths;
}

/** A component-local variable's address (`components.<group>.<name>`), as opposed to a CSS property. */
const isLocalAddress = (key: string): boolean => key.startsWith("components.");
const localName = (address: string): string => address.slice(address.lastIndexOf(".") + 1);

/**
 * §19: validate every component `css`-delta reference. A component's own rule-set declarations are
 * literal-first — a bare authored string stays a literal; only a `ref("…")` / `{ ref }` marker becomes
 * a `{ ref }`. Assert each such `{ ref }` points at a real token in the flat global namespace
 * (`buildTokenMap`); an unknown path is a typo in the marked token path (a raw CSS value needs no
 * marker — it's just a bare string). Rule-set-only (components own no property tokens),
 * so this walks just the component `ruleSets` base declarations + their condition overrides.
 */
function collectComponentCssRefErrors(model: ThemeModel): string[] {
  const ruleSets = model.subsystems.components?.ruleSets;
  if (!ruleSets) return [];
  const tokens = referenceablePaths(model);
  const errors: string[] = [];
  const checkDecls = (
    declarations: Record<string, Ref> | undefined,
    group: string,
    variant: string,
    where: string,
    locals: ReadonlySet<string>,
  ): void => {
    const at = `components.${group}.${variant}:`;
    const unknown = (address: string): string => {
      const names = [...locals].map(localName).join(", ");
      return `'${localName(address)}'${where}, which no item of '${group}' gives a base value in \`vars\`${names && ` (known: ${names})`}`;
    };
    for (const [property, value] of Object.entries(declarations ?? {})) {
      const own = isLocalAddress(property);
      const label = own ? `vars '${localName(property)}'` : `css '${property}'`;
      if (own && !locals.has(property)) errors.push(`${at} vars sets ${unknown(property)}`);
      for (const ref of value.join ?? [value]) {
        if (ref.local !== undefined && !locals.has(ref.local)) errors.push(`${at} ${label} reads local ${unknown(ref.local)}`);
        if (ref.ref !== undefined && !(ref.ref in tokens)) {
          errors.push(
            `${at} ${label}${where} references unknown token ` +
              `'${ref.ref}' — check the token path, or use a bare string / number for a raw CSS value`,
          );
        }
      }
    }
  };
  // Variables are named `<group>-<name>`, so two groups may meet in one name (`a` + `b-c`, `a-b` + `c`).
  const owners = new Map<string, string>();
  for (const [group, ruleSetGroup] of Object.entries(ruleSets)) {
    const locals = new Set(Object.values(ruleSetGroup).flatMap(r => Object.keys(r.declarations).filter(isLocalAddress)));
    for (const address of locals) {
      const name = `${group}-${localName(address)}`;
      const owner = owners.get(name);
      if (owner !== undefined) errors.push(`components.${group}: vars '${localName(address)}' gets the same name as one of components.${owner} ('${name}'); rename one`);
      owners.set(name, group);
    }
    for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
      checkDecls(ruleSet.declarations, group, variant, "", locals);
      for (const override of ruleSet.overrides ?? []) {
        checkDecls(override.declarations, group, variant, " (override)", locals);
      }
    }
  }
  return errors;
}

/**
 * §9: validate every `globals` themed-element reference. An element declaration is literal-first — a
 * `ref("…")` / `{ ref: "…" }` marker became `{ ref }`. Assert each `{ ref }` in the `kind:"globals"`
 * element rule-sets (base declarations, condition overrides, and each variant's delta) points at a real
 * token, throwing on an unknown path (a typo in the marked token path).
 * Only `kind:"globals"` is checked — the preset `static`/`defaults` layers (`kind:"reset"`) keep
 * their opportunistic drop policy (a ratio-less theme drops missing heading scale steps).
 */
function collectGlobalsRefErrors(model: ThemeModel): string[] {
  const ruleSets = model.subsystems.globals?.ruleSets;
  if (!ruleSets) return [];
  const tokens = referenceablePaths(model);
  const errors: string[] = [];
  const checkDecls = (
    declarations: Record<string, Ref> | undefined,
    selector: string,
    where: string,
  ): void => {
    for (const [property, ref] of Object.entries(declarations ?? {})) {
      if (ref.ref !== undefined && !(ref.ref in tokens)) {
        errors.push(
          `globals element '${selector}'${where}: '${property}' references unknown token ` +
            `'${ref.ref}' — check the token path, or use a bare string / number for a raw CSS value`,
        );
      }
    }
  };
  for (const ruleSetGroup of Object.values(ruleSets)) {
    for (const ruleSet of Object.values(ruleSetGroup)) {
      if (ruleSet.kind !== "globals") continue;
      const selector = ruleSet.selector ?? "";
      checkDecls(ruleSet.declarations, selector, "");
      for (const override of ruleSet.overrides ?? []) {
        checkDecls(override.declarations, selector, " (override)");
      }
      for (const [variantName, variant] of Object.entries(ruleSet.variants ?? {})) {
        const where = ` (variant '${variantName}')`;
        checkDecls(variant.declarations, selector, where);
        for (const override of variant.overrides ?? []) {
          checkDecls(override.declarations, selector, `${where} (override)`);
        }
      }
    }
  }
  return errors;
}

/**
 * Every other subsystem's recipes (borders, colours, typography, effects, animation): a declaration that
 * reads a token must name a real one. A recipe field naming a variant the token lacks (`width: "nope"`)
 * becomes such a read, and would otherwise lower to a dangling `var(borders.width.nope)`. Layout has
 * its own check ({@link collectLayoutRefErrors}); components and globals are checked above.
 */
function collectRecipeRefErrors(model: ThemeModel): string[] {
  const tokens = referenceablePaths(model);
  const errors: string[] = [];
  for (const [subsystem, sub] of Object.entries(model.subsystems)) {
    if (subsystem === "components" || subsystem === "globals" || subsystem === "layout") continue;
    for (const [group, ruleSetGroup] of Object.entries(sub.ruleSets ?? {})) {
      for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
        const check = (declarations: Record<string, Ref> | undefined, where: string): void => {
          for (const [property, value] of Object.entries(declarations ?? {})) {
            for (const ref of value.join ?? [value]) {
              if (ref.ref === undefined || ref.ref in tokens) continue;
              const [owner, property0, name] = ref.ref.split(".");
              const keyframe = owner === "animation" && property0 === "keyframes";
              const prop = model.subsystems[owner]?.properties?.[property0];
              const known = Object.keys((keyframe ? model.subsystems.animation?.keyframes : { ...prop?.variants, ...prop?.extras }) ?? {});
              const hint =
                `colors.${ref.ref}` in tokens
                  ? ` — a colour is written in full: "colors.${ref.ref}"`
                  : name !== undefined && known.length
                    ? ` (known: ${known.map(k => `"${k}"`).join(", ")})`
                    : "";
              errors.push(
                `${subsystem}.${group}.${variant}${where}: '${property}' ${keyframe ? `names keyframe '${name}'` : `reads '${ref.ref}'`}, which doesn't exist${hint}`,
              );
            }
          }
        };
        check(ruleSet.declarations, "");
        for (const override of ruleSet.overrides ?? []) check(override.declarations, " (override)");
      }
    }
  }
  return errors;
}

/**
 * §27 — every gradient stop names a colour token (`colors.amber.100`) or `transparent`. A stop that
 * names no token would lower to a dangling reference, so check each one against the token map,
 * collect-all. Walks every structured value on `effects.gradient` (base, variants, modes, responsive).
 */
function collectGradientColorErrors(model: ThemeModel): string[] {
  const gradient = model.subsystems.effects?.properties?.gradient;
  if (!gradient) return [];
  const tokens = buildTokenMap(model);
  const errors: string[] = [];
  const seen = new Set<string>();
  const visit = (node: unknown, where: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => visit(item, `${where}[${i}]`));
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const record = node as Record<string, unknown>;
    if (Array.isArray(record.stops)) {
      for (const stop of record.stops as Array<{ color?: unknown }>) {
        const color = stop?.color;
        if (typeof color !== "string" || color === "transparent" || color in tokens) continue;
        const message = `${where}: gradient stop references unknown colour token '${color}'`;
        if (!seen.has(message)) {
          seen.add(message);
          errors.push(message);
        }
      }
      return;
    }
    for (const [key, value] of Object.entries(record)) visit(value, key === "struct" ? where : `${where}.${key}`);
  };
  visit(gradient, "effects.gradient");
  return errors;
}

/**
 * Validate the layout structural and recipe refs. `columns` / `container` config tokens
 * (`layout.columns--gutter`, `layout.container--inset`, …) and every layout rule-set declaration
 * (grid / stack `gap`, recipe spacing verbs) name a spacing / gutters / sizes step by token path. A
 * step that doesn't exist would lower to a dangling `var(layout.gutters.lg)` the browser ignores, so
 * assert each `{ ref }` resolves to a real token, collect-all.
 */
function collectLayoutRefErrors(model: ThemeModel): string[] {
  const layout = model.subsystems.layout;
  if (!layout) return [];
  const tokens = buildTokenMap(model);
  const errors: string[] = [];
  const check = (ref: Ref | undefined, where: string): void => {
    if (ref?.ref === undefined || ref.ref in tokens) return;
    const scale = ref.ref.split(".").slice(0, 2).join(".");
    const step = ref.ref.split(".")[2];
    const hint =
      scale in tokens
        ? `'${scale}' has no '${step}' step`
        : `the theme declares no '${scale}' scale — add it, or point at a step that exists`;
    errors.push(`layout.${where} references unknown token '${ref.ref}' — ${hint}`);
  };
  for (const [name, pm] of Object.entries(layout.properties ?? {})) {
    // Only the structural config tokens (`columns--gutter`, `container--inset`) carry a bare ref base;
    // authored aliases are checked by resolveAliases.
    if (!name.includes("--")) continue;
    check(pm.base, name.replace(/--/g, "."));
  }
  for (const [group, ruleSetGroup] of Object.entries(layout.ruleSets ?? {})) {
    for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
      for (const [property, ref] of Object.entries(ruleSet.declarations ?? {})) {
        check(ref, `${group}.${variant}: '${property}'`);
      }
      for (const override of ruleSet.overrides ?? []) {
        for (const [property, ref] of Object.entries(override.declarations ?? {})) {
          check(ref, `${group}.${variant}: '${property}' (override)`);
        }
      }
    }
  }
  return errors;
}

/**
 * Assemble the public theme surface over a Model — the token map, `resolveToken`, `adapter.bind`,
 * and the `override` seam.
 */
function assembleTheme(
  model: ThemeModel,
  engine: ThemeEngine,
  warnings: readonly RefractWarning[],
  override: (partial: RawTheme, options: OverrideOptions | undefined, self: Theme) => Theme,
): Theme {
  const media = buildMedia(model.breakpoints, engine.mediaConfig);
  // Per-named-container `@container` descriptors (§10.5), sharing the media unit config.
  const containers = buildContainerDescriptors(model.containers, engine.mediaConfig);

  // Flat `path -> Ref` token map, derived lazily from the Model and cached on the Model reference
  // (the locked caching principle). A child's new Model is a new WeakMap key → a fresh, un-stale map.
  const tokenMapCache = new WeakMap<ThemeModel, Record<string, Ref>>();
  const getTokens = (): Record<string, Ref> => {
    let map = tokenMapCache.get(model);
    if (!map) {
      map = buildTokenMap(model);
      tokenMapCache.set(model, map);
    }
    return map;
  };

  // Resolve one token path to a literal via the 0e resolver (also fills RenderContext.resolve).
  const resolve = (path: string): Literal =>
    resolveToken(getTokens(), engine.derivationRegistry, path);
  const ctx: RenderContext = { media, containers, resolve, ...(engine.scope ? { scope: engine.scope } : {}) };

  // Bind the adapter once (curries Model + ctx onto the render surface). Its `extend` attaches the
  // adapter's own output surface (the CSS adapter → `css` / `variablesCss` / `recipesCss` / `nodes`
  // / `classes`, computed on demand). Core stays format-agnostic.
  const bound = engine.adapter.bind(model, ctx);

  const theme: Theme = {
    model,
    get tokens() {
      return getTokens();
    },
    resolveToken: (path, options) => formatColorLiteral(resolve(path), options?.format ?? bound.colorFormat),
    override: (partial, options) => override(partial, options, theme),
    warnings,
  };

  const extensions = bound.extend?.(theme as unknown as Record<string, unknown>);
  if (extensions) {
    Object.defineProperties(theme, Object.getOwnPropertyDescriptors(extensions));
  }

  return theme;
}

/**
 * A variant inherits the extras it doesn't set (colours' `text`), as it inherits `base`: each missing one
 * becomes an alias of the property's (`colors.accent.soft.text` → `{ ref: "colors.accent.text" }`), so it
 * follows the property through modes and overrides. An alias variant (`{ ref }`) points at another token
 * whole and inherits nothing. A Model with nothing to inherit is returned by reference.
 */
export function inheritVariantExtras(model: ThemeModel): ThemeModel {
  let subsystems: ThemeModel["subsystems"] | undefined;
  for (const [key, sub] of Object.entries(model.subsystems)) {
    let properties: Record<string, PropertyModel> | undefined;
    for (const [name, pm] of Object.entries(sub.properties ?? {})) {
      if (!pm.extras || !pm.variants) continue;
      let variants: Record<string, VariantModel> | undefined;
      for (const [variantName, variant] of Object.entries(pm.variants)) {
        // An alias variant points at another token whole; a generated step (tones, steps, harmony) carries
        // its generator's `fn` and isn't authored, so neither inherits.
        const isAlias = variant.base.ref !== undefined && !variant.base.fn && !variant.base.modifiers?.length && variant.base.value === undefined;
        if (isAlias || variant.base.fn) continue;
        const missing = Object.keys(pm.extras).filter(extra => !(variant.extras && extra in variant.extras));
        if (!missing.length) continue;
        const inherited = Object.fromEntries(missing.map(extra => [extra, { ref: `${key}.${name}.${extra}` } as Ref]));
        variants = variants ?? { ...pm.variants };
        variants[variantName] = { ...variant, extras: { ...inherited, ...variant.extras } };
      }
      if (!variants) continue;
      properties = properties ?? { ...sub.properties };
      properties[name] = { ...pm, variants };
    }
    if (!properties) continue;
    subsystems = subsystems ?? { ...model.subsystems };
    subsystems[key] = { ...sub, properties };
  }
  return subsystems ? { ...model, subsystems } : model;
}
