/**
 * Uniform text-adapter naming (§17) — a single adapter-wide `prefix` (+ optional `classPrefix`
 * defaulting to it) drives every CSS variable and class name. Shared by the CSS and SC adapters so
 * the two text formats emit the SAME names from a token path — no per-subsystem infixes, no
 * per-subsystem defaults, single-dash separators. Lives at the adapters root (like `length.ts`) so
 * neither adapter depends on its sibling.
 *
 *   variable: `varNameFromPath(token, "colors.primary.dark")` → `--<token>-colors-primary-dark`
 *   class:    `recipeClassName(naming, "colors", "solid", "primary")` → `<classToken>-colors-solid-primary`
 */

import { RefractError } from "./core/errors";
import { collectWithin } from "./core/within";
import { orderStateOverrides } from "./core/states";
import type { GradientLayer, RuleSetGroup, RuleSetOverride, ShadowLayer, StructuredValue, ThemeModel, TransitionPart } from "./core/model";

/** Kebab/underscore-safe identifier segment. */
export const sanitizeSegment = (segment: string): string =>
  segment
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9-_]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "")
    .toLowerCase();

/** Resolved naming tokens for one bound theme. */
export type AdapterNaming = {
  /** Leading segment of every CSS variable name (`app` → `--app-colors-primary`). */
  varToken: string;
  /** Leading segment of every class name (`app` → `app-colors-solid-primary`). */
  classToken: string;
};

/** Resolve the adapter-wide tokens: `classPrefix` falls back to `prefix`, both default to `dt`. */
export const resolveNaming = (options: { prefix?: string; classPrefix?: string }): AdapterNaming => {
  const varToken = sanitizeSegment(options.prefix ?? "dt") || "dt";
  const classToken = sanitizeSegment(options.classPrefix ?? options.prefix ?? "dt") || "dt";
  return { varToken, classToken };
};

/** A token path → its CSS variable name: `colors.primary.dark` → `--<token>-colors-primary-dark`. */
export const varNameFromPath = (varToken: string, path: string): string =>
  `--${varToken}-${path.split(".").map(sanitizeSegment).filter(Boolean).join("-")}`;

/**
 * §39 — the group segment of a recipe class, or `undefined` to leave it out. Layout's structural groups
 * name their items by type already (`stacks` → `stack-row`, `grids` → `grid-cards`, `container` →
 * `container-wide`), so the plural group is dropped instead of repeated: `layout-stack-row`, not
 * `layout-stacks-stack-row`.
 */
export const recipeGroupSegment = (subsystem: string, group: string, variant: string): string | undefined => {
  if (subsystem !== "layout") return group;
  const one = group.replace(/s$/, "");
  return variant === one || variant.startsWith(`${one}-`) ? undefined : group;
};

/** The recipe/rule-set identity: `<classToken>-<sub>-<group>-<variant>` (sanitized). */
export const recipeClassName = (
  naming: AdapterNaming,
  subsystem: string,
  group: string,
  variant: string,
): string =>
  [naming.classToken, subsystem, recipeGroupSegment(subsystem, group, variant) ?? "", variant]
    .map(sanitizeSegment)
    .filter(Boolean)
    .join("-");

/** §39 — a layout column-grid class: the grid is `<classToken>-columns`, a child `<classToken>-span-6`. */
export const columnsClassName = (classToken: string, variant: string): string =>
  variant === "grid" ? `${classToken}-columns` : `${classToken}-${sanitizeSegment(variant)}`;

// ---------------------------------------------------------------------------
// §7B — adapter naming-override hook
// ---------------------------------------------------------------------------

/**
 * A token path → its (possibly overridden) CSS variable name. The resolver the CSS + SC lowering
 * thread in place of a raw `varToken`, so a variable's `:root` definition and every `var(--…)`
 * usage funnel through the same (optionally overridden) name.
 */
export type VarNamer = (path: string) => string;

