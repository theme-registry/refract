/**
 * Utility classes (§28): one class, one property, one token — generated from the raw theme's
 * `utilities` block once every subsystem's tokens exist, into `model.subsystems.utilities.ruleSets`.
 *
 * - A class is a `kind: "utility"` rule-set. Group = `[<state|breakpoint>-]<family>`, name = the
 *   token's path under its scale (`md`, `accent-hover`); a scale's own base value is `base`.
 * - A state or breakpoint class has no base declarations, only one override (`min-width` queries).
 * - Insertion order is cascade order: every base class, then each state (the adapter's order), then
 *   each breakpoint by ascending width; within each, categories and families in catalogue order.
 */
import { RefractError } from "./errors";
import type { Ref, RuleSet, RuleSetGroup, RuleSetOverride, ThemeModel, UtilityEnv } from "./model";
import { buildTokenMap } from "./model";
import type { ModeRegistry } from "./modes";
import { isAllowedState } from "./states";

/** A family's declarations for one token path, or for one keyword value. */
type Family = {
  readonly name: string;
  readonly properties?: readonly string[];
  /** Token scales the family reads, in priority order (a name the first produced isn't repeated). */
  readonly scales?: readonly string[];
  /** Keyword values: class name → declarations. */
  readonly keywords?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** A CSS function around the token's value (`blur` → `filter: blur(var(…))`). */
  readonly wrap?: Ref["wrap"];
};

/** Every side family of a box property: shorthand, axes, physical sides, logical sides. */
const sided = (property: string, scale: string): Family[] =>
  [
    [property, property],
    [`${property}-x`, `${property}-inline`],
    [`${property}-y`, `${property}-block`],
    ...["top", "right", "bottom", "left"].map(side => [`${property}-${side}`, `${property}-${side}`]),
    [`${property}-start`, `${property}-inline-start`],
    [`${property}-end`, `${property}-inline-end`],
  ].map(([name, css]) => ({ name, properties: [css], scales: [scale] }));

/** Inset families (F3): the shorthand, axes, physical sides and logical sides of `inset`. */
const INSET: ReadonlyArray<[name: string, property: string]> = [
  ["inset", "inset"],
  ["inset-x", "inset-inline"],
  ["inset-y", "inset-block"],
  ["top", "top"],
  ["right", "right"],
  ["bottom", "bottom"],
  ["left", "left"],
  ["inset-start", "inset-inline-start"],
  ["inset-end", "inset-inline-end"],
];

/** `auto` for every family of a list (margins and insets: `m-auto`, `inset-auto`). */
const autoFor = (families: readonly Family[]): Family[] =>
  families.map(f => ({ name: f.name, keywords: { auto: Object.fromEntries((f.properties ?? []).map(p => [p, "auto"])) } }));

const token = (name: string, scale: string, ...properties: string[]): Family => ({
  name,
  scales: [scale],
  properties: properties.length ? properties : [name],
});

const values = (property: string, entries: Record<string, string>): Record<string, Record<string, string>> =>
  Object.fromEntries(Object.entries(entries).map(([name, value]) => [name, { [property]: value }]));

const same = (...names: string[]): Record<string, string> => Object.fromEntries(names.map(n => [n, n]));

const SIZES = ["layout.sizes", "layout.spacing"];
const sizeKeywords = (property: string, screen: string): Record<string, Record<string, string>> =>
  values(property, { full: "100%", screen, auto: "auto", min: "min-content", max: "max-content", fit: "fit-content" });
const FRACTIONS = values("width", { "1-2": "50%", "1-3": "33.333333%", "2-3": "66.666667%", "1-4": "25%", "3-4": "75%" });

