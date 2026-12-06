/**
 * Layout structural generators → **Model rule-sets** (the clean-room payoff).
 *
 * `columns` / `grids` / `stacks` / `container` used to emit `CssNode[]` that a lossless
 * node↔rule-set codec (`routeLayoutStructuralThroughModel`) round-tripped into the Model.
 * Here the generators emit {@link RuleSetGroup}s **natively** — declarations carry token-path
 * {@link Ref}s (`layout.spacing.relaxed`), never `var(--…)` — so the codec never exists. The CSS
 * adapter lowers these rule-sets to `CssRuleNode[]` (columns/grids/stacks via `lowerRecipeGroup`,
 * container via the two-pass `lowerContainerGroup`, matching the old unshift-bases/push-medias order).
 *
 * The columns/container config knobs (`--…-columns--size`, `--…-container--inset`, …) ride along as
 * **layout property tokens** (`configProperties`, merged as `extraProperties` in the Model); the
 * structural rule declarations reference those config tokens by path (`layout.container--inset`),
 * exactly the two-level indirection the old generators produced. Math ported verbatim from the old
 * `subsystems/layout/tokens.ts`; only the output shape (rule-sets, not CSS) differs.
 *
 * The math forms variant keys from raw breakpoint keys + span numbers (`col-sm-3`); the adapter
 * prepends the class prefix + sanitizes. No CSS syntax is produced here — core stays format-neutral.
 */
import type { PropertyModel, Ref, RuleSet, RuleSetGroup, RuleSetOverride } from "../../core/model";
import { RefractError } from "../../core/errors";
import { type MediaConfig, formatWidth, resolveMediaConfig } from "../../core/media";
import type {
  ColumnsValue,
  ContainerConfig,
  GridsDefinition,
  StacksDefinition,
} from "./types";

/** The structural output: rule-set groups (for the Model + CSS) + config `:root` tokens. */
export type LayoutStructuralOutput = {
  ruleSetGroups: Record<string, RuleSetGroup>;
  configProperties: Record<string, PropertyModel>;
};

// --- token-path ref helpers (no CSS) ---

/** A spacing token ref: `layout.spacing` for `"base"`, else `layout.spacing.<variant>`. */
const spacingRef = (variant: string): Ref => ({
  ref: variant === "base" ? "layout.spacing" : `layout.spacing.${variant}`,
});
/** A gutters token ref: `layout.gutters` for `"base"`, else `layout.gutters.<variant>`. */
const guttersRef = (variant: string): Ref => ({
  ref: variant === "base" ? "layout.gutters" : `layout.gutters.${variant}`,
});
/** A sizes token ref (§22): `layout.sizes` for `"base"`, else `layout.sizes.<variant>`. */
const sizesRef = (variant: string): Ref => ({
  ref: variant === "base" ? "layout.sizes" : `layout.sizes.${variant}`,
});
/** A ref to a structural config token (`layout.<key>`, e.g. `layout.container--inset`). */
const configRef = (key: string): Ref => ({ ref: `layout.${key}` });
const literal = (value: string | number): Ref => ({ value });

/** Which of the layout scales the theme declares — a defaulted config ref only points at one that exists. */
export type LayoutScales = { spacing: boolean; gutters: boolean };
const ALL_SCALES: LayoutScales = { spacing: true, gutters: true };
/**
 * A config knob the author left unset falls back to a scale step (`inset` → `spacing.none` / `spacing`,
 * `gutter` → `gutters`). With no such scale declared that default would dangle, so it lowers to `0`
 * instead — an AUTHORED step is kept as a ref and validated (fails loud) in `createTheme`.
 */
const defaultedRef = (authored: string | undefined, fallback: string, present: boolean, toRef: (v: string) => Ref): Ref =>
  authored !== undefined || present ? toRef(authored ?? fallback) : literal(0);

const sortByWidth = (breakpoints: Record<string, number>): string[] =>
  Object.keys(breakpoints).sort((a, b) => breakpoints[a] - breakpoints[b]);

