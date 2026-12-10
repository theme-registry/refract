/**
 * Recipe-group normalization.
 *
 * A recipe authors its base declarations inline, plus two optional condition axes — a
 * grouped `states` map and a `responsive[]` list. Normalization splits both off the base
 * and flattens them into one unified `overrides` list, each entry carrying an optional
 * `state` and/or `breakpoint` (both present = the cross-product). References
 * (`breakpoint` / `state` / `variant` / `target`) are validated against the allowed sets.
 *
 * §7A — before any of that, a pre-pass expands an optional `variants` modifier map on any
 * recipe into flat sibling recipes (`<recipe>-<variant>`), so the rest of this module — the
 * resolver, `interpretRecipe`, reference extraction, the Model, and every adapter — sees the
 * same `RecipeGroupDefinition` authored today. Gated on the `variants` key: a group with no
 * `variants` is returned by reference, byte-identical.
 */

import { canonicalModeCondition } from "../modes";
import type {
  RecipeGroupDefinition,
  NormalizedRecipeGroup,
  RecipeVariantDefinition,
  RecipeVariantModifier,
  RecipeResponsiveOverride,
} from "./types";
import { RefractError } from "../errors";
import { PSEUDOS_WITH_CONTENT } from "../pseudo";
import { isAllowedState } from "../states";

/** Allowed-reference sets threaded into recipe normalization for validation. */
export type RecipeNormalizationOptions<TBreakpoint extends string> = {
  propertyPath?: string;
  allowedBreakpoints?: ReadonlyArray<TBreakpoint> | ReadonlySet<TBreakpoint>;
  /** The adapter's known-state set; `state` values are validated against it (throw on unknown). */
  allowedStates?: ReadonlyArray<string> | ReadonlySet<string>;
  /** Container queries (§10.5): container name → its allowed size-names, validated on container overrides. */
  allowedContainers?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Peel `pseudo` blocks off each recipe item into overrides carrying `pseudo` (components, globals). */
  pseudo?: boolean;
  /** The adapter's known pseudo-element names; a block keyed by anything else throws. Absent ⇒ any name. */
  allowedPseudos?: ReadonlyArray<string> | ReadonlySet<string>;
  /** `before` / `after` blocks must set `content` (default `true`). Off for a delta-only globals variant,
   *  whose block adds to the element's own. */
  requireContent?: boolean;
};

const DEFAULT_QUERY = "exact" as const;
/** Container conditions default to `min` (container-first idiom, §10.5 D1), unlike the viewport `exact` default. */
const DEFAULT_CONTAINER_QUERY = "min" as const;
/** Condition fields that are meaningless on a container override (§10.5 D5) — they throw if present. */
const CONTAINER_INVALID_FIELDS = ["orientation", "height", "aspectRatio"] as const;

type AllowedValues<T> = ReadonlyArray<T> | ReadonlySet<T>;

const isAllowedValue = <T>(value: T, allowed?: AllowedValues<T>): boolean => {
  if (!allowed) {
    return true;
  }

  if (Array.isArray(allowed)) {
    return allowed.includes(value);
  }

  return (allowed as ReadonlySet<T>).has(value);
};

/** Build the ` for "<path>"` suffix used in error messages (empty when no path is known). */
const formatContextLabel = (path?: string): string => (path ? ` for "${path}"` : "");

/** §7A — the single-dash join between a recipe and one of its variants (`primary` + `sm` → `primary-sm`). */
const VARIANT_NAME_SEPARATOR = "-";

/**
 * A recipe reference names a variant with a dot, like a token path (`root.sm`, `solid.primary.sm`): a
 * dot separates every level. Variants desugar to sibling recipes named `<recipe>-<variant>`, so this maps
 * the dotted name onto that sibling (`root.sm` → `root-sm`). The dash form stays accepted.
 */
export const recipeSiblingName = (name: string): string => name.split(".").join(VARIANT_NAME_SEPARATOR);

/** Recipe-leaf keys with bespoke merge rules; every other key is a ref/scalar prop (delta replaces). */
const RESPONSIVE_KEY = "responsive";
const STATES_KEY = "states";
const CSS_KEY = "css";
/** Maps merged per key, not replaced: a variant changing one declaration / variable keeps the rest. */
const MERGED_KEYS: readonly string[] = [CSS_KEY, "vars"];
const VARIANTS_KEY = "variants";
const PSEUDO_KEY = "pseudo";

