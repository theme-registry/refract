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
import type { Ref, RuleSet, RuleSetGroup, ThemeModel } from "./model";
import { buildTokenMap } from "./model";

/** A family's declarations for one token path, or for one keyword value. */
type Family = {
  readonly name: string;
  readonly properties?: readonly string[];
  /** Token scales the family reads, in priority order (a name the first produced isn't repeated). */
  readonly scales?: readonly string[];
  /** Keyword values: class name → declarations. */
  readonly keywords?: Readonly<Record<string, Readonly<Record<string, string>>>>;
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
    ],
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
  },
  borders: {
    families: [token("rounded", "borders.radius", "border-radius"), token("border-width", "borders.width")],
  },
  effects: {
    families: [token("shadow", "effects.shadow", "box-shadow"), token("opacity", "effects.opacity"), token("z", "effects.zIndex", "z-index")],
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
      { name: "text-align", keywords: values("text-align", same("left", "center", "right", "justify")) },
    ],
  },
};

/** The categories a theme can name in its `utilities` block. */
export const UTILITY_CATEGORIES: readonly string[] = Object.keys(CATALOGUE);

/** One category's options in the raw theme's `utilities` block. */
export type UtilityCategoryOptions = {
  /** The families to generate (default: every family of the category). */
  families?: string[];
  /** Token paths under the category's scale to keep (`"accent"`, `"violet"`); default: every token. */
  include?: string[];
  /** Token paths under the category's scale to leave out. */
  exclude?: string[];
  /** A class per state (`hover-background-accent`), in the adapter's state order. */
  states?: string[];
  /** Breakpoint classes (`md-padding-lg`, `min-width`): `true` for every family, or a list of families. */
  breakpoints?: boolean | string[];
  /** Keyword classes (`w-full`, `w-1-2`) next to the tokens' (`sizing`); `layout` is keywords only. */
  keywords?: boolean;
};

/** The raw theme's `utilities` block: category → `true` (every token, no variants) or its options. */
export type UtilitiesRaw = Partial<
  Record<"spacing" | "colors" | "typography" | "borders" | "effects" | "sizing" | "aspect" | "layout", boolean | UtilityCategoryOptions>
>;

type CategoryOptions = UtilityCategoryOptions;

const OPTION_KEYS = ["families", "include", "exclude", "states", "breakpoints", "keywords"];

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

  type Plan = { category: string; classes: Array<[family: string, Classes]>; states: string[]; breakpoints: Set<string> };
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

    const families = list("families");
    for (const name of families ?? []) {
      if (!knownSet.has(name)) errors.push(`${at}.families: unknown family '${name}' (known: ${[...knownSet].join(", ")})`);
    }
    const chosen = new Set(families ?? known);

    const states = list("states") ?? [];
    for (const state of states) {
      if (allowedStates && !allowedStates.includes(state)) errors.push(`${at}.states: unknown state '${state}'`);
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

    const classes: Array<[string, Classes]> = [];
    for (const family of entry.families) {
      if (!chosen.has(family.name)) continue;
      const out: Classes = [];
      const seen = new Set<string>();
      for (const scale of family.scales ?? []) {
        for (const [name, path] of tokensOf(scale)) {
          if (seen.has(name) || !keep(relOf(path))) continue;
          seen.add(name);
          out.push([name, Object.fromEntries((family.properties ?? []).map(p => [p, { ref: path } as Ref]))]);
        }
      }
      if (keywordsOn) {
        const words = entry.keywords?.find(k => k.name === family.name)?.keywords ?? {};
        for (const [name, decls] of Object.entries(words)) {
          if (seen.has(name)) continue;
          seen.add(name);
          out.push([name, toRefs(decls)]);
        }
      }
      if (out.length) classes.push([family.name, out]);
    }
    if (keywordsOn) {
      for (const family of entry.keywords ?? []) {
        if (!chosen.has(family.name) || entry.families.some(f => f.name === family.name)) continue;
        classes.push([family.name, Object.entries(family.keywords ?? {}).map(([name, decls]) => [name, toRefs(decls)])]);
      }
    }
    plans.push({ category, classes, states, breakpoints: responsive });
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
  // The adapter's state order; with no adapter set, the order the theme listed them.
  const stateOrder = allowedStates ?? [...new Set(sorted.flatMap(plan => plan.states))];
  for (const state of stateOrder) {
    for (const plan of sorted) {
      if (!plan.states.includes(state)) continue;
      for (const [family, list] of plan.classes) {
        for (const [name, declarations] of list) {
          add(`${state}-${family}`, name, { kind: "utility", utility: { family, token: name, state }, declarations: {}, overrides: [{ state, declarations }] });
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
  return groups;
}

const toRefs = (decls: Readonly<Record<string, string>>): Record<string, Ref> =>
  Object.fromEntries(Object.entries(decls).map(([property, value]) => [property, { value } as Ref]));