// ---------------------------------------------------------------------------
// Columns — one grid class (`grid`) + short child classes scoped under it
// ---------------------------------------------------------------------------

/** `columns.gap` → `{ x?, y? }` (a string sets both); `undefined` when unset. Fails on a bad shape or `gap` + `gutter`. */
const readColumnsGap = (config: { gap?: unknown; gutter?: unknown }): { x?: string; y?: string } | undefined => {
  const { gap } = config;
  if (gap === undefined) return undefined;
  if (config.gutter !== undefined) {
    throw new RefractError("REFRACT_E_LAYOUT", "layout.columns: set `gap` or the deprecated `gutter`, not both.");
  }
  if (typeof gap === "string") return { x: gap, y: gap };
  const entries = gap && typeof gap === "object" ? Object.entries(gap) : [];
  if (!entries.length || entries.some(([k, v]) => !"xy".includes(k) || k.length > 1 || typeof v !== "string")) {
    throw new RefractError("REFRACT_E_LAYOUT", `layout.columns.gap must be a gutters step or { x?, y? }; got ${JSON.stringify(gap)}.`);
  }
  return gap as { x?: string; y?: string };
};

/** Child class names the base spans / offsets use — a breakpoint can't take these names. */
const COLUMN_WORDS = new Set(["span", "offset"]);

/**
 * The column grid: a `grid` rule-set (display, one track per column, the gutter as `column-gap`, the
 * inset as `padding-inline`), an `all` child rule giving every direct child the full row, and short
 * child classes scoped under the grid: `span-N` / `offset-N` at every width, `<bp>-N` /
 * `<bp>-offset-N` from each breakpoint up (`min`). A breakpoint at width 0 adds nothing: the base
 * classes already apply there. `offset-0` resets a smaller breakpoint's offset.
 */
export const buildColumns = (
  input: ColumnsValue | undefined,
  breakpoints: Record<string, number>,
  scales: LayoutScales = ALL_SCALES,
): LayoutStructuralOutput | undefined => {
  if (!input) return undefined;
  const config = typeof input === "number" ? { size: input } : input;
  const size = config.size;
  const clash = Object.keys(breakpoints).find(key => COLUMN_WORDS.has(key));
  if (clash) {
    throw new RefractError(
      "REFRACT_E_LAYOUT",
      `layout.columns: a breakpoint can't be named "${clash}" (a column class word).`,
    );
  }

  // `gap` (a string: both axes; `{ x, y }`: each) or the deprecated `gutter` (the column gap only,
  // kept byte-identical: token `columns--gutter`, defaulted to the gutters base when neither is set).
  const gap = readColumnsGap(config);
  const configProperties: Record<string, PropertyModel> = { "columns--size": { base: literal(String(size)) } };
  const gapDecls: Record<string, Ref> = {};
  if (gap) {
    if (gap.x !== undefined) {
      configProperties["columns--gap-x"] = { base: guttersRef(gap.x) };
      gapDecls["column-gap"] = configRef("columns--gap-x");
    }
    if (gap.y !== undefined) {
      configProperties["columns--gap-y"] = { base: guttersRef(gap.y) };
      gapDecls["row-gap"] = configRef("columns--gap-y");
    }
  } else {
    configProperties["columns--gutter"] = { base: defaultedRef(config.gutter, "base", scales.gutters, guttersRef) };
    gapDecls["column-gap"] = configRef("columns--gutter");
  }
  configProperties["columns--inset"] = { base: defaultedRef(config.inset, "none", scales.spacing, spacingRef) };

  const group: RuleSetGroup = {
    grid: {
      kind: "utility",
      declarations: {
        display: literal("grid"),
        "grid-template-columns": literal(`repeat(${size}, minmax(0, 1fr))`),
        ...gapDecls,
        "padding-inline": configRef("columns--inset"),
      },
      overrides: [],
    },
    all: { kind: "utility", child: { of: "grid" }, declarations: { "grid-column-end": literal(`span ${size}`) }, overrides: [] },
  };
  const spans = Array.from({ length: size }, (_, i) => i + 1);
  const offsets = Array.from({ length: size }, (_, i) => i);
  const span = (n: number): Record<string, Ref> => ({ "grid-column-end": literal(`span ${n}`) });
  const offset = (n: number): Record<string, Ref> => ({ "grid-column-start": literal(n === 0 ? "auto" : String(n + 1)) });
  const add = (cls: string, decls: Record<string, Ref>, breakpoint?: string): void => {
    group[cls] = breakpoint
      ? { kind: "utility", child: { of: "grid", class: cls }, declarations: {}, overrides: [{ breakpoint, query: "min", declarations: decls }] }
      : { kind: "utility", child: { of: "grid", class: cls }, declarations: decls, overrides: [] };
  };
  for (const n of spans) add(`span-${n}`, span(n));
  for (const n of offsets) add(`offset-${n}`, offset(n));
  for (const key of sortByWidth(breakpoints)) {
    if (breakpoints[key] === 0) continue;
    for (const n of spans) add(`${key}-${n}`, span(n), key);
    for (const n of offsets) add(`${key}-offset-${n}`, offset(n), key);
  }

  return { ruleSetGroups: { columns: group }, configProperties };
};