/**
 * `states` is a LIST of `{ state, target?, ...deltas }` entries (dec.8). Coerce whatever was authored
 * to that array — an array passes through; a legacy `{ state: {…delta} }` map is expanded to entries
 * (defensive: keeps untyped `.mjs` authoring working). Anything else → empty.
 */
type StateEntry = { state?: string; target?: string; has?: unknown; within?: string; mode?: unknown } & Record<string, unknown>;
const toStateArray = (states: unknown): StateEntry[] => {
  if (Array.isArray(states)) return states as StateEntry[];
  if (states && typeof states === "object") {
    return Object.entries(states as Record<string, Record<string, unknown>>).map(
      ([state, delta]) => ({ state, ...delta }),
    );
  }
  return [];
};

/**
 * ADR 0004 — the identity of a conditional entry (`states` / `responsive`, in a recipe item or a
 * `pseudo` block): its full condition. `state`, `has` (by state name), `within`, `mode` (a set),
 * `breakpoint` + `query` + `orientation` or `container` + `size`, and `target`; the pseudo-element is
 * the block the entry sits in. Defaults count as written: a breakpoint's missing `query` is `"exact"`,
 * a container's `"min"`, and a mode is canonical (`"theme.dark"` ≡ `"dark"`, a list sorted). Entries
 * with the same identity merge; any other entry is a different one. A new condition kind joins here.
 */
const entryIdentity = (e: StateEntry): string => {
  const mode = canonicalModeCondition(e.mode);
  const query =
    e.query ?? (e.container !== undefined ? DEFAULT_CONTAINER_QUERY : e.breakpoint !== undefined ? DEFAULT_QUERY : "");
  return [
    e.state, hasName(e.has) ?? e.has, e.within, Array.isArray(mode) ? mode.join(" ") : mode,
    e.breakpoint, query, e.orientation, e.container, e.size, e.target,
  ].map(v => (v === undefined ? "" : String(v))).join("\u0000");
};

/** The state name a `has` condition names (`"checked"` / `{ state: "checked" }`), if any. */
const hasName = (has: unknown): string | undefined =>
  typeof has === "string"
    ? has
    : has && typeof has === "object" && typeof (has as { state?: unknown }).state === "string"
      ? (has as { state: string }).state
      : undefined;

/**
 * Merge one variant's `states` or `responsive` list onto the recipe's (§7A, ADR 0004). Entries with
 * the same {@link entryIdentity} merge, keeping the base entry's position: their `css` merges per
 * property like the root `css` (so a variant changing one declaration keeps the rest), any other field
 * is replaced by the delta's. A new identity appends.
 */
