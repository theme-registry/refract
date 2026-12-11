/**
 * The CSS adapter — lowers the format-neutral {@link ThemeModel} to CSS.
 *
 * `bind(model, ctx)` curries the Model + context once, precomputes the per-subsystem
 * `CssNode[]` lowering (variables + recipe rules + class minting), and returns the render
 * surface (`recipeName` / `renderRecipe` / `renderVariables` / `join`) plus the aggregate
 * outputs the theme surfaces (`css` / `variablesCss` / `recipesCss` / `nodes` / `classes`)
 * via `extend`. Core stays CSS-independent; all naming, the node IR, state selectors, and
 * class minting live here.
 */
import type { MergedRuleSet, PropertyModel, ThemeModel } from "@theme-registry/refract";
import { mergeComponentRuleSet } from "@theme-registry/refract";
import { toHexColor, toOklchColor } from "@theme-registry/refract/color-math";
import type { AdapterSpec, PreviewDescriptor, RenderContext, ThemeAdapter, UsageRecipe } from "@theme-registry/refract";
import { defineAdapter } from "@theme-registry/refract";
import { FORCED_COLORS_QUERY, forcedColorsFix, isForcedColorsFocus, modeAttribute, nameColumnChildren, nameGlobalsVariants, THEME_MODE, trimComponents, withinRecipes } from "@theme-registry/refract/adapter-kit";
import type { CssDeclaration, CssKeyframesNode, CssNode, CssRuleNode, CssVariablesNode } from "./nodes";
import {
  deriveColorsVariableNodes,
  buildColorsPathToVar,
  buildAllPathToVar,
  inlineAliasRefs,
  followModes, nestingRank,
  deriveTypographyVariableNodes,
  buildTypographyPathToVar,
  deriveEffectsVariableNodes,
  buildEffectsPathToVar,
  deriveBordersVariableNodes,
  buildBordersPathToVar,
  deriveAnimationVariableNodes,
  buildAnimationPathToVar,
  deriveLayoutVariableNodes,
  deriveLayoutConfigVariableNodes,
  buildLayoutPathToVar,
  splitLayoutProperties,
  lowerRecipeGroup,
  lowerContainerGroup,
  lowerMergedRuleSet,
  lowerGlobalsGroups,
  lowerKeyframes,
  inlineKeyframeRefs,
  lowerAnimationRecipeGroup,
  deriveContainerContextNodes,
  CSS_KNOWN_STATES,
  CSS_STATE_SELECTORS,
  CSS_KNOWN_PSEUDOS,
  CSS_PSEUDO_SELECTORS,
} from "./lowering";
import { resolveNaming, createNamer, sanitizeIdentifierSegment } from "./naming";
import type { NamingOverrides } from "./naming";
import { shareVariantBases } from "./shareBases";
import { minifyCss } from "./minify";
import {
  renderToCssString,
  renderVariablesCss,
  renderRulesCss,
  enrichDeclarationsWithRefs,
  buildVariableValueMap,
} from "./render";

/** CSS adapter options — two naming knobs (variables + classes) + value/delivery knobs (§18). */
export type CssAdapterOptions = {
  /**
   * Identifier prefix for every CSS **variable** name (`--<prefix>-colors-primary`). Default `dt`.
   * Subsystems are namespaced by the token path, not by separate options. For MFE isolation (two
   * bundles on one page), give each build a distinct `prefix` — that renames its variables without
   * touching another bundle's.
   */
  prefix?: string;
  /**
   * Class-name prefix for every **class** the adapter emits — recipe classes
   * (`.<classPrefix>-colors-solid-primary`) AND the container-query context classes
   * (`.<classPrefix>-cq-<name>`). Defaults to `prefix`.
   */
  classPrefix?: string;
  /** Inline resolved values instead of `var(--…)` references (drops the variable blocks). */
  inline?: boolean;
  /**
   * Output format for **palette colour** values in the emitted CSS (§20) — the `:root` colour
   * variables (base / `text` / variants / responsive / modes). `"rgb"` (default) emits
   * `rgb()`/`rgba()`; `"hex"` emits `#rrggbb`/`#rrggbbaa`; `"oklch"` emits CSS Color 4
   * `oklch(L% C H)`. The colour is identical — this is presentation only. Colours typed literally
   * into a recipe declaration pass through as authored; this applies to the synthesized tokens.
   */
  colorFormat?: "rgb" | "hex" | "oklch";
  /**
   * §7B — swap how class + variable names are generated. Two optional formatters (`className` /
   * `variableName`), each receiving the structured address + the built-in default (decorate or
   * replace). Omit it and naming is byte-identical to the default. The adapter enforces the contract:
   * deterministic (a pure fn of the address), collision-free (a duplicate output throws), and a valid
   * identifier (run through the segment sanitizer). Covers recipe classes AND the `-cq-<name>`
   * container-context utilities (via the `kind` discriminator).
   */
  naming?: NamingOverrides;
  /**
   * §W9 — wrap all emitted CSS in a named cascade `@layer`. `true` uses the layer name `"refract"`; a
   * string sets a custom name (e.g. `"refract.recipes"`). Off by default (byte-identical output). A
   * cascade layer gives refract's rules **deterministic precedence** below any unlayered app CSS or
   * utility framework, regardless of load order — the modern answer to source-order fragility. All
   * output (variables, globals, recipes) rides one layer; author your app CSS unlayered (or in a
   * later-declared layer) to win. Every emitted file is wrapped in the same layer (same-name blocks merge
   * across files), and so is the runtime `theme.css`. A dotted name nests (`"vendor.diffract"`).
   * `{ name, order }` also writes `@layer <order>;` first in every file: only for a theme whose app owns
   * every layer on the page — a published package should leave the order to the app.
   */
  layer?: string | boolean | CssLayerOption;
  /**
   * §W-motion — append a `@media (prefers-reduced-motion: reduce)` block that neutralizes animation +
   * transition durations for users who ask for less motion (the well-known global reset). Off by
   * default (byte-identical); opt in for an accessible default. Emitted outside any `layer` so its
   * `!important` behaves predictably. Applies to single-file emit and the runtime `theme.css` surface.
   * `true` reaches every element (`*`), the host app's own animations included. `"scoped"` reaches only
   * elements carrying one of this theme's classes (class starting with the class prefix), at zero
   * specificity like `*`, so a page that mixes the theme into an existing app leaves the app's motion alone.
   */
  reducedMotion?: boolean | "scoped";
  /**
   * §30 — append a `@media (forced-colors: active)` block for Windows High Contrast, which drops
   * backgrounds and box-shadows: a recipe rule that paints a background with no border or outline gets a
   * transparent 1px outline inset by 1px (an edge, no layout shift); a focus rule whose ring is a box-shadow
   * gets a transparent outline as wide as the ring (High Contrast paints both in the system colour). Written
   * outside any `layer`, in every file that holds recipe rules (each per-component file holds its own).
   * Globals and utility classes are left alone. Off by default (byte-identical).
   */
  forcedColors?: boolean;
  /**
   * §32 — recipe variants that repeat their base (`button-solid` / `-soft` / `-ghost`) write the declarations
   * they share once, under a selector list, and only the differences per variant. Only base rules written
   * one after another share; states, modes and breakpoints are untouched. Same class names, layer and
   * specificity. Single and split output (each per-component file keeps its whole rule). Off by default.
   */
  shareVariantBase?: boolean;
  /**
   * §33 — write the CSS without the whitespace and comments a browser doesn't need (`/*!` comments stay).
   * Values are never rewritten. Every output: the runtime `css` / `variablesCss` / `recipesCss` and every
   * emitted file. Off by default.
   */
  minify?: boolean;
  /**
   * §33 — `"light-dark"`: each colour the theme mode re-values is written once, as `light-dark(<light>,
   * <dark>)`, with `color-scheme: light dark` on `:root` and `color-scheme: dark` / `light` under
   * `[data-theme]`: the OS preference and the attribute pick the value, on any element, with no repeated
   * dark blocks. The theme mode must be exactly `light` and `dark`; other modes stay attribute blocks.
   * `color-scheme` also gives form controls and scrollbars their dark look. Baseline 2024 (Chrome 123,
   * Firefox 120, Safari 17.5). Default: the dark blocks.
   */
  colorScheme?: "blocks" | "light-dark";
  /**
   * General modes — an optional prefix for the mode attributes, against clashes with other `data-`
   * attributes: `"df"` → `[data-df-size="sm"]`, and `[data-df-theme="dark"]` for the theme mode. Off by
   * default (`data-theme`, `data-size`). Give every adapter of a theme the same prefix; the guide prints
   * the attribute names.
   */
  modePrefix?: string;
};

/**
 * §W-motion — the standard "kill motion" block for `prefers-reduced-motion: reduce`. Appended to the
 * full document when the `reducedMotion` option is on.
 */
/** `layer: { name, order }` — the layer, plus the order statement written first in every file. */
/** What the CSS adapter adds to the theme (§33): `createTheme(raw, { adapter: createCssAdapter() }).css`. */
export type CssThemeExtension = {
  readonly media: RenderContext["media"];
  /** One recipe's own CSS: its base, states and breakpoint rules. */
  readonly renderRecipe: (subsystem: string, group: string, variant: string) => string;
  /** The class string for markup (a component's class list joined), or `undefined` for an unknown address. */
  readonly getClass: (subsystem: string, group: string, variant: string) => string | undefined;
  /** The custom property a token path writes (`--df-colors-accent`), or `undefined`. */
  readonly varName: (path: string) => string | undefined;
  /** The whole stylesheet: variables, rules, utilities. */
  readonly css: string;
  readonly variablesCss: string;
  readonly recipesCss: string;
  readonly nodes: CssNode[];
  /** subsystem → group → variant → class (a component's `{ className, classList }`). */
  readonly classes: Record<string, Record<string, Record<string, unknown>>>;
};

export type CssLayerOption = { readonly name: string; readonly order?: readonly string[] };

const LAYER_NAME = /^[A-Za-z_-][\w-]*(\.[A-Za-z_-][\w-]*)*$/;

