/**
 * General modes — one concept for the built-in `theme` mode (light / dark / custom appearance) and any
 * other mode an author uses (`tone`, `size`, `density`, …). A mode value is written `"<mode>.<value>"`
 * (`"tone.danger"`); a bare value is the theme mode (`"dark"` ≡ `"theme.dark"`).
 *
 *  - On **tokens** (`modes` / `responsive[].mode`), a mode re-values the token for a subtree
 *    (`[data-tone="danger"] { --… }`). A token reacts to one mode only (ADR 0003).
 *  - On **recipes** (`states` / `responsive` entries), a mode adds a delta on the element itself
 *    (`.step[data-size="sm"]`). Recipes take non-theme modes only; a list is a combination.
 *
 * This module is format-neutral: parsing, canonical forms, the registry and the post-build checks.
 * Adapters turn a mode into a selector; core never does.
 */
import { RefractError } from "./errors";
import type { RuleSetOverride, ThemeModel } from "./model/model";

/** The built-in mode: the appearance mode every adapter already binds (`data-theme`, the OS query). */
export const THEME_MODE = "theme";
/** The reserved value that resets a non-theme mode's tokens to their base (`[data-tone="default"]`). */
export const RESET_MODE_VALUE = "default";
/** Theme values when the theme declares no registry. */
export const DEFAULT_THEME_MODES: readonly string[] = ["dark", "light"];

/** A recipe entry's mode condition: one mode value, or a combination (sorted by mode name). */
export type ModeCondition = string | readonly string[];

/**
 * The authored `modes` registry: a list declares the theme values (as before general modes); a map
 * declares every mode it lists (`{ theme: [...], size: ["sm", "lg"] }`). Optional — modes and their
 * values are declared by use; a registry only adds typo checking.
 */
export type ModeRegistryInput = readonly string[] | Readonly<Record<string, readonly string[]>>;

/** The registry key that lists the modes outer → inner (§30); reserved, so no mode can take the name. */
export const NESTING_KEY = "nesting";

/** The normalized registry. `others` absent ⇒ non-theme modes are declared by use. */
export type ModeRegistry = {
  readonly theme: ReadonlySet<string>;
  readonly others?: ReadonlyMap<string, ReadonlySet<string>>;
  /**
   * The modes outer → inner (`nesting: ["theme", "palette", "tone"]`): a later mode is never set
   * around an earlier one, so adapters combine modes only in that order. Absent ⇒ every order.
   */
  readonly nesting?: readonly string[];
};

/** A non-error finding (`theme.warnings`): something that builds but probably isn't what was meant. */
export type RefractWarning = {
  readonly code:
    | "REFRACT_W_MODE_NEAR_DUPLICATE"
    | "REFRACT_W_MODE_ARIA"
    | "REFRACT_W_MODE_OVERLAP"
    | "REFRACT_W_DEPRECATED"
    | "REFRACT_W_UTILITY_UNKNOWN"
    | "REFRACT_W_UNKNOWN_KEY"
    | "REFRACT_W_MODE_SHADE"
    | "REFRACT_W_LITERAL_PATH";
  /** Where: a token (`colors.fill`), a recipe (`components.recipes.step.root`), `modes`, or a scanned file. */
  readonly path: string;
  readonly message: string;
};

/** Split a mode value into its mode name and value. A bare value belongs to the theme mode. */
export const splitMode = (written: string): { mode: string; value: string } => {
  const dot = written.indexOf(".");
  return dot < 0
    ? { mode: THEME_MODE, value: written }
    : { mode: written.slice(0, dot), value: written.slice(dot + 1) };
};

/** The mode name of a mode value (`"tone.danger"` → `"tone"`, `"dark"` → `"theme"`). */
export const modeNameOf = (written: string): string => splitMode(written).mode;

/** The canonical form: theme values bare (`"theme.dark"` → `"dark"`), others `"<mode>.<value>"`. */
export const canonicalMode = (written: string): string => {
  const { mode, value } = splitMode(written);
  return mode === THEME_MODE ? value : `${mode}.${value}`;
};

const byModeName = (a: string, b: string): number => {
  const ma = modeNameOf(a);
  const mb = modeNameOf(b);
  return ma < mb ? -1 : ma > mb ? 1 : a < b ? -1 : a > b ? 1 : 0;
};