// ---------------------------------------------------------------------------
// Grids — `kind: "recipe"`, one rule-set per grid
// ---------------------------------------------------------------------------

/** The grid declaration props (in emission order) that pass through as literals. */
const GRID_LITERAL_PROPS: ReadonlyArray<[keyof GridsDefinition[string], string]> = [
  ["templateColumns", "grid-template-columns"],
  ["templateRows", "grid-template-rows"],
  ["autoRows", "grid-auto-rows"],
  ["autoColumns", "grid-auto-columns"],
  ["justifyItems", "justify-items"],
  ["alignItems", "align-items"],
  ["justifyContent", "justify-content"],
  ["alignContent", "align-content"],
];

const gridDeclarations = (
  grid: Record<string, unknown>,
  includeDisplay: boolean,
): Record<string, Ref> => {
  const decls: Record<string, Ref> = {};
  if (includeDisplay) decls["display"] = literal("grid");
  for (const [key, cssProperty] of GRID_LITERAL_PROPS) {
    const value = grid[key as string];
    if (value) decls[cssProperty] = literal(value as string);
  }
  if (grid.gap) decls["gap"] = spacingRef(grid.gap as string);
  return decls;
};

export const buildGrids = (
  grids: GridsDefinition | undefined,
): LayoutStructuralOutput | undefined => {
  if (!grids || !Object.keys(grids).length) return undefined;
  const group: RuleSetGroup = {};

  for (const [name, grid] of Object.entries(grids)) {
    const declarations = gridDeclarations(grid, true);
    const overrides: RuleSetOverride[] = [];
    for (const entry of grid.responsive ?? []) {
      const respDecls = gridDeclarations(entry, false);
      if (Object.keys(respDecls).length) {
        overrides.push({ breakpoint: entry.breakpoint, query: entry.query ?? "exact", declarations: respDecls });
      }
    }
    group[`grid-${name}`] = { kind: "recipe", declarations, overrides };
  }

  return { ruleSetGroups: { grids: group }, configProperties: {} };
};

// ---------------------------------------------------------------------------
// Stacks — `kind: "recipe"`, one rule-set per stack
// ---------------------------------------------------------------------------