/**
 * Optional per-adapter formatters that swap how class + variable names are generated. Each receives
 * the structured address plus the computed built-in `name` (decorate it or replace it). Shared by
 * the two text adapters (CSS + SC); JSON keys its own way and stays out. The adapter enforces a
 * three-part contract on every result: **deterministic** (a pure fn of the address), **collision-free**
 * (distinct addresses must yield distinct names — a duplicate throws), and a **valid identifier**
 * (the result is run through {@link sanitizeSegment}).
 */
/** What a utility class is made of (§28): its family, its token's name, and the state or breakpoint it adds. */
/** A utility class address; `container` / `size` for a container-size class (§32). */
export type UtilityAddress = { family: string; token: string; state?: string; breakpoint?: string; container?: string; size?: string };

/** The kinds of class a naming override can rename. */
export type ClassKind = "recipe" | "container" | "columns" | "utility";

export type NamingOverrides = {
  /**
   * Remap a recipe class (`kind: "recipe"`), a container-context utility (`kind: "container"`,
   * the `-cq-<name>` class), the layout column grid and its child classes (`kind: "columns"`;
   * `variant` is `"grid"` for `<classToken>-columns`, else the child: `span-6` → `<classToken>-span-6`) or a
   * utility class (`kind: "utility"`, with `address.utility` = its family, token, state, breakpoint).
   * `address.variant` is the recipe variant, or — for a container — its name. Return `defaults.name`
   * to keep the built-in name for the kinds you don't care about.
   */
  className?(
    address: { kind: ClassKind; subsystem: string; group: string; variant: string; utility?: UtilityAddress },
    defaults: { classToken: string; name: string },
  ): string;
  /**
   * Remap a CSS variable, addressed by its dotted token `path` (and its `segments`). The returned
   * name is normalized to a valid custom property (`--` + sanitized body).
   */
  variableName?(
    address: { path: string; segments: string[] },
    defaults: { varToken: string; name: string },
  ): string;
};

/** Normalize an overridden variable name to a valid custom property: `--` + sanitized body. */
const sanitizeVarName = (name: string): string => {
  const body = sanitizeSegment(name.replace(/^-+/, ""));
  if (!body) throw new RefractError("REFRACT_E_NAMING", `naming override: variableName returned an empty/invalid name ("${name}")`);
  return `--${body}`;
};

/** The bound naming surface for one theme: the resolved tokens + the two override-aware namers. */
export interface AdapterNamer {
  readonly naming: AdapterNaming;
  /** A token path → its (possibly overridden) CSS variable name. */
  variableName: VarNamer;
  /** A recipe or container-context class → its (possibly overridden) class name. */
  className(
    kind: ClassKind,
    subsystem: string,
    group: string,
    variant: string,
    utility?: UtilityAddress,
  ): string;
}

/**
 * Bind the resolved {@link AdapterNaming} + optional {@link NamingOverrides} into an {@link AdapterNamer}.
 * Every emitted name is collision-checked on **both** the default and the override path: two distinct
 * addresses (token paths / rule-sets) that resolve to the same output name throw a path-labelled error,
 * so a silent merge — e.g. palettes `"brand accent"` and `"brand-accent"` both sanitizing to
 * `--dt-colors-brand-accent` — fails loud instead. The SAME address re-resolving to the same name is
 * fine (definitions + usages call repeatedly). With no overrides the namer returns the built-in name
 * verbatim (byte-identical); the bookkeeping is checked but never rewrites the name.
 * The container-context class keeps its own `<classToken>-cq-<name>` default, distinct from the recipe formula.
 */