/** Resolve the `layer` option: its name, and the optional `@layer a, b, c;` statement. */
const resolveLayerOption = (
  layer: string | boolean | CssLayerOption | undefined,
  who: string,
): { name?: string; statement?: string } => {
  if (layer === undefined || layer === false || layer === "") return {};
  const name = layer === true ? "refract" : typeof layer === "string" ? layer : layer.name;
  if (typeof name !== "string" || !LAYER_NAME.test(name)) {
    throw new Error(`${who}: layer name "${String(name)}" must be a CSS layer name (letters, digits, "-", "_"; "." nests).`);
  }
  const order = typeof layer === "object" ? layer.order : undefined;
  if (!order) return { name };
  const bad = order.find(n => typeof n !== "string" || !LAYER_NAME.test(n));
  if (bad !== undefined) throw new Error(`${who}: layer order entry "${String(bad)}" must be a CSS layer name.`);
  const top = name.split(".")[0];
  if (!order.includes(top)) {
    throw new Error(`${who}: layer order [${order.join(", ")}] must include the theme's layer "${top}".`);
  }
  return { name, statement: `@layer ${order.join(", ")};` };
};

/**
 * §35 — the selector the reduce block reaches: every element, or (`"scoped"`) only elements carrying a
 * class that starts with the theme's class prefix. `:where()` keeps it at zero specificity, as `*` is, so a
 * recipe's own `motion-reduce` rule still wins it on specificity when there is no layer.
 */
const reducedMotionSelector = (scoped: boolean, classPrefix: string): string => {
  if (!scoped) return "*, *::before, *::after";
  const own = `:where([class^="${classPrefix}-"], [class*=" ${classPrefix}-"])`;
  return `${own}, ${own}::before, ${own}::after`;
};

const reducedMotionBlock = (selector: string): string =>
  "@media (prefers-reduced-motion: reduce) {\n" +
  `  ${selector} {\n` +
  "    animation-duration: 0.01ms !important;\n" +
  "    animation-iteration-count: 1 !important;\n" +
  "    transition-duration: 0.01ms !important;\n" +
  "    scroll-behavior: auto !important;\n" +
  "  }\n" +
  "}\n";

/** `.cls`, `.cls:state`, `.cls[attr]` all belong to the recipe whose base selector is `.cls`. */
const selectorBelongsToRecipe = (nodeSelector: string, base: string): boolean =>
  nodeSelector === base || nodeSelector.startsWith(`${base}:`) || nodeSelector.startsWith(`${base}[`);

type SubsystemLowering = {
  variableNodes: CssVariablesNode[];
  /** Class rules — plus, for animation, its `@keyframes` at-rule nodes (they ride the rules stream). */
  recipeNodes: CssNode[];
  /** group → variant → selector (`.dt-color-solid-primary`). */
  selectors: Record<string, Record<string, string>>;
};

/** The resolved composition class for one component variant (referenced classes + own delta). */
type ResolvedComponentClass = { className: string; classList: string[] };

/** Parse a component reference (`"colors:solid.primary"`) into its address parts. */
const parseComponentReference = (
  reference: string,
): { subsystem: string; group: string; variant: string } | undefined => {
  const [subsystem, rest] = reference.split(":");
  if (!subsystem || !rest) return undefined;
  const dot = rest.indexOf(".");
  if (dot < 0) return undefined;
  return { subsystem, group: rest.slice(0, dot), variant: rest.slice(dot + 1) };
};

/** Split a selector list on its top-level commas (not those inside `:not(…)` / `:is(…)`). */
const selectorParts = (list: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(list.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(list.slice(start).trim());
  return parts.filter(Boolean);
};

/** A selector's first compound and the rest (`:root:not([x]) .a` → [`:root:not([x])`, `.a`]). */
const firstCompound = (selector: string): [string, string] => {
  let depth = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (/\s/.test(ch) && depth === 0) return [selector.slice(0, i), selector.slice(i).trim()];
  }
  return [selector, ""];
};

/**
 * §30, ADR 0005 — a variables block's selector under scope `S`. `:root` → `S`. A mode selector `M` is
 * written for every place the mode can sit: around the scope as `:where(M) S` (no added specificity: it
 * ties with the scope's base block and wins by order, as inheritance would), inside it as `S M`, and on
 * the scope element as `S` joined with `M`, which outranks any ancestor's mode. A block anchored at the
 * root (`:root:not([…="light"])`) keeps its anchor in `:where()`. A combination `A B` also gets `A`
 * around the scope and `B` on it: `:where(A) S B`.
 */
export const scopeVariableSelector = (list: string, S: string): string => {
  const out: string[] = [];
  const compound = (part: string): boolean => !/\s/.test(part.replace(/\[[^\]]*\]|\([^)]*\)/g, ""));
  for (const part of selectorParts(list)) {
    if (part === ":root") {
      out.push(S);
      continue;
    }
    if (part.startsWith(":root")) {
      const [anchor, rest] = firstCompound(part);
      out.push(rest ? `:where(${anchor}) ${S} ${rest}` : `:where(${anchor}) ${S}`);
      if (rest && compound(rest)) out.push(`:where(${anchor}) ${S}${rest}`);
      continue;
    }
    // A mode under the OS preference (`:where(:root:not([…="light"])) [data-palette="pastel"]`): the mode
    // around the scope, on the root, inside the scope, or on it.
    const os = /^:where\((:root[^\s]*)\)\s+(.+)$/.exec(part);
    if (os && compound(os[2])) {
      const [, anchor, mode] = os;
      out.push(
        `:where(${anchor} ${mode}) ${S}`, // the mode around the scope
        `:where(${anchor}${mode}) ${S}`, // on the root
        `:where(${anchor}) ${S} ${mode}`, // inside the scope
        `:where(${anchor}) ${S}${mode}`, // on the scope
      );
      continue;
    }
    // §30 — a nesting combination, outer mode O around or on inner mode M (`:where(O) M`, `M:where(O)`):
    // each where the scope's nesting puts it, O never inside M, O kept at no weight.
    const around = /^:where\(([^\s]+)\)\s+([^\s]+)$/.exec(part);
    const on = /^([^\s:]+):where\(([^\s]+)\)$/.exec(part);
    const nested = around ? [around[1], around[2]] : on ? [on[2], on[1]] : undefined;
    if (nested && !nested[0].startsWith(":root") && compound(nested[0]) && compound(nested[1])) {
      const [O, M] = nested;
      out.push(
        `:where(${O} ${M}) ${S}`, `:where(${M}:where(${O})) ${S}`, // both around
        `:where(${O}) ${S}${M}`, // O around, M on the scope
        `:where(${O}) ${S} ${M}`, // O around, M inside
        `${S}${M}:where(${O})`, // both on the scope
        `${S}:where(${O}) ${M}`, // O on the scope, M inside
        `${S} :where(${O}) ${M}`, `${S} ${M}:where(${O})`, // both inside
      );
      continue;
    }
    out.push(`:where(${part}) ${S}`, `${S} ${part}`);
    if (compound(part)) {
      out.push(`${S}${part}`);
    } else {
      const [outer, inner] = firstCompound(part);
      if (compound(inner)) out.push(`:where(${outer}) ${S}${inner}`);
    }
  }
  return [...new Set(out)].join(", ");
};

/** Whether a variables block applies at the root only (`:root`-anchored, not `:root` itself): OS dark. */
const rootAnchored = (list: string): boolean =>
  selectorParts(list).every(part => part.startsWith(":root") && part !== ":root");

/**
 * §30 — a rule's selector under scope `S`: `S P`, so it outranks the parent's rule by one class. A rule
 * anchored at the root (`:root:not([…]) .x`) keeps its anchor first: `<anchor> S .x`.
 */
export const scopeRuleSelector = (list: string, S: string): string =>
  selectorParts(list)
    .map(part => {
      if (!part.startsWith(":root")) return `${S} ${part}`;
      const [anchor, rest] = firstCompound(part);
      return rest ? `${anchor} ${S} ${rest}` : `${anchor} ${S}`;
    })
    .join(", ");