export const buildStacks = (
  stacks: StacksDefinition | undefined,
): LayoutStructuralOutput | undefined => {
  if (!stacks || !Object.keys(stacks).length) return undefined;
  const group: RuleSetGroup = {};

  for (const [name, stack] of Object.entries(stacks)) {
    const declarations: Record<string, Ref> = {
      display: literal(stack.inline ? "inline-flex" : "flex"),
      "flex-direction": literal(stack.direction ?? "column"),
    };
    if (stack.align) declarations["align-items"] = literal(stack.align);
    if (stack.justify) declarations["justify-content"] = literal(stack.justify);
    if (stack.wrap) declarations["flex-wrap"] = literal(stack.wrap);
    if (stack.gap) declarations["gap"] = spacingRef(stack.gap);

    const overrides: RuleSetOverride[] = [];
    for (const entry of stack.responsive ?? []) {
      const respDecls: Record<string, Ref> = {};
      if (entry.inline !== undefined) respDecls["display"] = literal(entry.inline ? "inline-flex" : "flex");
      if (entry.direction) respDecls["flex-direction"] = literal(entry.direction);
      if (entry.align) respDecls["align-items"] = literal(entry.align);
      if (entry.justify) respDecls["justify-content"] = literal(entry.justify);
      if (entry.wrap) respDecls["flex-wrap"] = literal(entry.wrap);
      if (Object.keys(respDecls).length) {
        overrides.push({ breakpoint: entry.breakpoint, query: entry.query ?? "exact", declarations: respDecls });
      }
    }
    group[`stack-${name}`] = { kind: "recipe", declarations, overrides };
  }

  return { ruleSetGroups: { stacks: group }, configProperties: {} };
};

// ---------------------------------------------------------------------------
// Container — `kind: "recipe"`; always emits a default container (matches the old generator)
// ---------------------------------------------------------------------------

const resolveContainerConfig = (raw: unknown): ContainerConfig => {
  if (!raw || typeof raw === "string") return { mode: (raw as string) ?? "fixed" };
  const obj = raw as Record<string, unknown>;
  return {
    mode: (obj.base as string) ?? "fixed",
    inset: obj.inset as string | undefined,
    gutter: obj.gutter as string | undefined,
    direction: obj.direction as string | undefined,
    align: obj.align as string | undefined,
    justify: obj.justify as string | undefined,
    maxWidth: obj.maxWidth as string | number | undefined,
  };
};

/**
 * Container rule-sets + config tokens. Emitted in **processing order** (base first, then each
 * variant); the adapter's `lowerContainerGroup` reverses for bases and keeps medias forward, which
 * reproduces the old generator's `unshift`(bases)/`push`(medias) node stream byte-for-byte.
 * Runs even with no `container` config (defaults to `"fixed"`) — the old generator did too.
 */
/**
 * Resolve a **fluid** container's max-width cap (§22 D4). A string naming an authored `sizes` variant →
 * a unit-aware `layout.sizes.*` ref (the recommended path — flip the theme to rem and the cap follows);
 * a breakpoint name → that breakpoint's px width; any other string → a raw literal (`"80rem"`, `calc()`).
 * A bare **number** stays a `${n}px` literal — an intentional "exactly this" escape (reference a `sizes`
 * token for unit-awareness). Size names win over breakpoint names on collision (a cap is a size concept).
 */
const resolveFluidMaxWidth = (
  value: string | number,
  sizeNames: ReadonlySet<string>,
  breakpoints: Record<string, number>,
): Ref => {
  if (typeof value === "number") return literal(`${value}px`);
  if (sizeNames.has(value)) return sizesRef(value);
  if (breakpoints[value] !== undefined) return literal(`${breakpoints[value]}px`);
  return literal(value);
};

/** The authored `sizes` variant names (plus `base`) — for disambiguating a fluid container cap (§22 D4). */
const collectSizeNames = (sizes: unknown): Set<string> => {
  const names = new Set<string>();
  if (sizes && typeof sizes === "object" && !Array.isArray(sizes)) {
    const obj = sizes as Record<string, unknown>;
    if ("base" in obj) names.add("base");
    const variants = obj.variants as Record<string, unknown> | undefined;
    if (variants && typeof variants === "object") for (const k of Object.keys(variants)) names.add(k);
  }
  return names;
};