/** Category → families, in cascade order. Keyword families are listed separately (opt-in). */
const CATALOGUE: Readonly<Record<string, { families: readonly Family[]; keywords?: readonly Family[] }>> = {
  spacing: {
    families: [
      ...sided("padding", "layout.spacing"),
      ...sided("margin", "layout.spacing"),
      token("gap", "layout.spacing"),
      token("gap-x", "layout.spacing", "column-gap"),
      token("gap-y", "layout.spacing", "row-gap"),
      ...INSET.map(([name, property]) => token(name, "layout.spacing", property)),
    ],
    keywords: autoFor([...sided("margin", "layout.spacing"), ...INSET.map(([name, property]) => token(name, "layout.spacing", property))]),
  },
  colors: {
    families: [
      token("background", "colors", "background-color"),
      token("text", "colors", "color"),
      token("border", "colors", "border-color"),
    ],
  },
  typography: {
    families: [
      token("font-size", "typography.fontSize"),
      token("font-weight", "typography.fontWeight"),
      token("line-height", "typography.lineHeight"),
      token("letter-spacing", "typography.letterSpacing"),
      token("font-family", "typography.fontFamily"),
    ],
    keywords: [
      { name: "text-transform", keywords: values("text-transform", { uppercase: "uppercase", lowercase: "lowercase", capitalize: "capitalize", "normal-case": "none" }) },
      { name: "text-decoration", keywords: values("text-decoration-line", { underline: "underline", overline: "overline", "line-through": "line-through", "no-underline": "none" }) },
      { name: "font-style", keywords: values("font-style", { italic: "italic", "not-italic": "normal" }) },
      { name: "white-space", keywords: values("white-space", same("normal", "nowrap", "pre", "pre-line", "pre-wrap", "break-spaces")) },
    ],
  },
  borders: {
    families: [token("rounded", "borders.radius", "border-radius"), token("border-width", "borders.width")],
  },
  effects: {
    families: [
      token("shadow", "effects.shadow", "box-shadow"),
      token("opacity", "effects.opacity"),
      token("z", "effects.zIndex", "z-index"),
      { ...token("blur", "effects.blur", "filter"), wrap: "blur" },
      { ...token("backdrop-blur", "effects.blur", "backdrop-filter"), wrap: "blur" },
    ],
  },
  motion: {
    families: [
      token("transition", "effects.transitions"),
      token("duration", "animation.duration", "transition-duration"),
      token("ease", "animation.easing", "transition-timing-function"),
      token("delay", "animation.delay", "transition-delay"),
    ],
    keywords: [{ name: "transition", keywords: { none: { transition: "none" } } }],
  },
  sizing: {
    families: ["w:width", "h:height", "min-w:min-width", "max-w:max-width", "min-h:min-height", "max-h:max-height"].map(pair => {
      const [name, property] = pair.split(":");
      return { name, properties: [property], scales: SIZES };
    }),
    keywords: [
      { name: "w", keywords: { ...sizeKeywords("width", "100vw"), ...FRACTIONS } },
      { name: "h", keywords: sizeKeywords("height", "100dvh") },
      { name: "min-w", keywords: sizeKeywords("min-width", "100vw") },
      { name: "max-w", keywords: sizeKeywords("max-width", "100vw") },
      { name: "min-h", keywords: sizeKeywords("min-height", "100dvh") },
      { name: "max-h", keywords: sizeKeywords("max-height", "100dvh") },
    ],
  },
  aspect: { families: [token("aspect", "layout.aspectRatio", "aspect-ratio")] },
  layout: {
    families: [],
    keywords: [
      { name: "display", keywords: { ...values("display", same("block", "inline-block", "inline", "flex", "inline-flex", "grid", "inline-grid", "contents")), hidden: { display: "none" } } },
      { name: "position", keywords: values("position", same("static", "relative", "absolute", "fixed", "sticky")) },
      { name: "overflow", keywords: values("overflow", same("auto", "hidden", "visible", "scroll", "clip")) },
      {
        name: "flex",
        keywords: {
          ...values("flex-direction", { row: "row", col: "column", "row-reverse": "row-reverse", "col-reverse": "column-reverse" }),
          ...values("flex-wrap", same("wrap", "nowrap")),
          ...values("flex", { "1": "1 1 0%", auto: "1 1 auto", none: "none" }),
          grow: { "flex-grow": "1" },
          "shrink-0": { "flex-shrink": "0" },
        },
      },
      { name: "items", keywords: values("align-items", { start: "flex-start", end: "flex-end", center: "center", baseline: "baseline", stretch: "stretch" }) },
      { name: "justify", keywords: values("justify-content", { start: "flex-start", end: "flex-end", center: "center", between: "space-between", around: "space-around", evenly: "space-evenly" }) },
      { name: "self", keywords: values("align-self", { auto: "auto", start: "flex-start", end: "flex-end", center: "center", stretch: "stretch" }) },
      { name: "text-align", keywords: values("text-align", same("start", "end", "left", "center", "right", "justify")) },
      { name: "visibility", keywords: values("visibility", { visible: "visible", invisible: "hidden", collapse: "collapse" }) },
      { name: "object-fit", keywords: values("object-fit", same("contain", "cover", "fill", "none", "scale-down")) },
    ],
  },
  interaction: {
    families: [],
    keywords: [
      { name: "cursor", keywords: values("cursor", same("auto", "default", "pointer", "wait", "text", "move", "not-allowed", "grab", "grabbing")) },
      { name: "pointer-events", keywords: values("pointer-events", same("none", "auto")) },
      { name: "user-select", keywords: values("user-select", same("none", "text", "all", "auto")) },
    ],
  },
};