const mergeEntry = (base: StateEntry, delta: StateEntry): StateEntry => {
  const merged: StateEntry = { ...base, ...delta };
  for (const key of MERGED_KEYS) {
    const [own, next] = [base[key], delta[key]];
    if (isPlainObject(own) && isPlainObject(next)) merged[key] = { ...own, ...next };
  }
  return merged;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const mergeEntries = (base: StateEntry[], delta: StateEntry[]): StateEntry[] => {
  const out = base.map(e => ({ ...e }));
  const index = new Map(out.map((e, i) => [entryIdentity(e), i]));
  for (const d of delta) {
    const key = entryIdentity(d);
    const at = index.get(key);
    if (at !== undefined) out[at] = mergeEntry(out[at]!, d);
    else {
      index.set(key, out.length);
      out.push({ ...d });
    }
  }
  return out;
};

/**
 * §7A `mergeRecipe(base, delta)` — layer a variant delta onto the recipe's own props:
 * - a ref / scalar prop → **delta replaces** (a ref is one atomic pointer);
 * - `css` / `vars` → **shallow merge by property** (`{ ...base.css, ...delta.css }`);
 * - `states` / `responsive[]` → **merge by condition** (ADR 0004: an entry with the same full condition
 *   merges, its `css` per property, delta wins; any other entry appends);
 * - a prop set to `null` → **removal sentinel**, drops the inherited key (`"none"` stays a value).
 */
const mergeRecipe = (
  base: Record<string, unknown>,
  delta: Record<string, unknown>,
): Record<string, unknown> => {
  const merged: Record<string, unknown> = { ...base };

  for (const [key, value] of Object.entries(delta)) {
    if (value === null) {
      delete merged[key];
      continue;
    }

    if (key === RESPONSIVE_KEY) {
      merged[RESPONSIVE_KEY] = mergeEntries(
        (base[RESPONSIVE_KEY] as StateEntry[] | undefined) ?? [],
        value as StateEntry[],
      );
    } else if (key === STATES_KEY) {
      merged[STATES_KEY] = mergeEntries(toStateArray(base[STATES_KEY]), toStateArray(value));
    } else if (key === PSEUDO_KEY) {
      merged[PSEUDO_KEY] = mergePseudoBlocks(base[PSEUDO_KEY], value);
    } else if (MERGED_KEYS.includes(key) && isPlainObject(value)) {
      merged[key] = {
        ...((base[key] as Record<string, unknown> | undefined) ?? {}),
        ...value,
      };
    } else {
      merged[key] = value;
    }
  }

  return merged;
};

/**
 * Merge a variant's `pseudo` blocks onto the recipe's: per pseudo-element name, the same rules as a
 * recipe (`css` shallow, `states` / `responsive` by condition); `null` drops an inherited block.
 */
const mergePseudoBlocks = (base: unknown, delta: unknown): Record<string, unknown> => {
  const merged: Record<string, unknown> = { ...((base as Record<string, unknown> | undefined) ?? {}) };
  for (const [name, block] of Object.entries((delta as Record<string, unknown> | undefined) ?? {})) {
    if (block === null) delete merged[name];
    else
      merged[name] = mergeRecipe(
        (merged[name] as Record<string, unknown> | undefined) ?? {},
        block as Record<string, unknown>,
      );
  }
  return merged;
};

/** Drop `target`ed state entries from a recipe item and from each of its `pseudo` blocks (see below). */
const withoutTargetedStates = (item: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = { ...item };
  if (out[STATES_KEY] != null) out[STATES_KEY] = toStateArray(out[STATES_KEY]).filter(e => !e.target);
  const pseudo = out[PSEUDO_KEY];
  if (pseudo && typeof pseudo === "object") {
    out[PSEUDO_KEY] = Object.fromEntries(
      Object.entries(pseudo as Record<string, unknown>).map(([name, block]) => [
        name,
        block && typeof block === "object" ? withoutTargetedStates(block as Record<string, unknown>) : block,
      ]),
    );
  }
  return out;
};

/**
 * §7A pre-pass — desugar every recipe's optional `variants` modifier map into flat sibling
 * recipes, returning a plain {@link RecipeGroupDefinition} the existing normalizer consumes.
 *
 * The bare recipe still emits (its own props, `variants` peeled off) **plus** one merged
 * sibling per variant, named `<recipe>-<variant>`. Opt-in and additive: if no recipe in the
 * group carries a `variants` key, the group is returned **by reference** so downstream output
 * is byte-identical. A desugared name colliding with any other sibling in the group throws.
 */
const expandRecipeVariants = <
  TProps extends Record<string, unknown>,
  TBreakpoint extends string,
>(
  group: RecipeGroupDefinition<TProps, TBreakpoint>,
  path?: string,
): RecipeGroupDefinition<TProps, TBreakpoint> => {
  const hasVariants = Object.values(group).some(
    recipe =>
      recipe != null &&
      typeof recipe === "object" &&
      (recipe as Record<string, unknown>)[VARIANTS_KEY] != null,
  );
  if (!hasVariants) {
    return group;
  }

  const expanded = {} as Record<string, RecipeVariantDefinition<TProps, TBreakpoint>>;

  const emit = (name: string, definition: RecipeVariantDefinition<TProps, TBreakpoint>) => {
    if (name in expanded) {
      throw new RefractError(
        "REFRACT_E_VARIANT",
        `Recipe variant expansion${formatContextLabel(path)} produced a duplicate recipe name "${name}" ` +
          `— a desugared "<recipe>-<variant>" collides with an existing sibling recipe.`,
      );
    }
    expanded[name] = definition;
  };

  for (const [recipeName, recipeDef] of Object.entries(group)) {
    const { [VARIANTS_KEY]: variants, ...base } = recipeDef as Record<string, unknown>;
    emit(recipeName, base as RecipeVariantDefinition<TProps, TBreakpoint>);

    if (variants != null) {
      // dec.8 — a `target`ed state on the base item scopes ONE-WAY onto its named sibling (emitted
      // during the base item's own lowering). A desugared sibling must NOT re-inherit those targeted
      // entries (they'd re-target a `<sibling>-<target>` class that doesn't exist); it inherits only
      // the un-targeted base states + its own delta.
      const baseForSibling =
        base[STATES_KEY] != null || base[PSEUDO_KEY] != null ? withoutTargetedStates(base) : base;
      for (const [variantName, delta] of Object.entries(
        variants as Record<string, RecipeVariantModifier<TProps, TBreakpoint>>,
      )) {
        emit(
          `${recipeName}${VARIANT_NAME_SEPARATOR}${variantName}`,
          mergeRecipe(baseForSibling, delta as Record<string, unknown>) as RecipeVariantDefinition<
            TProps,
            TBreakpoint
          >,
        );
      }
    }
  }

  return expanded as RecipeGroupDefinition<TProps, TBreakpoint>;
};

/**
 * Normalize a whole recipe group (variant name → variant definition).
 *
 * Sibling variant names become the group's `allowedVariants` / `allowedTargets` set,
 * so a variant's responsive `variant` / `target` refs are validated against its peers.
 *
 * @param group   The authored group — `{ primary: {…}, danger: {…} }`.
 * @param options `allowedBreakpoints` / `allowedStates` + `propertyPath` for error labels.
 * @returns Each variant normalized to `{ base, responsive }` (states + responsive flattened).
 * @throws If any entry references an unknown breakpoint / state / variant / target,
 *   or a responsive entry is missing its breakpoint.
 */
export const normalizeRecipeGroup = <
  TProps extends Record<string, unknown>,
  TBreakpoint extends string,
>(
  group: RecipeGroupDefinition<TProps, TBreakpoint>,
  options: RecipeNormalizationOptions<TBreakpoint> = {},
): NormalizedRecipeGroup<TProps, TBreakpoint> => {
  // §7A — desugar any `variants` modifier maps into flat sibling recipes first, so everything
  // below (and downstream) sees the plain group shape authored today. No-op when unused.
  const expandedGroup = expandRecipeVariants(group, options.propertyPath);
  // A `within` naming a recipe that has variants applies to each variant too (variants are full
  // sibling classes, so `.root:hover` never matches an element carrying `root-primary`).
  const variantsOf = new Map<string, string[]>();
  for (const [name, def] of Object.entries(group)) {
    const v = def && typeof def === "object" ? (def as Record<string, unknown>)[VARIANTS_KEY] : undefined;
    if (v && typeof v === "object") variantsOf.set(name, Object.keys(v).map(k => `${name}${VARIANT_NAME_SEPARATOR}${k}`));
  }
  const variantNames = Object.keys(expandedGroup);
  const allowedVariantSet = variantNames.length
    ? (new Set(variantNames) as ReadonlySet<string>)
    : undefined;

  const normalized = {} as NormalizedRecipeGroup<TProps, TBreakpoint>;

  variantNames.forEach(variantName => {
    const variant = expandedGroup[variantName];
    normalized[variantName] = normalizeRecipeVariant(
      `${options.propertyPath ?? "recipes"}.${variantName}`,
      variant,
      {
        allowedBreakpoints: options.allowedBreakpoints,
        allowedStates: options.allowedStates,
        allowedTargets: allowedVariantSet,
        allowedVariants: allowedVariantSet,
        allowedContainers: options.allowedContainers,
        pseudo: options.pseudo,
        allowedPseudos: options.allowedPseudos,
        requireContent: options.requireContent,
        recipeName: variantName,
        variantsOf,
      },
    );
  });

  return normalized;
};

type RecipeResponsiveContext<TBreakpoint extends string> = {
  allowedBreakpoints?: AllowedValues<TBreakpoint>;
  allowedStates?: AllowedValues<string>;
  allowedTargets?: AllowedValues<string>;
  allowedVariants?: AllowedValues<string>;
  allowedContainers?: ReadonlyMap<string, ReadonlySet<string>>;
  /** The current recipe item's name — a state `target` names a VARIANT key, so the sibling it scopes
   *  onto is `<recipeName>-<target>`, validated against the group's members (dec.8). */
  recipeName?: string;
  /** Recipe name → its desugared variant siblings (`root` → `["root-primary", …]`), for `within`. */
  variantsOf?: ReadonlyMap<string, string[]>;
  pseudo?: boolean;
  allowedPseudos?: AllowedValues<string>;
  requireContent?: boolean;
};

/** Normalize one recipe variant: peel off `states` + `responsive`, flatten both into `overrides`. */
const normalizeRecipeVariant = <
  TProps extends Record<string, unknown>,
  TBreakpoint extends string,
>(
  path: string,
  variant: RecipeVariantDefinition<TProps, TBreakpoint>,
  context: RecipeResponsiveContext<TBreakpoint>,
) => {
  const { responsive, states, ...rest } = variant;
  // `pseudo` is peeled only for a subsystem that opts in; elsewhere it stays a prop, so the
  // interpreter rejects it as an unknown key instead of it being dropped silently.
  let pseudo: unknown;
  let base: Record<string, unknown> = rest as Record<string, unknown>;
  if (context.pseudo) ({ [PSEUDO_KEY]: pseudo, ...base } = base);

  // States + responsive flatten into ONE `overrides` list: each entry carries an optional
  // `state` and/or `breakpoint` (both present = the cross-product, e.g. `:hover` at `md`).
  // Pure-state entries come from the `states` map (no breakpoint); breakpoint entries come
  // from `responsive` (and may themselves carry a `state`). `pseudo` blocks follow, each
  // flattened the same way with `pseudo` set on every entry.
  const normalizedStates = normalizeRecipeStates<TProps, TBreakpoint>(states, path, context);
  const normalizedResponsive = normalizeRecipeResponsive(responsive, path, context);
  const normalizedPseudo = pseudo === undefined ? [] : normalizePseudoBlocks<TProps, TBreakpoint>(pseudo, path, context);

  return {
    base: base as TProps,
    responsive: [...normalizedStates, ...normalizedResponsive, ...normalizedPseudo],
  };
};

/** Keys a `pseudo` block can't carry: it has no variants and no pseudo-elements of its own. */
const PSEUDO_BLOCK_INVALID_KEYS = [VARIANTS_KEY, PSEUDO_KEY] as const;

/**
 * Flatten a recipe item's `pseudo` blocks (`{ placeholder: { css, states?, responsive? } }`) into
 * overrides carrying `pseudo`: the block's own style (no condition), then its states and responsive
 * entries, validated exactly like the item's. The conditions keep describing the element; the
 * adapter writes the pseudo-element last (`.x:is(:disabled, [disabled])::placeholder`).
 */
const normalizePseudoBlocks = <
  TProps extends Record<string, unknown>,
  TBreakpoint extends string,
>(
  pseudo: unknown,
  path: string,
  context: RecipeResponsiveContext<TBreakpoint>,
): RecipeResponsiveOverride<TProps, TBreakpoint>[] => {
  const label = formatContextLabel(path);
  if (!pseudo || typeof pseudo !== "object" || Array.isArray(pseudo)) {
    throw new RefractError(
      "REFRACT_E_PSEUDO",
      `\`pseudo\`${label} must be an object keyed by pseudo-element name (\`{ placeholder: { … } }\`).`,
    );
  }
  const out: RecipeResponsiveOverride<TProps, TBreakpoint>[] = [];
  for (const [name, block] of Object.entries(pseudo as Record<string, unknown>)) {
    if (block == null) continue; // a `null` that survived the variant merge: nothing to emit
    if (context.allowedPseudos && !isAllowedValue(name, context.allowedPseudos)) {
      throw new RefractError(
        "REFRACT_E_PSEUDO",
        `\`pseudo\`${label} names unknown pseudo-element "${name}". Known: ${[...context.allowedPseudos].join(", ")}.`,
      );
    }
    if (typeof block !== "object" || Array.isArray(block)) {
      throw new RefractError("REFRACT_E_PSEUDO", `\`pseudo.${name}\`${label} must be an object.`);
    }
    const blockPath = `${path}.pseudo.${name}`;
    const blockLabel = formatContextLabel(blockPath);
    const { states, responsive, ...own } = block as Record<string, unknown>;
    for (const key of PSEUDO_BLOCK_INVALID_KEYS) {
      if (key in own) {
        throw new RefractError(
          "REFRACT_E_PSEUDO",
          `\`pseudo.${name}\`${label} can't have \`${key}\` — put a variant's pseudo-element in that variant's own \`pseudo\`.`,
        );
      }
    }
    if ((context.requireContent ?? true) && PSEUDOS_WITH_CONTENT.includes(name) && !setsContent(own)) {
      throw new RefractError(
        "REFRACT_E_PSEUDO",
        `\`pseudo.${name}\`${label} needs \`content\` — the browser draws nothing without it. ` +
          `Use \`content: '""'\` for a decorative box.`,
      );
    }
    const withPseudo = (entry: RecipeResponsiveOverride<TProps, TBreakpoint>) =>
      ({ ...entry, pseudo: name }) as RecipeResponsiveOverride<TProps, TBreakpoint>;
    if (Object.keys(own).length) out.push(withPseudo(own as RecipeResponsiveOverride<TProps, TBreakpoint>));
    out.push(...normalizeRecipeStates<TProps, TBreakpoint>(states, blockPath, context).map(withPseudo));
    const responsiveEntries = (responsive as RecipeResponsiveOverride<TProps, TBreakpoint>[] | undefined) ?? [];
    if (responsiveEntries.some(e => e.container !== undefined)) {
      throw new RefractError(
        "REFRACT_E_PSEUDO",
        `\`pseudo.${name}\`${blockLabel}: container-query entries aren't supported inside a \`pseudo\` block yet.`,
      );
    }
    out.push(...normalizeRecipeResponsive(responsiveEntries, blockPath, context).map(withPseudo));
  }
  return out;
};

/** True when a block's own style sets `content` — in a component's `css` delta, or flat (globals). */
const setsContent = (own: Record<string, unknown>): boolean => {
  const css = own[CSS_KEY];
  if (css && typeof css === "object" && (css as Record<string, unknown>).content != null) return true;
  return own.content != null;
};

/** Flatten the `states` LIST into override entries, each carrying its `state` + optional `target`
 *  (dec.8 — `target` scopes the state onto the `<item>-<target>` sibling). */
const normalizeRecipeStates = <
  TProps extends Record<string, unknown>,
  TBreakpoint extends string,
>(
  states: unknown,
  path: string,
  context: RecipeResponsiveContext<TBreakpoint>,
): RecipeResponsiveOverride<TProps, TBreakpoint>[] => {
  return toStateArray(states).flatMap(entry => {
    const { state: stateName, has, within, mode, ...rest } = entry;
    const label = formatContextLabel(path);
    const checkState = (name: unknown, key: string) => {
      if (typeof name !== "string" || (context.allowedStates && !isAllowedState(name, context.allowedStates))) {
        throw new RefractError("REFRACT_E_STATE", `Recipe state entry${label} references unknown ${key} "${String(name)}".`);
      }
    };
    // A `within` entry may carry no condition of its own: the part then follows its root's variant
    // (`{ within: "root.sm" }` → `.root-sm .part`). A `mode` entry is a condition on its own
    // (`{ mode: "size.sm" }` → `.x[data-size="sm"]`); the mode check runs post-build, collect-all.
    if (stateName === undefined && has === undefined && within === undefined && mode === undefined) {
      throw new RefractError(
        "REFRACT_E_STATE",
        `Recipe state entry${label} needs a \`state\`, a \`has\`, a \`within\` or a \`mode\`.`,
      );
    }
    // §33 — `motion-reduce` / `motion-safe` are media conditions, not element states: written inside
    // `@media (prefers-reduced-motion: …)` (the names utilities take).
    const env = stateName === "motion-reduce" || stateName === "motion-safe" ? stateName : undefined;
    if (stateName !== undefined && env === undefined) checkState(stateName, "state");

    // `has` — a condition on what the element contains: a state name, or `{ state }`. Refract names
    // only (never CSS selectors), so every adapter can write its own form.
    let hasState: string | undefined;
    if (has !== undefined) {
      if (has && typeof has === "object" && "recipe" in (has as object)) {
        throw new RefractError("REFRACT_E_STATE", `Recipe state entry${label}: \`has\` takes a state name.`);
      }
      hasState = hasName(has);
      checkState(hasState ?? has, "has state");
    }

    // dec.8 — a `target` names a VARIANT key of THIS item; the sibling it scopes onto is
    // `<recipeName>-<target>` (the §7A-desugared class). Validate that sibling exists in the group.
    if (rest.target && context.allowedTargets) {
      const sibling = context.recipeName ? `${context.recipeName}-${rest.target}` : (rest.target as string);
      if (!isAllowedValue(sibling, context.allowedTargets)) {
        throw new RefractError(
          "REFRACT_E_RESPONSIVE",
          `Recipe state entry${label} references unknown target "${rest.target}".`,
        );
      }
    }

    const out = {
      ...(rest as Partial<TProps>),
      ...(stateName !== undefined && env === undefined ? { state: stateName } : {}),
      ...(env !== undefined ? { env } : {}),
      ...(hasState !== undefined ? { has: hasState } : {}),
      ...(mode !== undefined ? { mode: canonicalModeCondition(mode) } : {}),
    } as RecipeResponsiveOverride<TProps, TBreakpoint>;
    if (within === undefined) return [out];

    // `within` — another recipe of the same component whose condition this is: `"root"`, or one of its
    // variants as `"root.sm"`. A bare recipe expands to the recipe and each of its variants (variants are
    // full sibling classes); a variant is that one class. Another component's recipe takes the full form
    // (`"components:rating.root"`, `"components:rating.root.lg"`, ADR 0001): kept unexpanded as
    // `components:<group>.<sibling>`, checked post-build, its variants added by the adapter.
    if (typeof within === "string" && within.includes(":")) {
      const [sub, path = ""] = within.split(":");
      const [group, ...recipe] = path.split(".");
      if (sub !== "components" || !group || !recipe.length || !recipe.every(Boolean)) {
        throw new RefractError(
          "REFRACT_E_STATE",
          `Recipe state entry${label}: \`within: "${within}"\` — another component's recipe is written ` +
            `"components:<component>.<recipe>" (e.g. "components:rating.root"); only components hold parts.`,
        );
      }
      return [{ ...out, within: `components:${group}.${recipeSiblingName(recipe.join("."))}` } as RecipeResponsiveOverride<TProps, TBreakpoint>];
    }
    const sibling = typeof within === "string" ? recipeSiblingName(within) : undefined;
    if (sibling === undefined || (context.allowedTargets && !isAllowedValue(sibling, context.allowedTargets))) {
      throw new RefractError(
        "REFRACT_E_STATE",
        `Recipe state entry${label}: \`within: "${String(within)}"\` is not a recipe of the same component ` +
          `(another component's is written "components:<component>.<recipe>").`,
      );
    }
    return [sibling, ...(context.variantsOf?.get(sibling) ?? [])].map(
      w => ({ ...out, within: w }) as RecipeResponsiveOverride<TProps, TBreakpoint>,
    );
  });
};

/** Normalize the `responsive[]` list: require a breakpoint, default the `query`, validate refs. */
const normalizeRecipeResponsive = <
  TProps extends Record<string, unknown>,
  TBreakpoint extends string,
>(
  overrides: RecipeResponsiveOverride<TProps, TBreakpoint>[] | undefined,
  path: string,
  context: RecipeResponsiveContext<TBreakpoint>,
): RecipeResponsiveOverride<TProps, TBreakpoint>[] => {
  if (!overrides?.length) {
    return [];
  }

  return overrides.map(authored => {
    // `variant` / `target` name a sibling recipe of the group; `primary.sm` reaches its variant.
    const entry = { ...authored };
    if (entry.mode !== undefined) entry.mode = canonicalModeCondition(entry.mode) as typeof entry.mode;
    if (entry.variant) entry.variant = recipeSiblingName(entry.variant);
    if (entry.target) entry.target = recipeSiblingName(entry.target);
    // `variant` (adopt a sibling's base) and `target` (scope this override onto a variant's token) are
    // opposites — a source vs a destination. Setting both on one entry is contradictory; fail loud
    // rather than silently honouring one. (Documented on the Errors page + Variants & targets concept.)
    if (entry.variant !== undefined && entry.target !== undefined) {
      throw new RefractError(
        "REFRACT_E_RESPONSIVE",
        `Responsive entry${formatContextLabel(path)} cannot set both "variant" and "target".`,
      );
    }

    // Container-query override (§10.5): keyed by `container` + `size` instead of `breakpoint`.
    if (entry.container !== undefined) {
      return normalizeContainerEntry(entry, path, context);
    }

    if (!entry.breakpoint) {
      throw new RefractError(
        "REFRACT_E_BREAKPOINT",
        `Responsive recipe entry${formatContextLabel(path)} is missing a "breakpoint" value.`,
      );
    }

    if (
      context.allowedBreakpoints &&
      !isAllowedValue(entry.breakpoint, context.allowedBreakpoints)
    ) {
      throw new RefractError(
        "REFRACT_E_BREAKPOINT",
        `Responsive recipe entry${formatContextLabel(path)} references unknown breakpoint "${entry.breakpoint}".`,
      );
    }

    if (entry.state && context.allowedStates && !isAllowedState(entry.state, context.allowedStates)) {
      throw new RefractError(
        "REFRACT_E_STATE",
        `Responsive recipe entry${formatContextLabel(path)} references unknown state "${entry.state}".`,
      );
    }

    if (entry.variant && !isAllowedValue(entry.variant, context.allowedVariants)) {
      throw new RefractError(
        "REFRACT_E_RESPONSIVE",
        `Responsive recipe entry${formatContextLabel(path)} references unknown variant "${entry.variant}".`,
      );
    }

    if (entry.target && !isAllowedValue(entry.target, context.allowedTargets)) {
      throw new RefractError(
        "REFRACT_E_RESPONSIVE",
        `Responsive recipe entry${formatContextLabel(path)} references unknown target "${entry.target}".`,
      );
    }

    return {
      ...entry,
      query: entry.query ?? DEFAULT_QUERY,
    };
  });
};

/**
 * Normalize one container-query override (§10.5): validate the `container` name + its `size` against
 * the theme's `containers` config, reject the fields that can't work under `container-type: inline-size`
 * (`orientation`/`height`/`aspect-ratio` — D5), and default `query` to `min` (D1, not the viewport `exact`).
 */
const normalizeContainerEntry = <
  TProps extends Record<string, unknown>,
  TBreakpoint extends string,
>(
  entry: RecipeResponsiveOverride<TProps, TBreakpoint>,
  path: string,
  context: RecipeResponsiveContext<TBreakpoint>,
): RecipeResponsiveOverride<TProps, TBreakpoint> => {
  const name = entry.container as string;

  for (const field of CONTAINER_INVALID_FIELDS) {
    if ((entry as Record<string, unknown>)[field] !== undefined) {
      throw new RefractError(
        "REFRACT_E_CONTAINER",
        `Container recipe entry${formatContextLabel(path)} cannot use "${field}" — container queries ` +
          `respond to a container's inline size, not orientation/height/aspect-ratio.`,
      );
    }
  }

  const sizes = context.allowedContainers?.get(name);
  if (context.allowedContainers && !sizes) {
    throw new RefractError(
      "REFRACT_E_CONTAINER",
      `Container recipe entry${formatContextLabel(path)} references unknown container "${name}".`,
    );
  }

  if (entry.size === undefined) {
    throw new RefractError(
      "REFRACT_E_CONTAINER",
      `Container recipe entry${formatContextLabel(path)} for container "${name}" is missing a "size" value.`,
    );
  }

  if (sizes && !sizes.has(entry.size)) {
    throw new RefractError(
      "REFRACT_E_CONTAINER",
      `Container recipe entry${formatContextLabel(path)} references unknown size "${entry.size}" ` +
        `on container "${name}".`,
    );
  }

  return {
    ...entry,
    query: entry.query ?? DEFAULT_CONTAINER_QUERY,
  };
};