/**
 * Canonicalize a recipe entry's authored `mode`: each value canonical, a list sorted by mode name and a
 * one-value list collapsed to a string. A malformed value (not a string or a list of strings) is
 * returned as written, so the post-build check reports it with the others.
 */
export const canonicalModeCondition = (authored: unknown): unknown => {
  if (typeof authored === "string") return canonicalMode(authored);
  if (Array.isArray(authored) && authored.length > 0 && authored.every(v => typeof v === "string")) {
    const list = (authored as string[]).map(canonicalMode).sort(byModeName);
    return list.length === 1 ? list[0] : list;
  }
  return authored;
};

/** The values of a mode condition as a list. */
export const modeValues = (condition: ModeCondition): readonly string[] =>
  typeof condition === "string" ? [condition] : condition;

/** A mode name becomes an attribute (`data-<mode>`): lowercase letters, digits and hyphens. */
const MODE_NAME = /^[a-z][a-z0-9-]*$/;

/** Why a written value can't be a mode value, or `undefined` when its shape is fine. */
const shapeProblem = (mode: string, value: string): string | undefined =>
  mode !== THEME_MODE && !MODE_NAME.test(mode)
    ? `mode name '${mode}' must be lowercase letters, digits and hyphens`
    : !value || value.includes(".")
      ? `bad value '${value}' for mode '${mode}' (no dots: '<mode>.<value>')`
      : value === RESET_MODE_VALUE
        ? `'${RESET_MODE_VALUE}' is reserved (it resets a mode to the base values)`
        : undefined;

/** Normalize the authored `modes` registry; a malformed registry fails right away (it's config). */
export const normalizeModeRegistry = (authored: unknown): ModeRegistry => {
  const values = (mode: string, list: unknown): ReadonlySet<string> => {
    const problem = !Array.isArray(list) || !list.every(v => typeof v === "string")
      ? `'${mode}' needs a list of values`
      : [mode === THEME_MODE ? "" : shapeProblem(mode, "x"), ...list.map(v => shapeProblem(mode, v))].find(Boolean);
    if (problem) throw new RefractError("REFRACT_E_MODE", `\`modes\` registry: ${problem}.`);
    return new Set(list as string[]);
  };
  if (authored === undefined) return { theme: new Set(DEFAULT_THEME_MODES) };
  if (Array.isArray(authored)) return { theme: values(THEME_MODE, authored) };
  if (!authored || typeof authored !== "object") values(THEME_MODE, authored);
  const { theme = DEFAULT_THEME_MODES, [NESTING_KEY]: nesting, ...rest } = authored as Record<string, unknown>;
  // `{ nesting }` alone (or with `theme`) keeps the other modes declared by use.
  const others = nesting !== undefined && !Object.keys(rest).length
    ? undefined
    : new Map(Object.entries(rest).map(([mode, list]) => [mode, values(mode, list)]));
  const registry: ModeRegistry = { theme: values(THEME_MODE, theme), ...(others ? { others } : {}) };
  if (nesting === undefined) return registry;
  const known = others ? [THEME_MODE, ...others.keys()] : undefined;
  const problem = !Array.isArray(nesting) || !nesting.every(m => typeof m === "string")
    ? "`nesting` lists mode names, outer to inner"
    : nesting.map(m =>
        known && !known.includes(m)
          ? `\`nesting\` names '${m}', which isn't a mode here (known: ${known.join(", ")})`
          : m !== THEME_MODE ? shapeProblem(m, "x") : undefined,
      ).find(Boolean) ??
      (new Set(nesting).size !== nesting.length ? "`nesting` names a mode twice" : undefined);
  if (problem) throw new RefractError("REFRACT_E_MODE", `\`modes\` registry: ${problem}.`);
  return { ...registry, nesting: nesting as string[] };
};