/** The categories a theme can name in its `utilities` block. */
export const UTILITY_CATEGORIES: readonly string[] = Object.keys(CATALOGUE);

/** One category's options in the raw theme's `utilities` block. */
export type UtilityCategoryOptions = {
  /**
   * The families to generate (default: every family of the category): a list, or a map of family →
   * `true` or its own `include` / `exclude` (token paths or keyword names), narrowing after the
   * category's (`{ background: true, text: { include: ["ink", "muted"] } }`).
   */
  families?: string[] | Record<string, boolean | UtilityFamilyOptions>;
  /** Token paths under the category's scale to keep (`"accent"`, `"violet"`); default: every token. */
  include?: string[];
  /** Token paths under the category's scale to leave out. */
  exclude?: string[];
  /**
   * A class per state (`hover-background-accent`), in the adapter's state order. §32 also: a mode value
   * (`dark`, `tone.danger`), `print` / `motion-reduce` / `motion-safe`, and `group-<state>` / `peer-<state>`.
   */
  states?: string[];
  /** Breakpoint classes (`md-padding-lg`, `min-width`): `true` for every family, or a list of families. */
  breakpoints?: boolean | string[];
  /** §32 — every breakpoint family × every state as one class (`md-hover-background-accent`). */
  stack?: boolean;
  /** §32 — container-size classes (`cq-card-md-flex-row`) from the theme's `containers`: `true` or a list of families. */
  containers?: boolean | string[];
  /** Keyword classes (`w-full`, `w-1-2`) next to the tokens' (`sizing`); `layout` is keywords only. */
  keywords?: boolean;
};

/** One family's own narrowing, in a `families` map. */
export type UtilityFamilyOptions = {
  /** Token paths or keyword names to keep. */
  include?: string[];
  /** Token paths or keyword names to leave out. */
  exclude?: string[];
  /** §32 — this family's states: a part of the category's `states` list. */
  states?: string[];
  /** §32 — whether this family gets breakpoint classes (default: the category's choice). */
  breakpoints?: boolean;
  /** §32 — whether this family gets container-size classes (default: the category's choice). */
  containers?: boolean;
};

/** The raw theme's `utilities` block: category → `true` (every token, no variants) or its options. */
export type UtilitiesRaw = Partial<
  Record<
    "spacing" | "colors" | "typography" | "borders" | "effects" | "motion" | "sizing" | "aspect" | "layout" | "interaction",
    boolean | UtilityCategoryOptions
  >
>;

type CategoryOptions = UtilityCategoryOptions;

const OPTION_KEYS = ["families", "include", "exclude", "states", "breakpoints", "stack", "containers", "keywords"];
const FAMILY_KEYS = ["include", "exclude", "states", "breakpoints", "containers"];

/** §32 — the media conditions a utility state may name. */
const ENVS: readonly UtilityEnv[] = ["print", "motion-reduce", "motion-safe"];

/** §32 — what a `states` entry asks for: an element state, a mode around the element, a media condition, or
 *  a state of a marked parent / earlier sibling. `undefined` for an unknown name. */
type Condition = Pick<RuleSetOverride, "state" | "around" | "env" | "marker">;

/** A state name as a class-name piece: `tone.danger` → `tone-danger`, `aria-current=page` → `aria-current-page`. */
export const utilityStateToken = (state: string): string => state.replace(/[^a-zA-Z0-9-]/g, "-");