export const createNamer = (naming: AdapterNaming, overrides?: NamingOverrides): AdapterNamer => {
  const varSeen = new Map<string, string>(); // output var name → source path
  const classSeen = new Map<string, string>(); // output class name → source address key
  const hasVarOverride = !!overrides?.variableName;
  const hasClassOverride = !!overrides?.className;

  const trackVar = (name: string, path: string): void => {
    const prev = varSeen.get(name);
    if (prev !== undefined && prev !== path) {
      throw new RefractError(
        "REFRACT_E_NAMING",
        hasVarOverride
          ? `naming override: variable name "${name}" is produced by both "${prev}" and "${path}" — ` +
              `variableName must map distinct token paths to distinct names`
          : `naming collision: token paths "${prev}" and "${path}" both produce the variable name ` +
              `"${name}" — segment sanitization collapses spaces / punctuation to "-", so rename one ` +
              `so their sanitized names differ`,
      );
    }
    varSeen.set(name, path);
  };

  const trackClass = (name: string, key: string): void => {
    const prev = classSeen.get(name);
    if (prev !== undefined && prev !== key) {
      throw new RefractError(
        "REFRACT_E_NAMING",
        hasClassOverride
          ? `naming override: class name "${name}" is produced by both "${prev}" and "${key}" — ` +
              `className must map distinct rule-sets to distinct names`
          : `naming collision: rule-sets "${prev}" and "${key}" both produce the class name "${name}" — ` +
              `segment sanitization collapses spaces / punctuation to "-", so rename one so they differ`,
      );
    }
    classSeen.set(name, key);
  };

  return {
    naming,
    variableName: (path) => {
      const def = varNameFromPath(naming.varToken, path);
      if (!overrides?.variableName) {
        trackVar(def, path);
        return def;
      }
      const raw = overrides.variableName(
        { path, segments: path.split(".") },
        { varToken: naming.varToken, name: def },
      );
      const name = sanitizeVarName(raw);
      trackVar(name, path);
      return name;
    },
    className: (kind, subsystem, group, variant, utility) => {
      const def =
        kind === "container"
          ? `${naming.classToken}-cq-${sanitizeSegment(variant)}`
          : kind === "columns"
            ? columnsClassName(naming.classToken, variant)
            : recipeClassName(naming, subsystem, group, variant);
      const key = `${kind}:${subsystem}.${group}.${variant}`;
      if (!overrides?.className) {
        trackClass(def, key);
        return def;
      }
      const raw = overrides.className(
        utility ? { kind, subsystem, group, variant, utility } : { kind, subsystem, group, variant },
        { classToken: naming.classToken, name: def },
      );
      const name = sanitizeSegment(raw);
      if (!name) {
        throw new RefractError(
          "REFRACT_E_NAMING",
          `naming override: className returned an empty/invalid name for ` +
            `"${kind}:${subsystem}.${group}.${variant}"`,
        );
      }
      trackClass(name, key);
      return name;
    },
  };
};

// Recipe state vocabulary shared by the CSS-family adapters (state names, `has`, canonical order).
export {
  ARIA_STATES,
  STATE_SELECTORS,
  KNOWN_STATES,
  DATA_STATES,
  stateSelector,
  isAllowedState,
  PSEUDO_SELECTORS,
  KNOWN_PSEUDOS,
  PSEUDOS_WITH_CONTENT,
  conditionSuffix,
  conditionSuffixes,
  elementConditionSuffix,
  pseudoSuffixes,
  isStateCondition,
  orderStateOverrides,
  modeAttribute,
  modeSelector,
} from "./core/states";
export type { StateCondition, ModeSelectorOptions } from "./core/states";
// `within`: the recipes a part's condition names, and the `within` rules each recipe carries.
export { withinRecipes } from "./core/within";

/**
 * A structured effects token (§15 shadow / transition, §27 gradient) as CSS text — the text the CSS
 * adapter writes, with each colour token written by `colorOf` (a `var()`, a `$variable`, a literal).
 */