export const buildContainer = (
  containerInput: unknown,
  breakpoints: Record<string, number>,
  sizeNames: ReadonlySet<string> = new Set(),
  mediaConfig?: MediaConfig,
  scales: LayoutScales = ALL_SCALES,
): LayoutStructuralOutput => {
  // Fixed-container max-widths are breakpoint-DERIVED, so they format in the same px/em/rem unit the
  // `@media` thresholds use (§10.5) — NOT the §21 declaration-`units` axis. `formatWidth` is the shared
  // threshold formatter, so a fixed container stays aligned with where its breakpoints fire.
  const resolvedMedia = resolveMediaConfig(mediaConfig);
  const mediaLen = (value: number): string => formatWidth(value, resolvedMedia);
  const configProperties: Record<string, PropertyModel> = {};
  const group: RuleSetGroup = {};
  const sortedKeys = sortByWidth(breakpoints);

  const extended =
    containerInput && typeof containerInput === "object"
      ? (containerInput as Record<string, unknown>)
      : undefined;

  const baseConfig: ContainerConfig = extended
    ? {
        mode: (extended.base as string) ?? "fixed",
        inset: extended.inset as string | undefined,
        gutter: extended.gutter as string | undefined,
        direction: extended.direction as string | undefined,
        align: extended.align as string | undefined,
        justify: extended.justify as string | undefined,
        maxWidth: extended.maxWidth as string | number | undefined,
      }
    : resolveContainerConfig(containerInput ?? "fixed");
  const variants = (extended?.variants as Record<string, unknown>) ?? {};
  const responsiveEntries = (extended?.responsive as Array<Record<string, unknown>>) ?? [];

  const variantKeyFor = (name: string | null): string =>
    name ? `container-${name}` : "container";

  const buildSingleContainer = (name: string | null, config: ContainerConfig): void => {
    const suffix = name ? `--${name}` : "";
    const insetKey = `container${suffix}--inset`;
    const gutterKey = `container${suffix}--gutter`;

    const authoredInset = config.inset ?? baseConfig.inset;
    const gutterRef = config.gutter ?? baseConfig.gutter;
    const mode = config.mode ?? baseConfig.mode ?? "fixed";
    const direction = config.direction ?? baseConfig.direction;
    const align = config.align ?? baseConfig.align;
    const justify = config.justify ?? baseConfig.justify;
    const maxWidthValue = config.maxWidth ?? (name ? baseConfig.maxWidth : undefined);

    configProperties[insetKey] = { base: defaultedRef(authoredInset, "base", scales.spacing, spacingRef) };
    if (gutterRef) configProperties[gutterKey] = { base: guttersRef(gutterRef) };

    const declarations: Record<string, Ref> = {
      "box-sizing": literal("border-box"),
      width: literal("100%"),
      "margin-left": literal("auto"),
      "margin-right": literal("auto"),
      "padding-left": configRef(insetKey),
      "padding-right": configRef(insetKey),
    };
    if (gutterRef) declarations["gap"] = configRef(gutterKey);
    if (direction) {
      declarations["display"] = literal("flex");
      declarations["flex-direction"] = literal(direction);
    }
    if (align) declarations["align-items"] = literal(align);
    if (justify) declarations["justify-content"] = literal(justify);

    const overrides: RuleSetOverride[] = [];
    if (mode === "fixed") {
      const maxBp =
        typeof maxWidthValue === "string" && breakpoints[maxWidthValue] !== undefined
          ? maxWidthValue
          : undefined;
      // A fixed container steps through the breakpoint widths; a cap is a breakpoint name (stop at its
      // width) or a px number (no step wider than it). A size name / CSS length can't be compared with
      // the steps at build time — that cap belongs to a `fluid` container.
      const capPx = typeof maxWidthValue === "number" ? maxWidthValue : undefined;
      if (maxWidthValue !== undefined && maxBp === undefined && capPx === undefined) {
        throw new RefractError(
          "REFRACT_E_LAYOUT",
          `layout.container${name ? `.${name}` : ""}: a "fixed" container's maxWidth must be a breakpoint name or a ` +
            `number (px), got "${maxWidthValue}". For a size name or CSS length use base: "fluid".`,
        );
      }
      const maxBpIndex = maxBp ? sortedKeys.indexOf(maxBp) : -1;

      let capped = false;
      for (let i = 0; i < sortedKeys.length; i++) {
        const key = sortedKeys[i];
        const refKey = maxBpIndex >= 0 && i > maxBpIndex ? maxBp! : key;
        const stepWidth = breakpoints[refKey];
        if (stepWidth === 0) {
          if (i === 0) declarations["max-width"] = literal("none");
          continue;
        }
        if (capped) break; // already at the cap — wider breakpoints keep it
        const width = capPx !== undefined && stepWidth >= capPx ? capPx : stepWidth;
        if (width === capPx) capped = true;
        if (i === 0) {
          declarations["max-width"] = literal(mediaLen(width));
        } else {
          overrides.push({ breakpoint: key, query: "min", declarations: { "max-width": literal(mediaLen(width)) } });
        }
      }
    } else if (mode === "fluid") {
      if (maxWidthValue !== undefined) {
        declarations["max-width"] = resolveFluidMaxWidth(maxWidthValue, sizeNames, breakpoints);
      }
    } else {
      declarations["max-width"] = literal(typeof mode === "number" ? `${mode}px` : mode);
    }

    group[variantKeyFor(name)] = { kind: "recipe", declarations, overrides };
  };

  buildSingleContainer(null, baseConfig);
  for (const [name, raw] of Object.entries(variants)) {
    buildSingleContainer(name, resolveContainerConfig(raw));
  }

  // Top-level responsive entries layer media overrides onto the base/target container.
  // (Not exercised by the current fixtures; kept for parity with the old generator.)
  for (const entry of responsiveEntries) {
    const target = entry.target as string | undefined;
    const variantKey = variantKeyFor(target ?? null);
    const ruleSet = group[variantKey];
    if (!ruleSet) continue;

    const declarations: Record<string, Ref> = {};
    if (entry.direction) declarations["flex-direction"] = literal(entry.direction as string);
    if (entry.align) declarations["align-items"] = literal(entry.align as string);
    if (entry.justify) declarations["justify-content"] = literal(entry.justify as string);
    if (entry.inset) {
      const insetKey = target ? `container--${target}--inset` : "container--inset";
      declarations["padding-left"] = configRef(insetKey);
      declarations["padding-right"] = configRef(insetKey);
    }
    if (entry.gutter) {
      const gutterKey = target ? `container--${target}--gutter` : "container--gutter";
      declarations["gap"] = configRef(gutterKey);
    }
    if (Object.keys(declarations).length) {
      ruleSet.overrides.push({
        breakpoint: entry.breakpoint as string,
        query: (entry.query as "min" | "max" | "exact") ?? "exact",
        declarations,
      });
    }
  }

  return { ruleSetGroups: { container: group }, configProperties };
};

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

