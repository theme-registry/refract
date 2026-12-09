/**
 * `within` for every output: which recipes a part's condition names, and which `within` rules belong to
 * which recipe. One place, so the CSS, SCSS and styled-components outputs (and the CSS `components`
 * files) write the same selectors.
 */
import type { RuleSetGroup, RuleSetOverride } from "./model";

/**
 * The recipes a `within` names, as `[group, recipe]` pairs: a recipe of the same component (core already
 * wrote one entry per variant of it), or another component's recipe and each of its variants
 * (`components:rating.root`). `undefined` when it names nothing.
 */
export const withinRecipes = (
  ruleSets: Readonly<Record<string, RuleSetGroup>> | undefined,
  group: string,
  within: string,
): Array<[string, string]> | undefined => {
  if (ruleSets?.[group]?.[within]) return [[group, within]];
  if (!within.startsWith("components:")) return undefined;
  const rest = within.slice("components:".length);
  const dot = rest.indexOf(".");
  if (dot < 0) return undefined;
  const [owner, recipe] = [rest.slice(0, dot), rest.slice(dot + 1)];
  const members = ruleSets?.[owner];
  if (!members?.[recipe]) return undefined;
  return [recipe, ...Object.keys(members).filter(n => members[n].variantOf === recipe)].map(n => [owner, n]);
};

/**
 * The `within` rules a recipe's own selector carries, as authored: its own (without a `target`), then the
 * ones its base recipe aims at it (`target: "compact"` on `title` → `title-compact`). Adapters order them
 * with `orderWithin` (adapter-kit), which keeps core free of the state tables.
 */
export const collectWithin = (group: RuleSetGroup, name: string): RuleSetOverride[] => {
  const ruleSet = group[name];
  if (!ruleSet) return [];
  const own = ruleSet.overrides.filter(o => o.within && !o.target);
  const base = ruleSet.variantOf ? group[ruleSet.variantOf] : undefined;
  const aimed = (base?.overrides ?? []).filter(o => o.within && o.target && `${ruleSet.variantOf}-${o.target}` === name);
  return [...own, ...aimed];
};