/** Why `written` isn't a usable mode value for this registry, or `undefined` when it is. */
const valueProblem = (written: string, registry: ModeRegistry): string | undefined => {
  const { mode, value } = splitMode(written);
  const known = mode === THEME_MODE ? registry.theme : registry.others?.get(mode);
  return (
    shapeProblem(mode, value) ??
    (mode !== THEME_MODE && registry.others && !known
      ? `unknown mode '${mode}' (not in the \`modes\` registry: a registry map lists every mode the theme uses, e.g. \`modes: { theme: [...], ${mode}: [...] }\`)`
      : known && !known.has(value)
        ? `unknown ${mode === THEME_MODE ? "appearance mode" : `value for mode '${mode}':`} '${value}' — declare it in the top-level 'modes' registry (known: ${[...known].join(", ")})`
        : undefined)
  );
};

/** ARIA states an element can be in. A mode named like one is likely a state. */
const ARIA_STATES = new Set("busy checked current disabled expanded grabbed hidden invalid pressed readonly required selected".split(" "));

/** Two names (4+ letters) one insert, delete, substitution or adjacent swap apart — a likely typo. */
const nearlySame = (a: string, b: string): boolean => {
  if (a === b || a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  const tail = (x: string, n: number) => x.slice(i + n);
  return a.length === b.length
    ? tail(a, 1) === tail(b, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && tail(a, 2) === tail(b, 2))
    : a.length > b.length ? tail(a, 1) === tail(b, 0) : tail(a, 0) === tail(b, 1);
};

/** Every pair of a list, once. */
const pairs = <T>(list: readonly T[]): [T, T][] => list.flatMap((a, i) => list.slice(i + 1).map(b => [a, b] as [T, T]));

const RECIPE_CONDITION_KEYS = "state has within pseudo breakpoint query orientation container size target variant".split(" ");
const conditionKey = (o: RuleSetOverride): string =>
  RECIPE_CONDITION_KEYS.map(k => (o as Record<string, unknown>)[k] ?? "").join("|");

/**
 * The post-build mode checks, collect-all: every problem in one `REFRACT_E_VALIDATION`, warnings
 * returned for `theme.warnings`. Walks property `modes` / `responsive` entries and every rule-set
 * override (recipes, globals elements and their variants).
 */
export function collectModeIssues(
  model: ThemeModel,
  registry: ModeRegistry,
): { errors: string[]; warnings: RefractWarning[] } {
  const errors: string[] = [];
  const warnings: RefractWarning[] = [];
  const warn = (code: RefractWarning["code"], path: string, message: string): void => {
    warnings.push({ code, path, message });
  };
  /** Every valid non-theme value in use, by mode, for the near-duplicate and ARIA warnings. */
  const used = new Map<string, Set<string>>();
  /** Check one value; on success record its use and return its mode name. */
  const check = (path: string, written: string): string | undefined => {
    const problem = valueProblem(written, registry);
    if (problem) return void errors.push(`${path}: ${problem}`);
    const { mode, value } = splitMode(written);
    if (mode !== THEME_MODE) used.set(mode, (used.get(mode) ?? new Set()).add(value));
    return mode;
  };

  // Every mode value a token reacts to: an item can only fix one of these.
  const tokenValues = new Set<string>();
  for (const sub of Object.values(model.subsystems)) {
    for (const pm of Object.values(sub.properties ?? {})) {
      for (const { mode } of [...(pm.modes ?? []), ...(pm.responsive ?? [])]) if (typeof mode === "string") tokenValues.add(mode);
    }
  }

  for (const [subKey, sub] of Object.entries(model.subsystems)) {
    // Tokens: one mode value per entry; every entry of a token belongs to one mode (ADR 0003).
    for (const [propName, pm] of Object.entries(sub.properties ?? {})) {
      const path = `${subKey}.${propName}`;
      const modes = new Set<string>();
      for (const { mode } of [...(pm.modes ?? []), ...(pm.responsive ?? [])]) {
        if (mode === undefined) continue;
        const name = typeof mode === "string" ? check(path, mode) : void errors.push(`${path}: a token mode entry takes one value, not a list`);
        if (name) modes.add(name);
      }
      if (modes.size > 1) {
        errors.push(
          `${path}: a token reacts to one mode, not ${[...modes].join(" and ")} — reach the other through a 'ref' ` +
            `(put one mode on the palette token and point a role token at it, e.g. a brand on the steps, dark on the roles; ADR 0003)`,
        );
      }
    }
    // Recipes: non-theme modes only; a list is a combination of distinct modes.
    for (const [group, ruleSets] of Object.entries(sub.ruleSets ?? {})) {
      for (const [item, ruleSet] of Object.entries(ruleSets)) {
        const path = `${subKey}.recipes.${group}.${item}`;
        checkOverrides(path, ruleSet.overrides ?? []);
        if (ruleSet.fixedModes !== undefined) checkFixed(path, ruleSet.fixedModes);
        for (const [variant, gv] of Object.entries(ruleSet.variants ?? {})) checkOverrides(`${path}.${variant}`, gv.overrides ?? []);
      }
    }
  }

  /** An item's fixed modes: `{ <mode>: "<value>" }`, non-theme, known to the registry. */
  function checkFixed(path: string, fixed: unknown): void {
    const entries = fixed && typeof fixed === "object" && !Array.isArray(fixed) ? Object.entries(fixed) : [];
    if (!entries.length || entries.some(([, v]) => typeof v !== "string")) {
      return void errors.push(`${path}: \`modes\` takes { <mode>: "<value>" }, e.g. { size: "sm" }`);
    }
    for (const [name, value] of entries as [string, string][]) {
      if (name === THEME_MODE) errors.push(`${path}: an item can't fix the theme mode; set the theme attribute in markup (a theme island)`);
      else if (check(path, `${name}.${value}`) && !tokenValues.has(`${name}.${value}`)) {
        errors.push(`${path}: no token reacts to '${name}.${value}', so fixing it changes nothing`);
      }
    }
  }

  function checkOverrides(path: string, overrides: readonly RuleSetOverride[]): void {
    for (const { mode } of overrides) {
      if (mode === undefined) continue;
      const list: unknown = typeof mode === "string" ? [mode] : mode;
      if (!Array.isArray(list) || !list.length || !list.every(v => typeof v === "string")) {
        errors.push(`${path}: \`mode\` takes a mode value or a list of them`);
        continue;
      }
      const names = new Set<string>();
      for (const value of list as string[]) {
        const name = modeNameOf(value);
        if (name === THEME_MODE) errors.push(`${path}: recipe modes take '<mode>.<value>'; '${value}' is the theme mode, which recipes follow through their tokens`);
        else if (names.has(name)) errors.push(`${path}: two values of mode '${name}' in one list`);
        else if (check(path, value)) names.add(name);
      }
    }
    // ADR 0003 §3 — two single-mode entries of different modes setting one property under one condition.
    const combos = overrides.filter(o => Array.isArray(o.mode));
    const seen = new Set<string>();
    for (const [a, b] of pairs(overrides.filter(o => typeof o.mode === "string"))) {
      const [ma, mb] = [a.mode as string, b.mode as string].sort(byModeName);
      const key = conditionKey(a);
      if (modeNameOf(ma) === modeNameOf(mb) || key !== conditionKey(b) || seen.has(ma + mb + key)) continue;
      const shared = Object.keys(a.declarations ?? {}).filter(
        p => p in (b.declarations ?? {}) &&
          !combos.some(c => conditionKey(c) === key && c.mode!.includes(ma) && c.mode!.includes(mb) && p in (c.declarations ?? {})),
      );
      if (!shared.length) continue;
      seen.add(ma + mb + key);
      warn("REFRACT_W_MODE_OVERLAP", path, `'${ma}' and '${mb}' both set ${shared.join(", ")}; add a \`mode: ["${ma}", "${mb}"]\` entry for when both apply`);
    }
  }

  // Near-duplicate names and values, and modes named like ARIA states.
  for (const [a, b] of pairs([...used.keys()])) {
    if (nearlySame(a, b)) warn("REFRACT_W_MODE_NEAR_DUPLICATE", "modes", `modes '${a}' and '${b}' differ by one letter`);
  }
  for (const [mode, values] of used) {
    for (const [a, b] of pairs([...values])) {
      if (nearlySame(a, b)) warn("REFRACT_W_MODE_NEAR_DUPLICATE", "modes", `'${mode}.${a}' and '${mode}.${b}' differ by one letter`);
    }
    for (const name of [mode, ...values]) {
      if (ARIA_STATES.has(name)) warn("REFRACT_W_MODE_ARIA", "modes", `'${name}' (mode '${mode}') is an ARIA state: use \`state: "aria-${name}"\` so assistive technology sees it`);
    }
  }

  return { errors, warnings };
}