/** One family's classes: class name → declarations. */
type Classes = Array<[name: string, declarations: Record<string, Ref>]>;

/**
 * Build the utility rule-sets for a theme, or `undefined` when it declares none. Throws
 * `REFRACT_E_UTILITIES` listing every problem in the block at once.
 */
export function buildUtilities(
  raw: unknown,
  model: ThemeModel,
  allowedStates: ReadonlyArray<string> | undefined,
  modes?: ModeRegistry,
): Record<string, RuleSetGroup> | undefined {
  if (raw === undefined) return undefined;
  const errors: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new RefractError("REFRACT_E_UTILITIES", `utilities: expected an object of categories (${UTILITY_CATEGORIES.join(", ")}).`);
  }

  const tokens = Object.keys(buildTokenMap(model));
  const tokensOf = (scale: string): Array<[name: string, path: string]> => {
    const out: Array<[string, string]> = [];
    for (const path of tokens) {
      if (path === scale) out.push(["base", path]);
      else if (path.startsWith(`${scale}.`)) out.push([path.slice(scale.length + 1).replace(/\./g, "-"), path]);
    }
    // An explicit `base` step wins over the scale's own base value.
    return out.filter(([name, path]) => !(name === "base" && path === scale && out.some(([n, p]) => n === "base" && p !== scale)));
  };

  const breakpoints = Object.entries(model.breakpoints)
    .filter(([, width]) => width > 0)
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name);

  const elementState = (name: string): boolean => (allowedStates ? isAllowedState(name, allowedStates) : !/[.]/.test(name));
  const isMode = (name: string): boolean => {
    const dot = name.indexOf(".");
    if (dot < 0) return (modes?.theme ?? new Set(["dark", "light"])).has(name);
    const [mode, value] = [name.slice(0, dot), name.slice(dot + 1)];
    if (!/^[a-z][a-z0-9-]*$/.test(mode) || !/^[a-z0-9][a-z0-9-]*$/.test(value)) return false;
    return modes?.others ? (modes.others.get(mode)?.has(value) ?? false) : true;
  };
  /** §32 — classify a `states` entry; an element state wins, then a media condition, a marker, a mode. */
  const conditionOf = (name: string): Condition | undefined => {
    // With an adapter's list, a name it knows is an element state first (`open`); without one (JSON),
    // the §32 names come first and anything else is an element state.
    if (allowedStates && elementState(name)) return { state: name };
    if ((ENVS as readonly string[]).includes(name)) return { env: name as UtilityEnv };
    const marker = /^(group|peer)-(.+)$/.exec(name);
    if (marker && elementState(marker[2])) return { marker: marker[1] as "group" | "peer", state: marker[2] };
    if (isMode(name)) return { around: name };
    if (!allowedStates && elementState(name)) return { state: name };
    return undefined;
  };

  const containerSizes = Object.entries(model.containers ?? {}).flatMap(([container, c]) =>
    Object.entries(c.sizes)
      .sort((a, b) => a[1] - b[1])
      .map(([size]) => [container, size] as const),
  );

  type Plan = {
    category: string;
    classes: Array<[family: string, Classes]>;
    states: string[];
    familyStates: Map<string, string[]>;
    breakpoints: Set<string>;
    stack: boolean;
    containers: Set<string>;
  };
  const plans: Plan[] = [];

  for (const [category, value] of Object.entries(raw as Record<string, unknown>)) {
    const entry = CATALOGUE[category];
    const at = `utilities.${category}`;
    if (!entry) {
      errors.push(`${at}: unknown category (known: ${UTILITY_CATEGORIES.join(", ")})`);
      continue;
    }
    if (value === false || value === undefined) continue;
    if (value !== true && (!value || typeof value !== "object" || Array.isArray(value))) {
      errors.push(`${at}: expected true or an object of options (${OPTION_KEYS.join(", ")})`);
      continue;
    }
    const options: CategoryOptions = value === true ? {} : (value as CategoryOptions);
    for (const key of Object.keys(options)) {
      if (!OPTION_KEYS.includes(key)) errors.push(`${at}.${key}: unknown option (known: ${OPTION_KEYS.join(", ")})`);
    }

    // A category without token families (layout) is its keywords.
    const keywordsOn = options.keywords === true || entry.families.length === 0;
    const known = [...entry.families.map(f => f.name), ...(keywordsOn ? (entry.keywords ?? []).map(f => f.name) : [])];
    const knownSet = new Set(known);
    const list = (key: "families" | "include" | "exclude" | "states"): string[] | undefined => {
      const v = options[key];
      if (v === undefined) return undefined;
      if (!Array.isArray(v) || v.some(x => typeof x !== "string")) {
        errors.push(`${at}.${key}: expected a list of names`);
        return [];
      }
      return v;
    };

    // `families`: a list, or a map of family → true | false | { include, exclude } (F1).
    let families: string[] | undefined;
    const own = new Map<string, { include?: string[]; exclude?: string[] }>();
    const familyStates = new Map<string, string[]>();
    const familyFlags = new Map<string, { breakpoints?: boolean; containers?: boolean }>();
    const rawFamilies = options.families;
    if (rawFamilies !== undefined && !Array.isArray(rawFamilies) && rawFamilies && typeof rawFamilies === "object") {
      families = [];
      for (const [name, v] of Object.entries(rawFamilies)) {
        if (v === false) continue;
        families.push(name);
        if (v === true) continue;
        if (!v || typeof v !== "object" || Array.isArray(v)) {
          errors.push(`${at}.families.${name}: expected true, false or { ${FAMILY_KEYS.join(", ")} }`);
          continue;
        }
        const narrowing: { include?: string[]; exclude?: string[] } = {};
        for (const [key, names] of Object.entries(v)) {
          if (!FAMILY_KEYS.includes(key)) errors.push(`${at}.families.${name}.${key}: unknown option (known: ${FAMILY_KEYS.join(", ")})`);
          else if (key === "breakpoints" || key === "containers") {
            if (typeof names !== "boolean") errors.push(`${at}.families.${name}.${key}: expected true or false`);
            else familyFlags.set(name, { ...familyFlags.get(name), [key]: names });
          } else if (!Array.isArray(names) || names.some(x => typeof x !== "string")) errors.push(`${at}.families.${name}.${key}: expected a list of names`);
          else if (key === "states") familyStates.set(name, names);
          else narrowing[key as "include" | "exclude"] = names;
        }
        if (narrowing.include || narrowing.exclude) own.set(name, narrowing);
      }
    } else {
      families = list("families");
    }
    for (const name of families ?? []) {
      if (!knownSet.has(name)) errors.push(`${at}.families: unknown family '${name}' (known: ${[...knownSet].join(", ")})`);
    }
    const chosen = new Set(families ?? known);

    const states = list("states") ?? [];
    for (const state of states) {
      if (!conditionOf(state)) errors.push(`${at}.states: unknown state '${state}' (an element state, a mode value, ${ENVS.join(", ")}, or group-<state> / peer-<state>)`);
    }
    // §32 — a family's own states narrow the category's.
    for (const [name, own] of familyStates) {
      for (const state of own) {
        if (!states.includes(state)) errors.push(`${at}.families.${name}.states: '${state}' isn't in the category's states`);
      }
    }

    let responsive = new Set<string>();
    if (options.breakpoints === true) responsive = new Set(chosen);
    else if (Array.isArray(options.breakpoints)) {
      for (const name of options.breakpoints) {
        if (!chosen.has(name)) errors.push(`${at}.breakpoints: '${name}' isn't a family of this category`);
      }
      responsive = new Set(options.breakpoints.filter(name => chosen.has(name)));
    } else if (options.breakpoints !== undefined && options.breakpoints !== false) {
      errors.push(`${at}.breakpoints: expected true or a list of families`);
    }
    // §32 — per-family switches, after the category's choice.
    for (const [name, flags] of familyFlags) {
      if (flags.breakpoints === true && chosen.has(name)) responsive.add(name);
      if (flags.breakpoints === false) responsive.delete(name);
    }
    if (options.stack !== undefined && typeof options.stack !== "boolean") errors.push(`${at}.stack: expected true or false`);
    let sized = new Set<string>();
    if (options.containers === true) sized = new Set(chosen);
    else if (Array.isArray(options.containers)) {
      for (const name of options.containers) {
        if (!chosen.has(name)) errors.push(`${at}.containers: '${name}' isn't a family of this category`);
      }
      sized = new Set(options.containers.filter(name => chosen.has(name)));
    } else if (options.containers !== undefined && options.containers !== false) {
      errors.push(`${at}.containers: expected true or a list of families`);
    }
    for (const [name, flags] of familyFlags) {
      if (flags.containers === true && chosen.has(name)) sized.add(name);
      if (flags.containers === false) sized.delete(name);
    }
    if (sized.size && !containerSizes.length) errors.push(`${at}.containers: the theme declares no containers`);

    const include = list("include");
    const exclude = list("exclude") ?? [];
    const matches = (rel: string, p: string): boolean => rel === p || rel.startsWith(`${p}.`);
    const keep = (rel: string): boolean =>
      (!include || include.some(p => matches(rel, p))) && !exclude.some(p => matches(rel, p));

    const scales = [...new Set(entry.families.flatMap(f => f.scales ?? []))];
    const relOf = (path: string): string => {
      const scale = scales.find(s => path === s || path.startsWith(`${s}.`)) ?? "";
      return path === scale ? "base" : path.slice(scale.length + 1);
    };
    for (const p of [...(include ?? []), ...exclude]) {
      const found = tokens.some(t => scales.some(s => t === s || t.startsWith(`${s}.`)) && matches(relOf(t), p));
      if (!found) errors.push(`${at}: '${p}' isn't a token under ${scales.join(" / ") || "this category"}`);
    }

    // A family's own include / exclude: a token path under its scales, or one of its keyword names.
    const keywordsOf = (name: string): Record<string, unknown> =>
      keywordsOn ? Object.assign({}, ...(entry.keywords ?? []).filter(k => k.name === name).map(k => k.keywords ?? {})) : {};
    const familyKeep = (name: string, rel: string, keyword: boolean): boolean => {
      const narrowing = own.get(name);
      if (!narrowing) return true;
      const hit = (p: string): boolean => (keyword ? rel === p : matches(rel, p));
      return (!narrowing.include || narrowing.include.some(hit)) && !(narrowing.exclude ?? []).some(hit);
    };
    for (const [name, narrowing] of own) {
      if (!knownSet.has(name)) continue;
      const family = entry.families.find(f => f.name === name);
      const words = keywordsOf(name);
      for (const p of [...(narrowing.include ?? []), ...(narrowing.exclude ?? [])]) {
        const isToken = tokens.some(t => (family?.scales ?? []).some(s => t === s || t.startsWith(`${s}.`)) && matches(relOf(t), p));
        if (!isToken && !(p in words)) errors.push(`${at}.families.${name}: '${p}' isn't a token or keyword of this family`);
      }
    }

    const classes: Array<[string, Classes]> = [];
    for (const family of entry.families) {
      if (!chosen.has(family.name)) continue;
      const out: Classes = [];
      const seen = new Set<string>();
      for (const scale of family.scales ?? []) {
        for (const [name, path] of tokensOf(scale)) {
          if (seen.has(name) || !keep(relOf(path)) || !familyKeep(family.name, relOf(path), false)) continue;
          seen.add(name);
          out.push([name, Object.fromEntries((family.properties ?? []).map(p => [p, (family.wrap ? { ref: path, wrap: family.wrap } : { ref: path }) as Ref]))]);
        }
      }
      for (const [name, decls] of Object.entries(keywordsOf(family.name) as Record<string, Record<string, string>>)) {
        if (seen.has(name) || !familyKeep(family.name, name, true)) continue;
        seen.add(name);
        out.push([name, toRefs(decls)]);
      }
      if (out.length) classes.push([family.name, out]);
    }
    if (keywordsOn) {
      for (const family of entry.keywords ?? []) {
        if (!chosen.has(family.name) || entry.families.some(f => f.name === family.name)) continue;
        const out: Classes = Object.entries(family.keywords ?? {})
          .filter(([name]) => familyKeep(family.name, name, true))
          .map(([name, decls]) => [name, toRefs(decls)]);
        if (out.length) classes.push([family.name, out]);
      }
    }
    plans.push({ category, classes, states, familyStates, breakpoints: responsive, stack: options.stack === true, containers: sized });
  }

  if (errors.length) {
    throw new RefractError(
      "REFRACT_E_UTILITIES",
      `refract: ${errors.length} utilities error(s):\n${errors.map(e => `  - ${e}`).join("\n")}`,
      errors,
    );
  }

  // Catalogue order, whatever order the theme wrote its categories in.
  const sorted = [...plans].sort((a, b) => UTILITY_CATEGORIES.indexOf(a.category) - UTILITY_CATEGORIES.indexOf(b.category));

  const groups: Record<string, RuleSetGroup> = {};
  const add = (group: string, name: string, ruleSet: RuleSet): void => {
    (groups[group] ??= {})[name] = ruleSet;
  };
  for (const plan of sorted) {
    for (const [family, list] of plan.classes) {
      for (const [name, declarations] of list) add(family, name, { kind: "utility", utility: { family, token: name }, declarations, overrides: [] });
    }
  }
  // Element states in the adapter's state order (with no adapter set, the order the theme listed them;
  // data states in listed order at the `data-*` slot), then §32 conditions: modes, media, group, peer.
  const listed = [...new Set(sorted.flatMap(plan => plan.states))];
  const kindOf = (state: string): number => {
    const c = conditionOf(state);
    return c?.around ? 1 : c?.env ? 2 : c?.marker === "group" ? 3 : c?.marker === "peer" ? 4 : 0;
  };
  const elementOrder = allowedStates
    ? allowedStates.flatMap(s => (s === "data-*" ? listed.filter(l => kindOf(l) === 0 && !allowedStates.includes(l)) : listed.includes(s) ? [s] : []))
    : listed.filter(s => kindOf(s) === 0);
  const stateOrder = [...elementOrder, ...[1, 2, 3, 4].flatMap(k => listed.filter(s => kindOf(s) === k))];
  const statesOf = (plan: Plan, family: string): string[] => plan.familyStates.get(family) ?? plan.states;
  for (const state of stateOrder) {
    const condition = conditionOf(state)!;
    for (const plan of sorted) {
      for (const [family, list] of plan.classes) {
        if (!statesOf(plan, family).includes(state)) continue;
        for (const [name, declarations] of list) {
          add(`${utilityStateToken(state)}-${family}`, name, { kind: "utility", utility: { family, token: name, state }, declarations: {}, overrides: [{ ...condition, declarations }] });
        }
      }
    }
  }
  for (const breakpoint of breakpoints) {
    for (const plan of sorted) {
      for (const [family, list] of plan.classes) {
        if (!plan.breakpoints.has(family)) continue;
        for (const [name, declarations] of list) {
          add(`${breakpoint}-${family}`, name, {
            kind: "utility",
            utility: { family, token: name, breakpoint },
            declarations: {},
            overrides: [{ breakpoint, query: "min", declarations }],
          });
        }
      }
    }
  }
  // §32 — stacked: a breakpoint family × each of its states, inside the breakpoint's query, after the
  // breakpoint classes (breakpoint first in the name, as `md:hover:`).
  for (const breakpoint of breakpoints) {
    for (const state of stateOrder) {
      const condition = conditionOf(state)!;
      for (const plan of sorted) {
        if (!plan.stack) continue;
        for (const [family, list] of plan.classes) {
          if (!plan.breakpoints.has(family) || !statesOf(plan, family).includes(state)) continue;
          for (const [name, declarations] of list) {
            add(`${breakpoint}-${utilityStateToken(state)}-${family}`, name, {
              kind: "utility",
              utility: { family, token: name, state, breakpoint },
              declarations: {},
              overrides: [{ ...condition, breakpoint, query: "min", declarations }],
            });
          }
        }
      }
    }
  }
  // §32 — container sizes: per container, smallest size first, against the nearest marked container.
  for (const [container, size] of containerSizes) {
    for (const plan of sorted) {
      for (const [family, list] of plan.classes) {
        if (!plan.containers.has(family)) continue;
        for (const [name, declarations] of list) {
          add(`cq-${container}-${size}-${family}`, name, {
            kind: "utility",
            utility: { family, token: name, container, size },
            declarations: {},
            overrides: [{ container, size, query: "min", declarations }],
          });
        }
      }
    }
  }
  return groups;
}

const toRefs = (decls: Readonly<Record<string, string>>): Record<string, Ref> =>
  Object.fromEntries(Object.entries(decls).map(([property, value]) => [property, { value } as Ref]));