/**
 * Run all four structural generators over the raw layout slice, merging their rule-set groups
 * (structural order: columns → grids → stacks → container) and config tokens. Container always
 * runs; the rest run only when their raw key is present.
 */
export const buildLayoutStructural = (
  rawSlice: Record<string, unknown>,
  breakpoints: Record<string, number>,
  mediaConfig?: MediaConfig,
  properties?: Record<string, unknown>,
): LayoutStructuralOutput => {
  const ruleSetGroups: Record<string, RuleSetGroup> = {};
  const configProperties: Record<string, PropertyModel> = {};

  const merge = (out: LayoutStructuralOutput | undefined): void => {
    if (!out) return;
    Object.assign(ruleSetGroups, out.ruleSetGroups);
    Object.assign(configProperties, out.configProperties);
  };

  // The scales the theme declares (own ⊕ inherited on override); without `properties` assume both.
  const scales: LayoutScales = properties
    ? { spacing: "spacing" in properties, gutters: "gutters" in properties }
    : ALL_SCALES;
  merge(buildColumns(rawSlice.columns as ColumnsValue | undefined, breakpoints, scales));
  merge(buildGrids(rawSlice.grids as GridsDefinition | undefined));
  merge(buildStacks(rawSlice.stacks as StacksDefinition | undefined));
  merge(buildContainer(rawSlice.container, breakpoints, collectSizeNames(rawSlice.sizes), mediaConfig, scales));

  return { ruleSetGroups, configProperties };
};