export const createCssAdapter = (options: CssAdapterOptions = {}): ThemeAdapter<string, CssThemeExtension> => {
  if (options.modePrefix !== undefined && !/^[a-z][a-z0-9-]*$/.test(options.modePrefix)) {
    throw new Error(`css adapter: modePrefix "${options.modePrefix}" must be lowercase letters, digits and hyphens (it becomes data-${options.modePrefix}-<mode>).`);
  }
  const { name: layerName, statement: layerStatement } = resolveLayerOption(options.layer, "css adapter");
  const spec: AdapterSpec<string> = {
    name: "css",
    version: 1,
    // The CSS adapter owns the known-state set; core threads it into recipe normalization.
    allowedStates: CSS_KNOWN_STATES,
    allowedPseudos: CSS_KNOWN_PSEUDOS,
    bind(model: ThemeModel, ctx: RenderContext) {
      const media = ctx.media;
      const inline = options.inline ?? false;
      // General modes: the attribute prefix every mode selector (tokens, recipes, globals) is built with.
      // §30 — with a registry `nesting`, the variable lowering combines modes only outer → inner.
      const modes = options.modePrefix || model.modeNesting
        ? { ...(options.modePrefix ? { modePrefix: options.modePrefix } : {}), ...(model.modeNesting ? { nesting: model.modeNesting } : {}) }
        : undefined;
      // §21: length units are resolved format-neutrally in core (`createTheme({ units })`) and baked
      // onto the Model's length leaves — the adapter only stringifies `value + unit`. No `length` here.
      // §17: the single adapter-wide naming pair. `varToken` leads every variable, `naming` drives
      // every recipe class (`.<classToken>-<subsystem>-<group>-<variant>`).
      const naming = resolveNaming({ prefix: options.prefix, classPrefix: options.classPrefix });
      // §7B: the override-aware namer owns the two pure choke points (var + class naming) plus the
      // collision Set. `varName` (a token path → its var name) threads through the variable lowering
      // in place of the raw `varToken`; `namer.className` mints every recipe + container-context class.
      const namer = createNamer(naming, options.naming);
      // §39 — the column grid's children take prefixed names (`<ct>-span-6`), like every other class.
      model = nameColumnChildren(model, cls => namer.className("columns", "layout", "columns", cls));
      // §41 — a globals element variant is a prefixed class on the element (`a.dt-subtle`).
      model = nameGlobalsVariants(model, v => `${namer.naming.classToken}-${sanitizeIdentifierSegment(v)}`);
      const varName = namer.variableName;
      // §33 — `trimComponents`: only the components whose classes `content` / `keep` name.
      if (ctx.trimComponents && ctx.keepClass) {
        model = trimComponents(model, ctx.keepClass, (group, variant) => namer.className("recipe", "components", group, variant));
      }

      // §20: palette-colour output format. `rgb` (default) passes the Model's canonical value
      // through unchanged; `hex` / `oklch` re-serialize the same colour for the emitted CSS vars.
      const colorFormat = options.colorFormat ?? "rgb";
      const formatColor = (value: unknown): string => {
        const s = value == null ? "" : String(value);
        if (!s || colorFormat === "rgb" || s.startsWith("var(")) return s; // an alias is a var() link
        return colorFormat === "hex" ? toHexColor(s) : toOklchColor(s);
      };

      // ── Per-subsystem lowering (colors / typography / effects / layout / components) ──
      const lowered: Record<string, SubsystemLowering> = {};
      // Global token-path → var union (all subsystems): a component `css` delta can reference any
      // subsystem's token, so its refs must resolve against every subsystem's naming.
      const globalPathToVar: Record<string, string> = {};
      // Raw-theme aliases point at any subsystem's token, so their var() targets come from the full map.
      const aliasPathToVar = buildAllPathToVar(model, varName);
      const propsOf = (sub: { properties?: Record<string, PropertyModel> }): Record<string, PropertyModel> =>
        inlineAliasRefs(sub.properties ?? {}, aliasPathToVar, varName);

      // Shared recipe loop: every subsystem lowers its rule-set groups the same way — the recipe
      // class name is uniform (`<classToken>-<subsystem>-<group>-<variant>`); only the token-path→var
      // map differs (some subsystems resolve refs against the global union).
      const lowerRecipes = (
        subsystem: string,
        ruleSets: NonNullable<ThemeModel["subsystems"][string]["ruleSets"]>,
        pathToVar: Record<string, string>,
      ): { recipeNodes: CssRuleNode[]; selectors: Record<string, Record<string, string>> } => {
        const recipeNodes: CssRuleNode[] = [];
        const selectors: Record<string, Record<string, string>> = {};
        for (const [group, ruleSetGroup] of Object.entries(ruleSets)) {
          const { nodes, variants } = lowerRecipeGroup(ruleSetGroup, {
            media,
            selectorBuilder: variant => `.${namer.className("recipe", subsystem, group, variant)}`,
            pathToVar,
            containers: ctx.containers,
            modes,
          });
          recipeNodes.push(...nodes);
          selectors[group] = variants;
        }
        return { recipeNodes, selectors };
      };

      const colors = model.subsystems.colors;
      if (colors) {
        const props = propsOf(colors);
        const pathToVar = buildColorsPathToVar(props, varName);
        Object.assign(globalPathToVar, pathToVar);
        const variableNodes = deriveColorsVariableNodes(props, { varName, media, formatColor, modes, lightDark: options.colorScheme === "light-dark" });
        const { recipeNodes, selectors } = lowerRecipes("colors", colors.ruleSets ?? {}, pathToVar);
        lowered.colors = { variableNodes, recipeNodes, selectors };
      }

      const typography = model.subsystems.typography;
      if (typography) {
        const props = propsOf(typography);
        const pathToVar = buildTypographyPathToVar(props, varName);
        Object.assign(globalPathToVar, pathToVar);
        const variableNodes = deriveTypographyVariableNodes(props, { varName, media, modes });
        const { recipeNodes, selectors } = lowerRecipes("typography", typography.ruleSets ?? {}, pathToVar);
        lowered.typography = { variableNodes, recipeNodes, selectors };
      }

      const effects = model.subsystems.effects;
      if (effects) {
        const props = propsOf(effects);
        const pathToVar = buildEffectsPathToVar(props, varName);
        Object.assign(globalPathToVar, pathToVar);
        // §15: shadow/transition tokens compose from structure; a layer's `colors.*` color ref
        // resolves via the global map (colors processed first — the §14.4 cross-subsystem rule).
        const variableNodes = deriveEffectsVariableNodes(props, { varName, media, pathToVar: globalPathToVar, modes });
        const { recipeNodes, selectors } = lowerRecipes("effects", effects.ruleSets ?? {}, pathToVar);
        lowered.effects = { variableNodes, recipeNodes, selectors };
      }

      // ── Borders (§14): stroke geometry tokens (width/style/offset/radius) → `:root` vars, and
      //    border/outline recipes → classes. A borders recipe declaration may carry a value-level
      //    `colors.*` ref (border-color/outline-color, §14.4) — so its declarations resolve against
      //    `globalPathToVar` (colors is processed first, its path→var already merged) rather than the
      //    subsystem-local map, which only knows `borders.*`. ──
      const borders = model.subsystems.borders;
      if (borders) {
        const props = propsOf(borders);
        const pathToVar = buildBordersPathToVar(props, varName);
        Object.assign(globalPathToVar, pathToVar);
        const variableNodes = deriveBordersVariableNodes(props, { varName, media, modes });
        const { recipeNodes, selectors } = lowerRecipes("borders", borders.ruleSets ?? {}, globalPathToVar);
        lowered.borders = { variableNodes, recipeNodes, selectors };
      }

      // ── Layout: regular vars + config `:root` vars, structural rule-sets (columns/grids/stacks
      //    via lowerRecipeGroup, container via the two-pass lowerContainerGroup) + padding recipes ──
      const layout = model.subsystems.layout;
      if (layout) {
        const props = propsOf(layout);
        const pathToVar = buildLayoutPathToVar(props, varName);
        Object.assign(globalPathToVar, pathToVar);
        const { regular, config } = splitLayoutProperties(props);

        const variableNodes = [
          ...deriveLayoutVariableNodes(regular, { varName, media, modes }),
          ...deriveLayoutConfigVariableNodes(config, { varName, pathToVar }),
        ];

        const recipeNodes: CssRuleNode[] = [];
        const selectors: Record<string, Record<string, string>> = {};
        for (const [group, ruleSetGroup] of Object.entries(layout.ruleSets ?? {})) {
          // Structural groups (columns/grids/stacks/container) + padding recipes all take the uniform
          // recipe class `.<ct>-layout-<group>-<variant>` (§17).
          // The column grid takes its own short name (`.<ct>-columns`); its children are scoped under it.
          const selectorBuilder = (variant: string) =>
            group === "columns" && variant === "grid"
              ? `.${namer.className("columns", "layout", group, variant)}`
              : `.${namer.className("recipe", "layout", group, variant)}`;
          const lower = group === "container" ? lowerContainerGroup : lowerRecipeGroup;
          const { nodes, variants } = lower(ruleSetGroup, { media, selectorBuilder, pathToVar, containers: ctx.containers, modes });
          recipeNodes.push(...nodes);
          selectors[group] = variants;
        }
        lowered.layout = { variableNodes, recipeNodes, selectors };
      }

      // ── Animation (§10.2): motion tokens (duration/easing/delay) → `:root` vars, keyframes →
      //    `@keyframes` at-rules, animation recipes → a class with the composed `animation:`
      //    shorthand. Processed after the base subsystems so keyframe step refs (e.g. `colors.*`)
      //    resolve against the global path→var union. ──
      const animation = model.subsystems.animation;
      const keyframeNames = new Map<string, string>(); // authored → emitted keyframe identifier
      let keyframeNodes: CssKeyframesNode[] = []; // every `@keyframes`, by emitted name, for the components files
      if (animation) {
        const props = propsOf(animation);
        const pathToVar = buildAnimationPathToVar(props, varName);
        Object.assign(globalPathToVar, pathToVar);
        const variableNodes = deriveAnimationVariableNodes(props, { varName, media, modes });

        const keyframes = animation.keyframes ?? {};
        // Theme-prefixed (`dt-spin`) so two themes' keyframes on one page don't collide.
        for (const name of Object.keys(keyframes)) {
          keyframeNames.set(name, `${namer.naming.classToken}-${sanitizeIdentifierSegment(name)}`);
        }
        keyframeNodes = lowerKeyframes(keyframes, globalPathToVar, keyframeNames);

        const recipeNodes: CssNode[] = [...keyframeNodes];
        const selectors: Record<string, Record<string, string>> = {};
        for (const [group, ruleSetGroup] of Object.entries(animation.ruleSets ?? {})) {
          const { nodes, variants } = lowerAnimationRecipeGroup(ruleSetGroup, {
            media,
            selectorBuilder: variant => `.${namer.className("recipe", "animation", group, variant)}`,
            pathToVar: globalPathToVar,
            keyframeNames,
            containers: ctx.containers,
            modes,
          });
          recipeNodes.push(...nodes);
          selectors[group] = variants;
        }
        lowered.animation = { variableNodes, recipeNodes, selectors };
      }

      // ── Components (composition): no properties/variables — only recipes that reference other
      //    subsystems' recipes (kept as Model `references`) + an own `css` delta on its own class.
      //    The className list = the referenced recipe classes (looked up from the already-lowered
      //    subsystems' selectors, so their `:hover` etc. ride along) + the own delta class. ──
      const componentClasses: Record<string, Record<string, ResolvedComponentClass>> = {};
      const components = model.subsystems.components;
      let isLocalVar = (_name: string): boolean => false;
      if (components) {
        const recipeNodes: CssRuleNode[] = [];
        const selectors: Record<string, Record<string, string>> = {};

        const resolveReferencedClass = (reference: string): string | undefined => {
          const parsed = parseComponentReference(reference);
          if (!parsed) return undefined;
          const selector = lowered[parsed.subsystem]?.selectors[parsed.group]?.[parsed.variant];
          return selector?.replace(/^\./, "");
        };

        // Component-local variables (`vars`) are named like tokens: `components.checkbox.on` → `--dt-components-checkbox-on`.
        for (const ruleSet of Object.values(components.ruleSets ?? {}).flatMap(g => Object.values(g))) {
          for (const key of Object.keys(ruleSet.declarations)) {
            if (key.startsWith("components.")) globalPathToVar[key] = varName(key);
          }
        }
        const localVars = new Set(Object.keys(globalPathToVar).filter(p => p.startsWith("components.")).map(p => globalPathToVar[p]));
        isLocalVar = name => localVars.has(name);

        for (const [group, ruleSetGroup] of Object.entries(components.ruleSets ?? {})) {
          const { nodes, variants } = lowerRecipeGroup(inlineKeyframeRefs(ruleSetGroup, keyframeNames), {
            media,
            selectorBuilder: variant => `.${namer.className("recipe", "components", group, variant)}`,
            crossWithin: within =>
              withinRecipes(components.ruleSets, group, within)?.map(
                ([owner, n]) => `.${namer.className("recipe", "components", owner, n)}`,
              ),
            pathToVar: globalPathToVar,
            containers: ctx.containers,
            modes,
          });
          recipeNodes.push(...nodes);
          selectors[group] = variants;

          componentClasses[group] = {};
          for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
            const ownClass = variants[variant].replace(/^\./, "");
            const referenced = (ruleSet.references ?? [])
              .map(resolveReferencedClass)
              .filter((cls): cls is string => cls !== undefined);
            const classList = [...referenced, ownClass];
            componentClasses[group][variant] = { className: classList.join(" "), classList };
          }
        }

        lowered.components = { variableNodes: [], recipeNodes, selectors };
      }

      // ── Globals (§9): preset `kind:"reset"` layers → `:where(sel){…}`; themed `kind:"globals"`
      //    elements → bare `sel{…}` + `sel:state` + `sel.<variant>`. No properties/variables.
      //    Lowered LAST (globalPathToVar now holds every subsystem's tokens) so its themed refs
      //    resolve against them, then HOISTED ahead of all recipes in collectNodes. ──
      const globals = model.subsystems.globals;
      if (globals) {
        const globalsGroups = Object.fromEntries(
          Object.entries(globals.ruleSets ?? {}).map(([key, group]) => [key, inlineKeyframeRefs(group, keyframeNames)]),
        );
        const recipeNodes = lowerGlobalsGroups(globalsGroups, globalPathToVar, media, ctx.containers, modes);
        lowered.globals = { variableNodes: [], recipeNodes, selectors: {} };
      }

      // ── Utility classes (§28): one class per token and family, generated in core. Lowered last, so
      //    their refs resolve against every subsystem's variables; written last, so they follow the
      //    components in the cascade. ──
      //    Named through the `utility` kind (short names); a build's `content` scan drops unused ones.
      const utilities = model.subsystems.utilities;
      if (utilities) {
        const recipeNodes: CssRuleNode[] = [];
        const selectors: Record<string, Record<string, string>> = {};
        for (const [group, ruleSetGroup] of Object.entries(utilities.ruleSets ?? {})) {
          const nameOf = (variant: string): string =>
            namer.className("utility", "utilities", group, variant, ruleSetGroup[variant]?.utility);
          const kept = Object.fromEntries(
            Object.entries(ruleSetGroup).filter(([variant]) => !ctx.keepClass || ctx.keepClass(nameOf(variant))),
          );
          if (!Object.keys(kept).length) continue;
          const { nodes, variants } = lowerRecipeGroup(kept, {
            media,
            selectorBuilder: variant => `.${nameOf(variant)}`,
            pathToVar: globalPathToVar,
            containers: ctx.containers,
            modes,
            // §32 — `group-*` / `peer-*` read the state of `.<prefix>-group` / `.<prefix>-peer`.
            markerClass: marker => `${naming.classToken}-${marker}`,
          });
          for (const node of nodes) if (node.kind === "rule" && node.media) node.shareMedia = true;
          recipeNodes.push(...(nodes as CssRuleNode[]));
          selectors[group] = variants;
        }
        lowered.utilities = { variableNodes: [], recipeNodes, selectors };
      }

      // ── Container context (§10.5): the `.dt-cq-<name>` utility classes that establish each named
      //    containment context. Named via the §7B `kind:"container"` namer (default
      //    `<classToken>-cq-<name>`); the `@container` rules that respond to them are lowered inline
      //    on each recipe (via ctx.containers). The same `containerClass` fn feeds `theme.classes`. ──
      const containerClass = (name: string): string =>
        namer.className("container", "containers", "context", name);
      const containerContextNodes = deriveContainerContextNodes(model.containers, containerClass);

      // ── Aggregate node collection (reset first, then container-context classes, then variables +
      //    recipes per subsystem, in Model order). Reset's specificity-0 `:where()` rules lead so they
      //    never fight recipe classes. ──
      // A var declared on `:root` from another var is fixed there: re-declare it under every mode
      // block that re-values what it points at, so it follows the mode on a subtree.
      followModes(Object.values(lowered).map(sub => sub.variableNodes), nestingRank(model.modeNesting, modes));
      // A component item that fixes modes joins those modes' blocks: `[data-size="sm"], .…-header`
      // gives it (and its subtree) exactly what the attribute would, dependents and breakpoints included.
      const joins = new Map<string, string[]>();
      for (const [group, ruleSetGroup] of Object.entries(model.subsystems.components?.ruleSets ?? {})) {
        for (const [item, ruleSet] of Object.entries(ruleSetGroup)) {
          for (const [mode, value] of Object.entries(ruleSet.fixedModes ?? {})) {
            const attr = `[${modeAttribute(mode, modes)}="${value}"]`;
            joins.set(attr, [...(joins.get(attr) ?? []), `.${namer.className("recipe", "components", group, item)}`]);
          }
        }
      }
      for (const sub of Object.values(lowered)) {
        for (const node of sub.variableNodes) {
          const extra = joins.get(node.selector);
          if (extra) node.selector = [node.selector, ...extra].join(", ");
        }
      }

      const collectNodes = (): CssNode[] => {
        const nodes: CssNode[] = [];
        if (lowered.globals) nodes.push(...lowered.globals.recipeNodes);
        nodes.push(...containerContextNodes);
        for (const key of Object.keys(model.subsystems)) {
          if (key === "globals") continue;
          const sub = lowered[key];
          if (!sub) continue;
          nodes.push(...sub.variableNodes, ...sub.recipeNodes);
        }
        // §33 — with the blanket `reducedMotion` rule (`* { … !important }`), a recipe's or utility's own
        // `motion-reduce` declarations are `!important` too, so its calmer form wins over the blanket one.
        // §35 — marked whenever the option is on, a scoped child too (it leaves the block to its parent), so
        // its rules match the parent's and the scoped diff drops the unchanged ones.
        if (options.reducedMotion) {
          for (const node of nodes) {
            if (node.kind !== "rule" || !node.media?.includes("(prefers-reduced-motion: reduce)")) continue;
            for (const decl of node.declarations) {
              if (typeof decl.value === "string" && !decl.value.endsWith("!important")) decl.value = `${decl.value} !important`;
              else if (typeof decl.value === "number") decl.value = `${decl.value} !important`;
            }
          }
        }
        enrichDeclarationsWithRefs(nodes);
        return scope ? scopedNodes(nodes) : nodes;
      };

      // ── §30 scoped child theme (ADR 0005): this theme written under a selector. A delta keeps the
      //    variables that differ from the parent plus every variable that reads them (an alias resolves
      //    where it's declared, so a dependent declared on `:root` must be declared again under the
      //    scope), and the rules that differ. `isolate` keeps everything. Globals stay with the parent;
      //    keyframe names are global, so a delta leaves them to the parent too. ──
      const scope = ctx.scope;
      if (scope && inline) {
        throw new Error("css adapter: a scoped child theme re-declares variables under its selector, so it can't be combined with `inline`.");
      }
      let scopedCache: CssNode[] | undefined;
      const scopedNodes = (nodes: CssNode[]): CssNode[] => {
        if (scopedCache) return scopedCache;
        const S = scope!.selector;
        const keyOf = (node: CssNode): string => node.kind === "keyframes" ? `@keyframes ${node.name}` : `${node.media ?? ""}\u0000${node.selector}`;
        // The parent's variables per block (several subsystems write a `:root` block, so they merge),
        // and its rules per block and occurrence.
        let parentVars: Map<string, Record<string, unknown>> | undefined;
        let parentRules: Map<string, CssRuleNode> | undefined;
        const occurrence = new Map<string, number>();
        const ruleKey = (node: CssRuleNode, seen: Map<string, number>): string => {
          const key = keyOf(node);
          const n = seen.get(key) ?? 0;
          seen.set(key, n + 1);
          return `${key}\u0000${n}`;
        };
        if (!scope!.isolate) {
          const parentBound = spec.bind(scope!.parent.model, scope!.parent.ctx);
          const parentNodes = (parentBound.extend?.({}) as { nodes?: CssNode[] } | undefined)?.nodes ?? [];
          parentVars = new Map();
          parentRules = new Map();
          const seen = new Map<string, number>();
          for (const node of parentNodes) {
            if (node.kind === "variables") parentVars.set(keyOf(node), { ...parentVars.get(keyOf(node)), ...node.variables });
            else if (node.kind === "rule") parentRules.set(ruleKey(node, seen), node);
          }
        }
        const globals = new Set<CssNode>(lowered.globals?.recipeNodes ?? []);
        const utilities = new Set<CssNode>(lowered.utilities?.recipeNodes ?? []);

        // The variables to write: every one that differs from the parent (in any block), then every
        // one whose value reads a variable already kept, until nothing is added.
        const keep = new Set<string>();
        if (parentVars) {
          for (const node of nodes) {
            if (node.kind !== "variables") continue;
            const previous = parentVars.get(keyOf(node)) ?? {};
            for (const [name, value] of Object.entries(node.variables)) {
              if (String(previous[name]) !== String(value)) keep.add(name);
            }
          }
          for (let grew = true; grew;) {
            grew = false;
            for (const node of nodes) {
              if (node.kind !== "variables") continue;
              for (const [name, value] of Object.entries(node.variables)) {
                if (keep.has(name)) continue;
                const reads = String(value).match(/var\((--[^),\s]+)/g) ?? [];
                if (reads.some(read => keep.has(read.slice(4)))) {
                  keep.add(name);
                  grew = true;
                }
              }
            }
          }
        }

        const sameRule = (a: CssRuleNode, b: CssNode | undefined): boolean =>
          b?.kind === "rule" &&
          JSON.stringify(a.declarations.map(d => [d.property, String(d.value)])) ===
            JSON.stringify(b.declarations.map(d => [d.property, String(d.value)]));

        const out: CssNode[] = [];
        const anchored = new Set<CssNode>();
        for (const node of nodes) {
          if (globals.has(node)) continue;
          if (node.kind === "keyframes") {
            if (scope!.isolate) out.push(node);
            continue;
          }
          if (node.kind === "variables") {
            const variables = scope!.isolate
              ? node.variables
              : Object.fromEntries(Object.entries(node.variables).filter(([name]) => keep.has(name)));
            if (!Object.keys(variables).length) continue;
            const scoped: CssVariablesNode = { ...node, selector: scopeVariableSelector(node.selector, S), variables };
            if (rootAnchored(node.selector)) anchored.add(scoped);
            out.push(scoped);
            continue;
          }
          if (parentRules && sameRule(node, parentRules.get(ruleKey(node, occurrence)))) continue;
          const scoped: CssRuleNode = { ...node, selector: scopeRuleSelector(node.selector, S) };
          if (utilities.has(node)) utilityNodes.add(scoped);
          out.push(scoped);
        }
        // Order: the base blocks, then the root-anchored ones (OS dark), then every other block as the
        // parent writes them, so an explicit mode around the scope beats the OS default on order.
        const rank = (node: CssNode): number =>
          node.kind !== "variables" ? 2 : node.selector === S ? 0 : anchored.has(node) ? 1 : 2;
        scopedCache = out
          .map((node, i) => ({ node, i }))
          .sort((x, y) => rank(x.node) - rank(y.node) || x.i - y.i)
          .map(({ node }) => node);
        return scopedCache;
      };

      // §W9 / §W-motion — full-document post-processing (single emit + runtime `css`): optional cascade
      // `@layer` wrap, then an optional `prefers-reduced-motion` block (outside the layer). Both off →
      // byte-identical.
      // A scoped child leaves the reduce block to its parent's stylesheet.
      const reducedMotion = Boolean(options.reducedMotion) && !ctx.scope;
      const REDUCED_MOTION_BLOCK = reducedMotionBlock(
        reducedMotionSelector(options.reducedMotion === "scoped", namer.naming.classToken),
      );
      // §28 Q1: with utility classes, a layer splits in two — everything else in `<layer>.components`,
      // the utilities in `<layer>.utilities` — so a utility follows any component rule in the cascade
      // (a rule written straight in `<layer>` would beat every sublayer). Each file states the order.
      const utilityNodes = new Set<CssNode>(lowered.utilities?.recipeNodes ?? []);
      const isUtility = (node: CssNode): boolean => utilityNodes.has(node);
      // §30 — globals (the element rules and resets) get a sub-layer of their own, `<layer>.base`,
      // declared first, so an app can drop or beat them without touching the components.
      const globalsNodes = new Set<CssNode>(lowered.globals?.recipeNodes ?? []);
      const isBase = (node: CssNode): boolean => globalsNodes.has(node);
      const isTheme = (node: CssNode): boolean => !isUtility(node) && !isBase(node);
      const hasBase = [...globalsNodes].some(node => node.kind === "rule" || node.kind === "keyframes");
      const subLayers = layerName && (utilityNodes.size || hasBase)
        ? { base: `${layerName}.base`, theme: `${layerName}.components`, utilities: `${layerName}.utilities` }
        : undefined;
      type LayerPart = "base" | "theme" | "utilities";
      const wrapLayer = (css: string, name: string): string => {
        const body = css
          .trimEnd()
          .split("\n")
          .map(line => (line ? `  ${line}` : line))
          .join("\n");
        return `@layer ${name} {\n${body}\n}\n`;
      };
      const subLayerOrder = (): string | undefined => {
        if (!subLayers) return undefined;
        const names = [hasBase && subLayers.base, subLayers.theme, utilityNodes.size && subLayers.utilities].filter(Boolean);
        return `@layer ${names.join(", ")};`;
      };
      const layerHead = (): string => [layerStatement, subLayerOrder()].filter(Boolean).join("\n\n");
      // One file's layer wrap (+ the order statements first). An empty file stays empty.
      const layerFile = (css: string, part: LayerPart = "theme"): string => {
        if (!layerName || !css) return css;
        const wrapped = wrapLayer(css, subLayers ? subLayers[part] : layerName);
        const head = layerHead();
        return head ? `${head}\n\n${wrapped}` : wrapped;
      };
      // A file holding several parts: the globals, the theme's rules, then the utilities (each in its sublayer).
      const layerDoc = (themeCss: string, utilitiesCss: string, baseCss = ""): string => {
        if (!layerName) return [baseCss, themeCss, utilitiesCss].filter(Boolean).join("\n\n");
        if (!subLayers) return layerFile(themeCss);
        const parts = [
          baseCss && wrapLayer(baseCss, subLayers.base),
          themeCss && wrapLayer(themeCss, subLayers.theme),
          utilitiesCss && wrapLayer(utilitiesCss, subLayers.utilities),
        ].filter(Boolean);
        return parts.length ? `${layerHead()}\n\n${parts.join("\n")}` : "";
      };
      // The reduce block sits outside the layer, so its `!important` behaves predictably.
      const withReducedMotion = (css: string): string =>
        reducedMotion ? `${css.trimEnd()}${css.trim() ? "\n\n" : ""}${REDUCED_MOTION_BLOCK}` : css;
      // §30 — the forced-colors block for the given rules, outside the layer. Rules with one fix share a
      // selector list. Globals, utilities and rules under a media query are left alone.
      const forcedColors = options.forcedColors ?? false;
      // A declaration's literal, for the check: its resolved value, else its `var()`s read off the base values.
      let baseValues: Map<string, string> | undefined;
      const literalOf = (decl: CssDeclaration): string => {
        if (decl.resolved !== undefined) return String(decl.resolved);
        baseValues ??= buildVariableValueMap(Object.values(lowered).flatMap(sub => sub?.variableNodes ?? []));
        return String(decl.value).replace(/var\((--[^),\s]+)\)/g, (match, name: string) => baseValues!.get(name) ?? match);
      };
      const forcedColorsBlock = (nodes: readonly CssNode[]): string => {
        const bySerialized = new Map<string, string[]>();
        for (const node of nodes) {
          if (node.kind !== "rule" || node.media || isUtility(node) || globalsNodes.has(node)) continue;
          const fix = forcedColorsFix(node.selector, node.declarations.map(d => ({ property: d.property, value: d.value, resolved: literalOf(d) })));
          if (!fix.length) continue;
          const body = fix.map(d => `    ${d.property}: ${d.value};`).join("\n");
          const selectors = bySerialized.get(body) ?? [];
          if (!selectors.includes(node.selector)) selectors.push(node.selector);
          bySerialized.set(body, selectors);
        }
        if (!bySerialized.size) return "";
        // Edges first, focus rings last, so a focused part that also matches an edge rule shows its ring.
        const groups = [...bySerialized];
        const ordered = [...groups.filter(([, s]) => !isForcedColorsFocus(s[0])), ...groups.filter(([, s]) => isForcedColorsFocus(s[0]))];
        const rules = ordered.map(([body, selectors]) => `  ${selectors.join(",\n  ")} {\n${body}\n  }`);
        return `@media ${FORCED_COLORS_QUERY} {\n${rules.join("\n\n")}\n}\n`;
      };
      const withForcedColors = (css: string, nodes: readonly CssNode[]): string => {
        const block = forcedColors ? forcedColorsBlock(nodes) : "";
        return block ? `${css.trimEnd()}${css.trim() ? "\n\n" : ""}${block}` : css;
      };

      // ── Delivery-mode CSS rendering (default / inline) ──
      // §32 — `shareVariantBase`: component variants' common base declarations, once per run.
      const shareVariantBase = options.shareVariantBase === true;
      const componentGroupOf = (): ((selector: string) => string | undefined) => {
        const bySelector = new Map<string, string>();
        for (const [group, variants] of Object.entries(lowered.components?.selectors ?? {})) {
          for (const selector of Object.values(variants)) bySelector.set(selector, group);
        }
        return selector => bySelector.get(selector);
      };
      const shared = (nodes: CssNode[]): CssNode[] => (shareVariantBase ? shareVariantBases(nodes, componentGroupOf()) : nodes);
      const renderCss = (all: CssNode[], keep: (node: CssNode) => boolean = () => true): string => {
        const nodes = shared(all.filter(keep));
        if (!inline) return renderToCssString(nodes);
        // Bake resolved values into rule + keyframe declarations; drop the variable blocks. Resolve
        // EACH `var(--…)` within a value (not just the first) so a composed shorthand — e.g. the
        // animation `duration easing name` — bakes every part; single-var declarations are unchanged.
        const varMap = buildVariableValueMap(all);
        const bake = (decl: CssDeclaration): CssDeclaration => {
          if (typeof decl.value !== "string") return { property: decl.property, value: decl.value };
          const value = decl.value.replace(/var\((--[^)]+)\)/g, (whole, name: string) => {
            const resolved = varMap.get(name);
            return resolved !== undefined ? String(resolved) : whole;
          });
          return { property: decl.property, value };
        };
        const inlined: CssNode[] = [];
        for (const n of nodes) {
          if (n.kind === "rule") {
            inlined.push({ ...n, declarations: n.declarations.map(bake) });
          } else if (n.kind === "keyframes") {
            inlined.push({ ...n, steps: n.steps.map(s => ({ stop: s.stop, declarations: s.declarations.map(bake) })) });
          }
        }
        return renderToCssString(inlined);
      };
      // The whole document: the theme, then the utilities; layered, then the reduced-motion block.
      const renderDoc = (nodes: CssNode[]): string =>
        withReducedMotion(withForcedColors(layerDoc(renderCss(nodes, isTheme), renderCss(nodes, isUtility), renderCss(nodes, isBase)), nodes));

      // ── classes: subsystem → group → variant → className. Recipe subsystems map to the plain
      //    class string; the composition subsystem maps to `{ className, classList }` (referenced
      //    recipe classes + own delta), matching the OLD ResolvedComponentClass shape. ──
      const collectClasses = (): Record<string, Record<string, Record<string, unknown>>> => {
        const out: Record<string, Record<string, Record<string, unknown>>> = {};
        for (const [key, sub] of Object.entries(lowered)) {
          if (key === "globals") continue; // globals targets raw selectors — no minted classes
          if (key === "components") {
            out[key] = componentClasses;
            continue;
          }
          const groups: Record<string, Record<string, string>> = {};
          for (const [group, variants] of Object.entries(sub.selectors)) {
            groups[group] = Object.fromEntries(
              Object.entries(variants).map(([variant, selector]) => [variant, selector.replace(/^\./, "")]),
            );
          }
          out[key] = groups;
        }
        // Container-context utility classes (§10.5): `containers.<name> → ".dt-cq-<name>"` (no leading dot).
        if (model.containers && Object.keys(model.containers).length) {
          const containerGroup: Record<string, string> = {};
          for (const name of Object.keys(model.containers)) {
            containerGroup[name] = containerClass(name);
          }
          out.containers = { context: containerGroup };
        }
        return out;
      };

      const selectorFor = (subsystem: string, group: string, variant: string): string | undefined =>
        lowered[subsystem]?.selectors[group]?.[variant];

      // Class-name accessor mirroring `theme.classes` (single source of truth): the plain recipe
      // class for normal subsystems, and the space-joined composition string (`className`) for
      // `components` and the `containers.context.*` utilities. Returns `undefined` for an
      // unknown subsystem/group/variant address.
      const getClass = (subsystem: string, group: string, variant: string): string | undefined => {
        const leaf = collectClasses()[subsystem]?.[group]?.[variant];
        if (leaf === undefined) return undefined;
        return typeof leaf === "string" ? leaf : (leaf as ResolvedComponentClass).className;
      };

      // Per-recipe delivery: the subsystem's own rules for one variant (base + its state/breakpoint
      // rules — `selectorBelongsToRecipe` keeps `.cls`, `.cls:hover`, `.cls[aria-invalid="true"]`).
      const renderRecipe = (subsystem: string, group: string, variant: string): string => {
        const sub = lowered[subsystem];
        const base = selectorFor(subsystem, group, variant);
        if (!sub || !base) return "";
        const nodes = sub.recipeNodes.filter(
          (n): n is CssRuleNode => n.kind === "rule" && selectorBelongsToRecipe(n.selector, base),
        );
        return renderCss(nodes);
      };

      // §33 — `minify`: every CSS string this adapter hands out.
      const min = (css: string): string => (options.minify ? minifyCss(css) : css);
      const withMinify = <T extends { emit?: (...args: never[]) => { files: Record<string, string> } }>(bound: T): T => {
        if (!options.minify || !bound.emit) return bound;
        const emit = bound.emit;
        return {
          ...bound,
          emit: (...args: never[]) => {
            const out = emit(...args);
            return { ...out, files: Object.fromEntries(Object.entries(out.files).map(([name, text]) => [name, name.endsWith(".css") ? minifyCss(text) : text])) };
          },
        };
      };

      return withMinify({
        colorFormat,
        recipeName(subsystem, group, variant) {
          return (selectorFor(subsystem, group, variant) ?? "").replace(/^\./, "");
        },
        renderRecipe,
        renderVariables(subsystem) {
          return renderToCssString(lowered[subsystem]?.variableNodes ?? []);
        },
        join(parts) {
          return parts.filter(Boolean).join("\n\n");
        },

        // Aggregators overridden so the full document renders through the node IR (delivery-aware).
        renderAllVariables: () => renderVariablesCss(collectNodes()),
        renderAllRecipes: () => renderRulesCss(collectNodes()),
        renderAll: () => renderDoc(collectNodes()),

        // Self-documentation: the REAL class names (composition strings for components) via getClass,
        // plus CSS-specific consumption prose for the emitted guide (llms.txt).
        describeUsage() {
          const recipes: UsageRecipe[] = [];
          for (const [subsystem, sub] of Object.entries(model.subsystems)) {
            for (const [group, ruleSet] of Object.entries(sub.ruleSets ?? {})) {
              for (const variant of Object.keys(ruleSet)) {
                const name = getClass(subsystem, group, variant);
                if (name) recipes.push({ subsystem, group, variant, name });
              }
            }
          }
          return {
            format: "css",
            summary: [
              "Import the stylesheet once, then apply the recipe class names below to your elements.",
              'Example: `import "./theme.css";` then `<button class="<class>">`.',
              "Values are CSS custom properties (`var(--…)`), so runtime theming = override the variables under a selector or `[data-theme]`.",
            ],
            recipes,
            modeAttributeOf: mode => modeAttribute(mode, modes),
          };
        },

        // Human-facing preview (§20): CSS is the one format a browser loads as-is, so this is where
        // the live recipe plates come from. Both answers depend on the PLAN, which is why it's an
        // argument: `split` has a load-order contract (variables first), `subsystem`/`components`
        // name files through a user-supplied function, and `components` emits merged self-contained
        // rules keyed by the recipe's OWN class rather than the composition list every other mode uses.
        describePreview(plan, files): PreviewDescriptor {
          const written = new Set(files);
          const keep = (...names: Array<string | false | undefined>): string[] =>
            names.filter((n): n is string => typeof n === "string" && written.has(n));

          // `components` emits ONLY the components subsystem, so every other subsystem's recipes have
          // no CSS in this output — listing them as renderable would be a lie.
          const renderable = (r: UsageRecipe): boolean =>
            plan.type !== "components" || r.subsystem === "components";

          const markup = (r: UsageRecipe) => {
            if (!renderable(r)) return undefined;
            // components mode: the merged rule targets the own class; every other mode wants the full
            // composition list `getClass` returns.
            const name =
              plan.type === "components"
                ? (selectorFor(r.subsystem, r.group, r.variant) ?? "").replace(/^\./, "")
                : getClass(r.subsystem, r.group, r.variant);
            return name ? { attrs: { class: name } } : undefined;
          };

          const ruleSetOf = (r: UsageRecipe) =>
            model.subsystems[r.subsystem]?.ruleSets?.[r.group]?.[r.variant];

          /** The states this rule-set actually declares, in the adapter's canonical order. */
          const states = (r: UsageRecipe): string[] => {
            if (!renderable(r)) return [];
            const declared = new Set(
              (ruleSetOf(r)?.overrides ?? [])
                .map(o => o.state)
                .filter((s): s is string => typeof s === "string"),
            );
            return CSS_KNOWN_STATES.filter(s => declared.has(s));
          };

          // A pseudo-class can't be switched on from markup, so a specimen sheet can never show
          // `:hover` at rest. The fix is a parallel rule keyed on a plain class: same declarations,
          // pinnable selector. These rules exist ONLY for the preview and are inlined into the page,
          // never added to the emitted stylesheet a consumer ships.
          const PIN_PREFIX = "rfp-s-";
          const PIN_SUFFIXES = Object.entries(CSS_STATE_SELECTORS).sort((a, b) => b[1].length - a[1].length);
          const PSEUDO_TAILS = Object.values(CSS_PSEUDO_SELECTORS).flat().sort((a, b) => b.length - a.length);
          // `aria-current=page` → `rfp-s-aria-current-page`: a state name may carry `=`, a class can't.
          const pinClassOf = (state: string): string => `${PIN_PREFIX}${state.replace(/[^a-zA-Z0-9-]/g, "-")}`;
          const statePinClass = (state: string): string | undefined =>
            CSS_STATE_SELECTORS[state] ? pinClassOf(state) : undefined;

          const buildStatePinCss = (): string => {
            collectNodes(); // enrich once; recipeNodes are mutated in place
            const pinned: CssRuleNode[] = [];
            for (const sub of Object.values(lowered)) {
              for (const node of sub?.recipeNodes ?? []) {
                if (node.kind !== "rule") continue;
                // Only a rule's OWN state is pinnable: the suffix ends the selector. `has` and `within`
                // rules (`:has(:checked)`, `.root:hover .label`) are shown at rest only. Longest suffix
                // first, so `:focus-visible` isn't read as `:focus`.
                // A pseudo-element rule (`.x:hover::before`) pins its state too: set the
                // pseudo-element aside, pin, and put it back.
                const tail = PSEUDO_TAILS.find(p => node.selector.endsWith(p)) ?? "";
                const head = node.selector.slice(0, node.selector.length - tail.length);
                for (const [state, suffix] of PIN_SUFFIXES) {
                  if (!head.endsWith(suffix)) continue;
                  pinned.push({
                    ...node,
                    selector: `${head.slice(0, -suffix.length)}.${pinClassOf(state)}${tail}`,
                  });
                  break;
                }
              }
            }
            return pinned.length ? renderToCssString(pinned) : "";
          };

          /**
           * A composed component emits a class LIST: one class per referenced rule-set, then its own
           * delta last. `references` and `classList` are built in the same order, so they zip.
           */
          const composition = (r: UsageRecipe) => {
            const leaf = collectClasses()[r.subsystem]?.[r.group]?.[r.variant];
            if (!leaf || typeof leaf === "string") return undefined;
            const classList = (leaf as ResolvedComponentClass).classList;
            if (!classList || classList.length < 2) return undefined;
            const references = ruleSetOf(r)?.references ?? [];
            return classList.map((className, index) => {
              const parsed = references[index] ? parseComponentReference(references[index]) : undefined;
              return {
                className,
                from: parsed ? `${parsed.subsystem}.${parsed.group}.${parsed.variant}` : undefined,
              };
            });
          };

          const base = {
            markup,
            modeAttribute: modeAttribute(THEME_MODE, modes),
            modeAttributeOf: (mode: string) => modeAttribute(mode, modes),
            // The emitted custom-property name for a token path — the thing a reader actually types.
            tokenName: (path: string): string | undefined => globalPathToVar[path],
            states,
            statePinClass,
            statePinCss: buildStatePinCss(),
            composition,
          } as const;

          switch (plan.type) {
            case "single":
              return { ...base, stylesheets: keep(plan.file) };

            case "split":
              // Load-order contract — the styles file references vars the variables file defines.
              return { ...base, stylesheets: keep(plan.variables, plan.file) };

            case "subsystem": {
              // Every subsystem's variables before any rules, for the same reason. Names come from the
              // plan's `filename` fn but are intersected with what was actually written.
              const subsystems = Object.keys(model.subsystems);
              return {
                ...base,
                stylesheets: [
                  ...keep(...subsystems.map(sub => plan.filename(sub, "variables"))),
                  ...keep(...subsystems.map(sub => plan.filename(sub, "styles"))),
                ],
                groupBy: r => r.subsystem,
              };
            }

            case "components": {
              const componentFile = (r: UsageRecipe): string =>
                plan.filename({ group: r.group, variant: r.variant });
              const variables = plan.variables === false ? [] : keep(plan.variables);
              const componentFiles = files.filter(f => !variables.includes(f));
              return {
                ...base,
                stylesheets: [...variables, ...componentFiles],
                groupBy: r => (renderable(r) ? componentFile(r) : "not emitted in components mode"),
                notes:
                  plan.variables === false && plan.inline === false
                    ? [
                        "This target emits component rules that reference CSS variables but no variables " +
                          "file (`variables: false`), so the preview renders them undefined — supply the " +
                          "variables yourself in the consuming app.",
                      ]
                    : undefined,
              };
            }
          }
        },

        // Surface the CSS-named aggregate outputs on the theme (computed on demand — no stored bag),
        // plus `theme.media` = the plain core descriptor pass-through (an SC adapter would wrap it).
        extend() {
          return {
            media,
            // Per-recipe delivery helper: `theme.renderRecipe(subsystem, group, variant)` → that one
            // recipe's own CSS (base + its state/breakpoint rules). Bound to the model/ctx already.
            renderRecipe: (subsystem: string, group: string, variant: string) => min(renderRecipe(subsystem, group, variant)),
            // Class-name accessor: `theme.getClass(subsystem, group, variant)` → the class string you
            // drop into markup (composition classes joined for `components`). Mirrors `theme.classes`.
            getClass,
            // Token-var accessor: `theme.varName("colors.brand.dark")` → its emitted CSS custom-property
            // name (`--dt-colors-brand-dark`, carrying the configured prefix), or `undefined` for a path
            // that mints no variable. The most useful question a CSS consumer/agent can ask a token path.
            varName: (path: string): string | undefined => globalPathToVar[path],
            get css() {
              return min(renderDoc(collectNodes()));
            },
            get variablesCss() {
              return min(renderVariablesCss(collectNodes()));
            },
            get recipesCss() {
              return min(renderRulesCss(collectNodes()));
            },
            get nodes() {
              return collectNodes();
            },
            get classes() {
              return collectClasses();
            },
          };
        },

        // Self-contained build-time output: the full stylesheet (baked CSS variables + rules) a
        // downstream app links directly. The CSS adapter needs no *theme-specific* runtime helper of
        // its own, so `vendorHelpers` is empty — shared static helpers like `color-math` (the pure
        // `lighten`/`darken`) are vendored by the build layer from their single source (see
        // `src/build/vendor.ts`), not re-embedded here. (Adapters only emit vendorHelpers for helpers
        // whose source is theme-specific, e.g. the SC media module with baked `@media` strings.)
        emit(plan) {
          // `single` (the default when no plan is threaded) → one file, `plan.file` (default
          // theme.css). split / subsystem lower here (9b) by reusing the aggregate renderers over
          // the shared, ref-enriched node set; components lands in 9d–9e and still fails loud.
          const type = plan?.type ?? "single";

          // §W9 — every file gets the same `layer` wrap (blocks with one name merge across files). The
          // `reducedMotion` block goes in the file with the animations (split: the styles file;
          // subsystem: the animation styles file). Per-component files have no such file: fail loud.
          // §30 — a scoped child is one stylesheet (or variables + styles) loaded after the parent's.
          if (scope && (type === "components" || type === "subsystem")) {
            throw new Error(
              `css adapter: a scoped child theme emits single or split, not '${type}' (its rules and variables ` +
                "are written as one delta under the scope selector).",
            );
          }
          if (reducedMotion && type === "components") {
            throw new Error(
              "The `reducedMotion` option isn't supported with the components emit mode (no file holds the " +
                "animations). Add the reduce block in your app, or emit single / split / subsystem.",
            );
          }

          if (type === "single") {
            const file = plan?.type === "single" ? plan.file : "theme.css";
            return { files: { [file]: renderDoc(collectNodes()) } };
          }

          // `inline` bakes resolved values into the rules, leaving NO variables to emit — which
          // contradicts every multi-file mode (each writes a separate variables file/side). Fail
          // loud rather than silently dropping the variables the author asked to split out.
          if (inline && (type === "split" || type === "subsystem")) {
            throw new Error(
              `css adapter: emit mode '${type}' cannot be combined with the global inline option ` +
                `(inline bakes values, leaving no variables file)`,
            );
          }

          if (plan?.type === "split") {
            // Two files under a load-order contract — NO `@import` (that re-joins what we split).
            // The styles file references vars by name and assumes the variables file loads first.
            const nodes = collectNodes();
            const themeRules = renderRulesCss(shared(nodes.filter(isTheme)));
            const utilityRules = renderRulesCss(nodes.filter(isUtility));
            const baseRules = renderRulesCss(nodes.filter(isBase));
            // `utilities` names the utility classes' own file and `base` the globals' own file (§30);
            // without them they join the styles file, each in its sublayer.
            const files: Record<string, string> = {
              [plan.file]: withReducedMotion(withForcedColors(layerDoc(themeRules, plan.utilities ? "" : utilityRules, plan.base ? "" : baseRules), nodes)),
              ...(plan.utilities && utilityRules ? { [plan.utilities]: layerFile(utilityRules, "utilities") } : {}),
              ...(plan.base && baseRules ? { [plan.base]: layerFile(baseRules, "base") } : {}),
            };
            return { files: { ...files, [plan.variables]: layerFile(renderVariablesCss(nodes)) } };
          }

          if (plan?.type === "subsystem") {
            // Per subsystem: its variables → `<sub>.variables.css`, its recipes → `<sub>.css`.
            // Enrich ONCE over the whole set (collectNodes mutates the lowered[key] node objects in
            // place, so cross-subsystem refs survive), then render each subsystem's slice. Skip
            // empties — the components subsystem owns no properties → styles file only.
            collectNodes();
            const files: Record<string, string> = {};
            for (const key of Object.keys(model.subsystems)) {
              const sub = lowered[key];
              if (!sub) continue;
              const variablesCss = renderVariablesCss(sub.variableNodes);
              const stylesCss = renderRulesCss(key === "components" ? shared(sub.recipeNodes) : sub.recipeNodes);
              if (variablesCss) files[plan.filename(key, "variables")] = layerFile(variablesCss);
              const part: LayerPart = key === "utilities" ? "utilities" : key === "globals" ? "base" : "theme";
              if (stylesCss) files[plan.filename(key, "styles")] = withForcedColors(layerFile(stylesCss, part), sub.recipeNodes);
            }
            if (reducedMotion) {
              const motion = plan.filename("animation", "styles");
              files[motion] = withReducedMotion(files[motion] ?? "");
            }
            return { files };
          }

          if (plan?.type === "components") {
            // The flattened/merged export: each component variant is lowered to ONE self-contained
            // rule (its referenced recipes' declarations + own `css` delta, merged in core by
            // `mergeComponentRuleSet`), rendered with baked values — zero `var(`, dependency-free.
            //
            // `inline` is the plan-level control (defaults true). The global adapter `inline` option
            // is irrelevant here — the plan decides.
            const componentRuleSets = model.subsystems.components?.ruleSets ?? {};
            // A keyframe ref (`animationName: ref("animation.keyframes.spin")`) is the keyframe's name,
            // not a variable; each file gets the `@keyframes` it names, once.
            const KEYFRAME_REF = "animation.keyframes.";
            const keyframesByFile: Record<string, Set<string>> = {};
            const mergeWithKeyframes = (group: string, variant: string, filename: string): MergedRuleSet => {
              const swap = (value: unknown): unknown => {
                if (Array.isArray(value)) return value.map(swap);
                if (!value || typeof value !== "object") return value;
                const { ref, ...rest } = value as Record<string, unknown>;
                const name = typeof ref === "string" && ref.startsWith(KEYFRAME_REF) ? keyframeNames.get(ref.slice(KEYFRAME_REF.length)) : undefined;
                if (name !== undefined) {
                  (keyframesByFile[filename] ??= new Set()).add(name);
                  return { ...rest, value: name };
                }
                return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, swap(inner)]));
              };
              return swap(mergeComponentRuleSet(model, group, variant)) as MergedRuleSet;
            };
            const keyframesFor = (filename: string): CssKeyframesNode[] =>
              keyframeNodes.filter(node => keyframesByFile[filename]?.has(node.name));
            // A `within` names other recipes: their selectors, each variant its own.
            const withinOwnersOf = (group: string) => (within: string) =>
              withinRecipes(componentRuleSets, group, within)?.map(([owner, n]) => lowered.components!.selectors[owner][n]);

            // The subsystem variable nodes are the value source for BOTH paths: inline baking resolves
            // each merged `var(--…)` ref to its formatted value (`20px`, `#4dabf7`, …); non-inline
            // sources the tree-shaken variables file from the same map (no re-derived formatting).
            const variableNodes: CssVariablesNode[] = [];
            for (const key of Object.keys(model.subsystems)) {
              const sub = lowered[key];
              if (sub) variableNodes.push(...sub.variableNodes);
            }

            if (plan.inline === false) {
              // ── NON-INLINE (9e): merged rules rendered with `var(--…)` refs (NO enrich/bake) into
              //    the styles file(s) — same filename bundling as inline — plus a tree-shaken variables
              //    file defining ONLY the tokens the exported components reference (union of every
              //    variant's `referencedPaths`), so every emitted `var(--…)` resolves. Load-order
              //    contract — NO `@import`. ──
              const filesByName: Record<string, string[]> = {};
              const rulesByName: Record<string, CssNode[]> = {};
              const orderedVarNames: string[] = [];
              const referencedVars = new Set<string>();

              for (const [group, ruleSetGroup] of Object.entries(componentRuleSets)) {
                for (const variant of Object.keys(ruleSetGroup)) {
                  const selector = lowered.components?.selectors[group]?.[variant];
                  if (!selector) continue;
                  const filename = plan.filename({ group, variant });
                  const merged = mergeWithKeyframes(group, variant, filename);

                  const ruleNodes = lowerMergedRuleSet(merged, { selector, media, pathToVar: globalPathToVar, containers: ctx.containers, modes, withinOwners: withinOwnersOf(group) });
                  (filesByName[filename] ??= []).push(renderToCssString(ruleNodes));
                  (rulesByName[filename] ??= []).push(...ruleNodes);

                  // Tree-shake set: referenced token paths → var names, stable first-appearance order.
                  for (const path of merged.referencedPaths) {
                    const varName = globalPathToVar[path];
                    if (varName && !referencedVars.has(varName)) {
                      referencedVars.add(varName);
                      orderedVarNames.push(varName);
                    }
                  }
                }
              }

              // A file's keyframes, after its rules; their variables join the tree-shaken file.
              for (const name of Object.keys(filesByName)) {
                const frames = keyframesFor(name);
                if (!frames.length) continue;
                filesByName[name].push(renderToCssString(frames));
                for (const frame of frames) {
                  for (const step of frame.steps) {
                    for (const decl of step.declarations) {
                      for (const match of String(decl.value).match(/var\(--[^),\s]+/g) ?? []) {
                        const varName = match.slice(4);
                        if (!referencedVars.has(varName)) {
                          referencedVars.add(varName);
                          orderedVarNames.push(varName);
                        }
                      }
                    }
                  }
                }
              }

              const files: Record<string, string> = {};
              for (const [name, parts] of Object.entries(filesByName)) files[name] = withForcedColors(layerFile(parts.join("\n\n")), rulesByName[name] ?? []);

              // The utility classes' own file (§28), its variables joining the tree-shaken file.
              if (plan.utilities && utilityNodes.size) {
                const utilityRules = [...utilityNodes];
                files[plan.utilities] = layerFile(renderRulesCss(utilityRules), "utilities");
                for (const node of utilityRules) {
                  if (node.kind !== "rule") continue;
                  for (const decl of node.declarations) {
                    for (const match of String(decl.value).match(/var\(--[^),\s]+/g) ?? []) {
                      const varName = match.slice(4);
                      if (!referencedVars.has(varName)) {
                        referencedVars.add(varName);
                        orderedVarNames.push(varName);
                      }
                    }
                  }
                }
              }

              // The globals' own file (§30), their variables joining the tree-shaken file.
              const baseRules = [...globalsNodes].filter(node => node.kind === "rule");
              if (plan.base && baseRules.length) {
                files[plan.base] = layerFile(renderRulesCss(baseRules), "base");
                for (const node of baseRules) {
                  if (node.kind !== "rule") continue;
                  for (const decl of node.declarations) {
                    for (const match of String(decl.value).match(/var\(--[^),\s]+/g) ?? []) {
                      const varName = match.slice(4);
                      if (!referencedVars.has(varName)) {
                        referencedVars.add(varName);
                        orderedVarNames.push(varName);
                      }
                    }
                  }
                }
              }

              // Tree-shaken variables file, unless `variables: false` (consumer supplies the vars).
              // Base `:root` = resolved literal per referenced var (reusing the enrichment value map —
              // built from the non-responsive nodes so base values aren't shadowed by overrides); then
              // any responsive `:root` @media override blocks, filtered to the referenced var names
              // (keeps breakpoint theming). Covered by the §11.5 responsive-overrides emit test
              // (the `responsiveComponents` fixture drives a component → responsive property var).
              if (plan.variables !== false) {
                // Every conditional block (breakpoint `:root`, the light restore, prefers-color-scheme,
                // `[data-theme]`, non-theme modes) keeps the used variables; a value it reads from another
                // variable brings that one along, until every `var()` in the file is defined.
                const conditional = variableNodes.filter(
                  (node): node is Extract<CssNode, { kind: "variables" }> => node.kind === "variables" && !(node.selector === ":root" && !node.media),
                );
                // The base block keeps a reference as written (`--df-colors-tone: var(--df-colors-accent)`),
                // as the single file does, so a mode that changes the target reaches it.
                const written = new Map<string, string>();
                for (const node of variableNodes) {
                  if (node.kind === "variables" && node.selector === ":root" && !node.media) {
                    for (const [name, value] of Object.entries(node.variables)) written.set(name, String(value));
                  }
                }
                const base = { kind: "variables", selector: ":root", variables: Object.fromEntries(written) } as Extract<CssNode, { kind: "variables" }>;
                for (let grew = true; grew; ) {
                  grew = false;
                  for (const node of [base, ...conditional]) {
                    for (const [name, value] of Object.entries(node.variables)) {
                      if (!referencedVars.has(name)) continue;
                      const deps = /var\((--[^),\s]+)/g;
                      for (let match = deps.exec(String(value)); match; match = deps.exec(String(value))) {
                        const dep = match[1];
                        if (referencedVars.has(dep)) continue;
                        referencedVars.add(dep);
                        orderedVarNames.push(dep);
                        grew = true;
                      }
                    }
                  }
                }

                // §33 — `light-dark()` values need the `color-scheme` that picks them.
                if (written.has("color-scheme") && !referencedVars.has("color-scheme")) {
                  referencedVars.add("color-scheme");
                  orderedVarNames.unshift("color-scheme");
                }
                const baseValueMap = buildVariableValueMap(variableNodes);
                const baseVars: Record<string, string> = {};
                for (const name of orderedVarNames) {
                  const value = written.get(name) ?? baseValueMap.get(name);
                  if (value !== undefined) baseVars[name] = value;
                }

                const varsNodes: CssNode[] = [{ kind: "variables", selector: ":root", variables: baseVars }];
                for (const node of conditional) {
                  const filtered: Record<string, string> = {};
                  for (const [name, value] of Object.entries(node.variables)) {
                    if (referencedVars.has(name)) filtered[name] = value;
                  }
                  if (Object.keys(filtered).length) {
                    varsNodes.push({ ...node, variables: filtered });
                  }
                }

                const variablesCss = renderVariablesCss(varsNodes);
                if (variablesCss) files[plan.variables] = layerFile(variablesCss);
              }

              return { files };
            }

            // Variants returning the same filename concatenate into that one file — so a per-group
            // `filename` fn bundles (buttons → buttons.css), and `() => "components.css"` collapses all.
            const filesByName: Record<string, string[]> = {};
            const inlinedByName: Record<string, CssNode[]> = {};
            for (const [group, ruleSetGroup] of Object.entries(componentRuleSets)) {
              for (const variant of Object.keys(ruleSetGroup)) {
                const selector = lowered.components?.selectors[group]?.[variant];
                if (!selector) continue;
                const merged = mergeWithKeyframes(group, variant, plan.filename({ group, variant }));

                const ruleNodes = lowerMergedRuleSet(merged, { selector, media, pathToVar: globalPathToVar, containers: ctx.containers, modes, withinOwners: withinOwnersOf(group) });
                // Populate `resolved` on each declaration from the variable map, then bake it.
                enrichDeclarationsWithRefs([...variableNodes, ...ruleNodes]);
                const inlined: CssNode[] = ruleNodes.map(rule => ({
                  ...rule,
                  declarations: rule.declarations.map(decl => {
                    const baked = decl.resolved !== undefined ? decl.resolved : decl.value;
                    // Every merged token ref must resolve to a baked value at this stage. A lingering
                    // `var(` means an unresolved reference — surface it loud rather than emit a file
                    // that silently depends on a variable the `components` mode never writes.
                    // (A component-local variable is set by the component itself, so it stays.)
                    if (typeof baked === "string" && (baked.match(/var\([^)]*/g) ?? []).some(v => !isLocalVar(v.slice(4)))) {
                      throw new Error(
                        `css adapter: emit mode 'components' (inline): '${decl.property}' on ` +
                          `'${selector}' has an unresolved token reference (${baked}) — no baked value`,
                      );
                    }
                    return { property: decl.property, value: baked };
                  }),
                }));

                const filename = plan.filename({ group, variant });
                (filesByName[filename] ??= []).push(renderToCssString(inlined));
                (inlinedByName[filename] ??= []).push(...inlined);
              }
            }

            // A file's keyframes, after its rules, with their values baked like the rules'.
            for (const name of Object.keys(filesByName)) {
              const frames = keyframesFor(name);
              if (!frames.length) continue;
              const baked = frames.map(frame => ({ ...frame, steps: frame.steps.map(step => ({ ...step, declarations: step.declarations.map(decl => ({ ...decl })) })) }));
              enrichDeclarationsWithRefs([...variableNodes, ...baked]);
              filesByName[name].push(
                renderToCssString(baked.map(frame => ({
                  ...frame,
                  steps: frame.steps.map(step => ({ stop: step.stop, declarations: step.declarations.map(decl => ({ property: decl.property, value: decl.resolved ?? decl.value })) })),
                }))),
              );
            }

            const files: Record<string, string> = {};
            for (const [name, parts] of Object.entries(filesByName)) files[name] = withForcedColors(layerFile(parts.join("\n\n")), inlinedByName[name] ?? []);
            // The utility classes' own file (§28), values baked like the components'.
            if (plan.utilities && utilityNodes.size) {
              const baked = [...utilityNodes].filter((n): n is CssRuleNode => n.kind === "rule").map(n => ({ ...n, declarations: n.declarations.map(d => ({ ...d })) }));
              enrichDeclarationsWithRefs([...variableNodes, ...baked]);
              const rules = baked.map(n => ({ ...n, declarations: n.declarations.map(d => ({ property: d.property, value: d.resolved ?? d.value })) }));
              files[plan.utilities] = layerFile(renderToCssString(rules), "utilities");
            }
            // The globals' own file (§30), values baked like the components'.
            const baseRules = [...globalsNodes].filter((n): n is CssRuleNode => n.kind === "rule");
            if (plan.base && baseRules.length) {
              const baked = baseRules.map(n => ({ ...n, declarations: n.declarations.map(d => ({ ...d })) }));
              enrichDeclarationsWithRefs([...variableNodes, ...baked]);
              const rules = baked.map(n => ({ ...n, declarations: n.declarations.map(d => ({ property: d.property, value: d.resolved ?? d.value })) }));
              files[plan.base] = layerFile(renderToCssString(rules), "base");
            }
            return { files };
          }

          throw new Error(`css adapter: emit mode '${type}' not yet implemented`);
        },
      });
    },
  };

  return defineAdapter<string, CssThemeExtension>(spec);
};