export const composeEffect = (struct: StructuredValue, colorOf: (path: string) => string): string => {
  const first = struct[0] as object | undefined;
  if (!first) return "";
  if ("stops" in first) {
    return (struct as GradientLayer[])
      .map(layer => {
        const at = layer.position ? `at ${layer.position[0]}% ${layer.position[1]}%` : undefined;
        const lead =
          layer.type === "linear"
            ? `${layer.angle ?? 180}deg`
            : layer.type === "radial"
              ? [layer.shape, at].filter(Boolean).join(" ")
              : [layer.angle !== undefined ? `from ${layer.angle}deg` : undefined, at].filter(Boolean).join(" ");
        const stops = layer.stops.map(stop => {
          const color = stop.color === "transparent" ? stop.color : colorOf(stop.color);
          return stop.at !== undefined ? `${color} ${stop.at}%` : color;
        });
        return `${layer.type}-gradient(${[lead, ...stops].filter(Boolean).join(", ")})`;
      })
      .join(", ");
  }
  if ("property" in first) {
    return (struct as TransitionPart[])
      .map(part =>
        [
          part.property,
          // A bare `delay` needs a `duration` slot ahead of it (CSS reads the first time as duration).
          part.duration != null || part.delay != null ? `${part.duration ?? 0}ms` : undefined,
          part.timingFunction,
          part.delay != null ? `${part.delay}ms` : undefined,
        ]
          .filter(Boolean)
          .join(" "),
      )
      .join(", ");
  }
  return (struct as ShadowLayer[])
    .map(layer => {
      const geometry = [layer.offsetX, layer.offsetY, layer.blur, layer.spread];
      const unit = (geometry.find(dim => dim !== undefined && typeof dim !== "number") as { unit: string } | undefined)?.unit ?? "px";
      const len = (dim: ShadowLayer["offsetX"]): string =>
        dim === undefined ? `0${unit}` : typeof dim === "number" ? String(dim) : `${dim.value}${dim.unit}`;
      const parts: string[] = layer.inset ? ["inset"] : [];
      parts.push(len(layer.offsetX), len(layer.offsetY));
      // `spread` is only valid after a `blur` slot.
      if (layer.spread != null) parts.push(len(layer.blur), len(layer.spread));
      else if (layer.blur != null) parts.push(len(layer.blur));
      if (layer.color) parts.push(colorOf(layer.color));
      return parts.join(" ");
    })
    .join(", ");
};

/** The colour tokens a structured effects token reads (a gradient's stops, a shadow's layers). */
export const effectColors = (struct: StructuredValue): string[] =>
  (struct as Array<{ stops?: GradientLayer["stops"]; color?: string }>)
    .flatMap(item => (item.stops ? item.stops.map(stop => stop.color) : [item.color]))
    .filter((color): color is string => !!color && color !== "transparent");

/**
 * A class name as a CSS class selector (`.md-8`). A class may start with a digit in HTML
 * (`class="2xl-6"`) but not in a selector, so a leading digit is escaped (`.\32 xl-6`) and the
 * markup keeps the plain name.
 */
export const classSelector = (name: string): string =>
  `.${name.replace(/^(-?)(\d)/, (_, dash: string, digit: string) => `${dash}\\3${digit} `)}`;

/** `within` rules in writing order: a recipe's own in canonical state order, then those aimed at it (`target`). */
export const orderWithin = (overrides: readonly RuleSetOverride[]): RuleSetOverride[] => [
  ...orderStateOverrides(overrides.filter(o => !o.target)),
  ...orderStateOverrides(overrides.filter(o => o.target)),
];

/** The `within` rules a recipe's own selector carries, in writing order (see {@link orderWithin}). */
export const withinOverridesOf = (group: RuleSetGroup, name: string): RuleSetOverride[] => orderWithin(collectWithin(group, name));
// General modes: parse a mode value (`"size.sm"`; a bare value is the theme mode) and the reserved names.
export { splitMode, modeNameOf, modeValues, THEME_MODE, RESET_MODE_VALUE } from "./core/modes";

// ---------------------------------------------------------------------------
// §30 forced colors — the High Contrast fix one recipe rule needs (shared by every adapter)
// ---------------------------------------------------------------------------

/** One declaration, as an adapter holds it: a kebab-case property, its value, its resolved literal if known. */
export type ForcedColorsInput = { readonly property: string; readonly value: unknown; readonly resolved?: unknown };

/** A declaration of a forced-colors fix. */
export type ForcedColorsDeclaration = { readonly property: string; readonly value: string };

/** The `@media` query a forced-colors block is written under. */
export const FORCED_COLORS_QUERY = "(forced-colors: active)";

const EMPTY_VALUE = /^(none|0|0px|transparent|initial|unset|inherit|revert|revert-layer)$/i;
const BORDER_PROPERTY = /^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-(width|style))?$/;
const PSEUDO_CLASS = /(^|[^:]):[a-z]/i;
const FOCUS = /:focus(-visible|-within)?(?![\w-])/;

const literalOf = (d: ForcedColorsInput): string => String(d.resolved ?? d.value).trim();
const paints = (d: ForcedColorsInput): boolean => !EMPTY_VALUE.test(literalOf(d));
const declares = (decls: readonly ForcedColorsInput[], test: (property: string) => boolean): boolean =>
  decls.some(d => test(d.property) && paints(d));

/** The ring's width: the widest spread over its shadow layers, when they're literal lengths, else 2px. */
const ringWidth = (shadow: ForcedColorsInput): string => {
  // A variable's name isn't a length: `var(--x)` goes, `var(--x, <fallback>)` keeps its fallback.
  const text = literalOf(shadow).replace(/var\(--[\w-]+\)/g, "").replace(/var\(--[\w-]+\s*,\s*/g, "(");
  // Layers: the commas outside parentheses.
  const layers: string[] = [""];
  let depth = 0;
  for (const ch of text) {
    if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) layers.push("");
    else layers[layers.length - 1] += ch;
  }
  let widest: { px: number; text: string } | undefined;
  for (const layer of layers) {
    const lengths = layer.replace(/\binset\b/, "").match(/-?\d*\.?\d+(px|rem|em)?(?![\w(])/g) ?? [];
    const spread = lengths[3];
    if (!spread) continue;
    const unit = spread.match(/[a-z]+$/)?.[0] ?? "px";
    const px = parseFloat(spread) * (unit === "px" ? 1 : 16);
    if (px > 0 && (!widest || px > widest.px)) widest = { px, text: /[a-z]$/.test(spread) ? spread : `${spread}px` };
  }
  return widest?.text ?? "2px";
};

/**
 * Whether a rule's forced-colors fix is a focus fix. Write every focus fix after every edge fix: a focused
 * part may also match an edge rule (`.button:focus-visible` and `.button[aria-pressed="true"]` have the same
 * specificity), and the ring must win.
 */
export const isForcedColorsFocus = (selector: string): boolean => FOCUS.test(selector);

/**
 * The declarations a recipe rule needs under `@media (forced-colors: active)`, where Windows High Contrast
 * drops backgrounds and box-shadows, or `[]`:
 * - a focus rule (`:focus`, `:focus-visible`, `:focus-within`) whose ring is a box-shadow and that sets no
 *   outline gets `outline: <ring width> solid transparent` (High Contrast paints it in the system colour)
 *   and its own `outline-offset` (else `0`), so it doesn't inherit an edge's `-1px`;
 * - any other rule without a pseudo-class that paints a background and sets no border or outline gets
 *   `outline: 1px solid transparent; outline-offset: -1px` — an edge, with no layout shift.
 * State rules other than focus are skipped: their element already got its edge from the base rule.
 */
export const forcedColorsFix = (selector: string, decls: readonly ForcedColorsInput[]): ForcedColorsDeclaration[] => {
  if (declares(decls, p => p === "outline" || p === "outline-style" || p === "outline-width")) return [];
  if (FOCUS.test(selector)) {
    const shadow = decls.find(d => d.property === "box-shadow" && paints(d));
    if (!shadow) return [];
    // The element may also have an edge (`outline-offset: -1px`); the ring keeps the rule's own offset.
    const offset = decls.find(d => d.property === "outline-offset");
    return [
      { property: "outline", value: `${ringWidth(shadow)} solid transparent` },
      { property: "outline-offset", value: offset ? literalOf(offset) : "0" },
    ];
  }
  if (PSEUDO_CLASS.test(selector)) return [];
  if (!declares(decls, p => p === "background" || p === "background-color" || p === "background-image")) return [];
  if (declares(decls, p => BORDER_PROPERTY.test(p))) return [];
  return [
    { property: "outline", value: "1px solid transparent" },
    { property: "outline-offset", value: "-1px" },
  ];
};

/**
 * §33 — `trimComponents`: the Model with only the components (recipe groups, whole) that have a variant
 * whose class `keep` keeps (`nameOf` gives a variant's class). A kept component's `within` rule naming a
 * dropped one (`components:<group>.…`) goes too: that owner is never on the page.
 */
export const trimComponents = (
  model: ThemeModel,
  keep: (name: string) => boolean,
  nameOf: (group: string, variant: string) => string,
): ThemeModel => {
  const components = model.subsystems.components;
  if (!components?.ruleSets) return model;
  const kept = new Set(
    Object.entries(components.ruleSets)
      .filter(([group, variants]) => Object.keys(variants).some(variant => keep(nameOf(group, variant))))
      .map(([group]) => group),
  );
  const ownerKept = (override: RuleSetOverride): boolean => {
    const owner = override.within?.startsWith("components:") ? override.within.slice("components:".length).split(".")[0] : undefined;
    return owner === undefined || kept.has(owner);
  };
  const ruleSets: Record<string, RuleSetGroup> = {};
  for (const group of kept) {
    ruleSets[group] = Object.fromEntries(
      Object.entries(components.ruleSets[group]).map(([variant, ruleSet]) => [variant, { ...ruleSet, overrides: ruleSet.overrides.filter(ownerKept) }]),
    );
  }
  return { ...model, subsystems: { ...model.subsystems, components: { ...components, ruleSets } } };
};

/**
 * §39 — the layout column grid's child rule-sets (`span-6`, `md-6`, `offset-2`) carry bare class names in
 * the Model; an adapter names them like every other class (`<classToken>-span-6`, overridable as
 * `kind: "columns"`): `name` maps a bare child class to its emitted name. Untouched when there's no grid.
 */
/**
 * §41 — a globals element's variants are classes on the element (`a.dt-subtle`, since 0.1.62; `a.subtle`
 * before): `name` maps each variant name to its class. Returns the model with the variants re-keyed.
 */
export const nameGlobalsVariants = (model: ThemeModel, name: (variant: string) => string): ThemeModel => {
  const globals = model.subsystems.globals;
  if (!globals?.ruleSets) return model;
  let changed = false;
  const ruleSets = Object.fromEntries(
    Object.entries(globals.ruleSets).map(([group, items]) => [
      group,
      Object.fromEntries(
        Object.entries(items).map(([item, ruleSet]) => {
          if (ruleSet.kind !== "globals" || !ruleSet.variants || !Object.keys(ruleSet.variants).length) return [item, ruleSet];
          changed = true;
          return [item, { ...ruleSet, variants: Object.fromEntries(Object.entries(ruleSet.variants).map(([v, d]) => [name(v), d])) }];
        }),
      ),
    ]),
  );
  return changed ? { ...model, subsystems: { ...model.subsystems, globals: { ...globals, ruleSets } } } : model;
};

export const nameColumnChildren = (model: ThemeModel, name: (childClass: string) => string): ThemeModel => {
  const layout = model.subsystems.layout;
  const columns = layout?.ruleSets?.columns;
  if (!layout || !columns) return model;
  const named = Object.fromEntries(
    Object.entries(columns).map(([variant, ruleSet]) =>
      ruleSet.child?.class
        ? [variant, { ...ruleSet, child: { ...ruleSet.child, class: name(ruleSet.child.class) } }]
        : [variant, ruleSet],
    ),
  );
  return { ...model, subsystems: { ...model.subsystems, layout: { ...layout, ruleSets: { ...layout.ruleSets, columns: named } } } };
};

