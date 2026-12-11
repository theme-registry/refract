/**
 * CSS lowering of the format-neutral Model → `CssNode[]`.
 *
 * Variable-node lowering (naming + value formatting + responsive expansion) and recipe-rule
 * lowering (a **forward** lowering — the Model rule-sets go straight to `CssRuleNode[]`, no
 * `generateRecipeCss` round-trip) both live here. Refs carry canonical token paths; a
 * `pathToVar` map turns each into its `var(--…)`. Byte-parity with the former token-based path
 * is the golden gate.
 */
import type {
  ContainerModel,
  Keyframe,
  MergedRuleSet,
  PropertyModel,
  PropertyResponsiveOverride,
  PropertyResponsiveOverride as PropertyOverride,
  Ref,
  RuleSet,
  RuleSetGroup,
  RuleSetOverride,
  ShadowLayer,
  GradientLayer,
  ThemeModel,
  TransitionPart,
  VariantModel,
} from "@theme-registry/refract";
import type { ShadowDimension } from "@theme-registry/refract";
import type { ContainerDescriptors, MediaDescriptor, MediaVariant } from "@theme-registry/refract";
import {
  KNOWN_STATES,
  KNOWN_PSEUDOS,
  PSEUDO_SELECTORS,
  STATE_SELECTORS,
  stateSelector as stateSelectorOf,
  conditionSuffixes,
  elementConditionSuffix,
  pseudoSuffixes,
  orderWithin,
  isStateCondition,
  orderStateOverrides,
  modeAttribute,
  splitMode,
  THEME_MODE,
  RESET_MODE_VALUE,
  classSelector,
} from "@theme-registry/refract/adapter-kit";
import type { ModeSelectorOptions } from "@theme-registry/refract/adapter-kit";
import type { CssDeclaration, CssKeyframesNode, CssRuleNode, CssVariablesNode } from "./nodes";
import type { VarNamer } from "./naming";

const str = (value: unknown): string => (value == null ? "" : String(value));

/**
 * A resolved length leaf → CSS text (§21). Units are baked into the Model by `resolveModelUnits`, so a
 * text adapter only concatenates: `unit` present → `<value><unit>`; absent → the bare value (unit-less
 * numbers like opacity, or a raw-string escape / keyword). Struct (shadow/transition) is composed by
 * its subsystem before this is reached.
 */
const dimensionCss = (ref: Ref): string =>
  ref.unit !== undefined ? `${ref.value}${ref.unit}` : str(ref.value);

/** A shadow geometry field ({@link ShadowDimension}) → CSS text — pinned `{value,unit}` or a bare number. */
const shadowDimCss = (dim: ShadowDimension): string =>
  typeof dim === "number" ? String(dim) : `${dim.value}${dim.unit}`;

const DEFAULT_RESPONSIVE_QUERY: MediaVariant = "exact";

// ---------------------------------------------------------------------------
// Shared responsive expansion (property variables)
// ---------------------------------------------------------------------------

type ResolveVariableName = (property: string, variant?: string, field?: string) => string;

const resolveMediaQuery = <TBreakpoint extends string>(
  media: MediaDescriptor<TBreakpoint>,
  breakpoint: TBreakpoint,
  query: MediaVariant,
  orientation?: "portrait" | "landscape",
): string => {
  if (!orientation) {
    const group = media[breakpoint];
    return group?.[query] ?? "";
  }
  const opts = { orientation };
  if (query === "min") return media.min(breakpoint, opts);
  if (query === "max") return media.max(breakpoint, opts);
  return media.exact(breakpoint, opts);
};

/** dec.9 — combine two `@media …` conditions into one (`@media <a> and <b>`), e.g. a breakpoint
 *  query AND a mode's OS-preference query. */
const combineMedia = (a: string, b: string): string => {
  const cond = (s: string) => s.replace(/^@media\s*/, "");
  return `@media ${cond(a)} and ${cond(b)}`;
};

const computeEntryUpdates = (
  propertyName: string,
  entry: PropertyResponsiveOverride,
  resolveName: ResolveVariableName,
  formatValue: (ref: Ref) => string,
): Record<string, string> => {
  // dec.5 — `ref` (READ source) swaps the destination var to that variant's var; `target` is the
  // WRITE destination (omit → the base var). They COMPOSE (no mutual-exclusion): read from `ref`,
  // write into `target`. Literal field overrides land on the same destination.
  const { ref, target } = entry;
  const updates: Record<string, string> = {};

  if (ref !== undefined) {
    updates[resolveName(propertyName, target)] = `var(${resolveName(propertyName, ref)})`;
  }

  for (const [field, r] of Object.entries(entry.overrides ?? {})) {
    const varName = field === "base" ? resolveName(propertyName, target) : resolveName(propertyName, target, field);
    // §15/§21: the formatter reads the whole ref (struct for shadow/transition, resolved `unit` for lengths).
    updates[varName] = formatValue(r);
  }

  return updates;
};

// ---------------------------------------------------------------------------
// Shared mode expansion (§10.3, general modes §27)
// ---------------------------------------------------------------------------

/**
 * The OS-preference media query for a first-class theme value. Theme values without an OS signal
 * (e.g. `hc`) and every non-theme mode get no media block — only the attribute block.
 */
const MODE_MEDIA: Record<string, string> = {
  dark: "@media (prefers-color-scheme: dark)",
  light: "@media (prefers-color-scheme: light)",
};

/** The theme value a light island restores. Base values are light; a `light` mode's values layer on top. */
const LIGHT = "light";

const isThemeMode = (mode: string): boolean => splitMode(mode).mode === THEME_MODE;

/**
 * A mode's block selector. Theme: `:root[data-theme="dark"]` keeps the page-level toggle's specificity
 * (it beats the OS-preference block on `<html>`), and the bare `[data-theme="dark"]` lets any element
 * carry the attribute — a themed island, nested either way. Other modes have no OS block to beat, so
 * the bare attribute is enough: `[data-tone="danger"]` re-values the tokens for that subtree.
 */
/** One mode value's attribute selector, for any mode (`"dark"` → `[data-theme="dark"]`). */
const modeSelectorOf = (mode: string, options?: ModeSelectorOptions): string => {
  const { mode: name, value } = splitMode(mode);
  return `[${modeAttribute(name, options)}="${value}"]`;
};

const modeSelector = (mode: string, options?: ModeSelectorOptions): string => {
  const { mode: name, value } = splitMode(mode);
  const attribute = `[${modeAttribute(name, options)}="${value}"]`;
  return name === THEME_MODE ? `:root${attribute}, ${attribute}` : attribute;
};

/**
 * The `:root` selector inside a first-class theme value's OS-preference block: it steps aside when the
 * page explicitly asks for the opposite value, so `<html data-theme="light">` stays light on a dark OS.
 */
const modeOsSelector = (mode: string, options?: ModeSelectorOptions): string =>
  `:root:not([${modeAttribute(THEME_MODE, options)}="${mode === LIGHT ? "dark" : "light"}"])`;

/** The entries of `variables` whose name is in `names`. */
const pickVariables = (variables: Record<string, string>, names: ReadonlySet<string>): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(variables)) if (names.has(name)) out[name] = value;
  return out;
};

/** Fetch (or create) the per-mode variable dict in a mode→vars accumulator, preserving mode order. */
const modeVars = (byMode: Map<string, Record<string, string>>, mode: string): Record<string, string> => {
  let vars = byMode.get(mode);
  if (!vars) {
    vars = {};
    byMode.set(mode, vars);
  }
  return vars;
};

/** Variable blocks keyed `<media>||<selector>`, merged in first-insertion order. */
const blockList = () => {
  const blocks = new Map<string, { media: string; selector: string; variables: Record<string, string> }>();
  return {
    add(media: string, selector: string, updates: Record<string, string>): void {
      if (!Object.keys(updates).length) return;
      const existing = blocks.get(`${media}||${selector}`);
      if (existing) Object.assign(existing.variables, updates);
      else blocks.set(`${media}||${selector}`, { media, selector, variables: { ...updates } });
    },
    nodes: (): CssVariablesNode[] =>
      Array.from(blocks.values(), ({ media, selector, variables }): CssVariablesNode => ({
        kind: "variables",
        selector,
        ...(media ? { media } : {}),
        variables,
      })),
  };
};

/**
 * One subsystem's variable nodes, in the ADR 0002 token order:
 *  1. `:root` — the base values;
 *  2. the restore blocks — the light island (`[data-theme="light"]`, the base value of every var a
 *     theme value re-declares) and, per non-theme mode, its reset (`[data-tone="default"]`, the base
 *     value of every var that mode re-declares), so a base-valued element can sit inside a moded area;
 *  3. the breakpoint blocks (`:root`, plus each restore block's breakpoint values, so a breakpoint
 *     still wins inside an island);
 *  4. per mode — theme values first, then other modes, each in first-use order — its plain block(s)
 *     (the OS-preference block for `dark` / `light`, then the attribute block), then its breakpoint
 *     blocks, which come after the plain block so they win at their breakpoint.
 * Two modes never write one var (ADR 0003), so their relative order only keeps the output stable.
 */
const assembleVariableNodes = <TBreakpoint extends string>(
  variables: Record<string, string>,
  properties: Record<string, PropertyModel>,
  media: MediaDescriptor<TBreakpoint>,
  resolveName: ResolveVariableName,
  formatValue: (ref: Ref) => string,
  byMode: Map<string, Record<string, string>>,
  options?: ModeSelectorOptions,
  lightDark?: boolean,
): CssVariablesNode[] => {
  // Every responsive entry's media query + var updates, once.
  const entries: Array<{ media: string; mode?: string; updates: Record<string, string> }> = [];
  for (const [propertyName, model] of Object.entries(properties)) {
    for (const entry of model.responsive ?? []) {
      const mediaQuery = resolveMediaQuery(
        media,
        entry.breakpoint as TBreakpoint,
        (entry.query ?? DEFAULT_RESPONSIVE_QUERY) as MediaVariant,
        entry.orientation,
      );
      const updates = mediaQuery ? computeEntryUpdates(propertyName, entry, resolveName, formatValue) : {};
      if (Object.keys(updates).length) entries.push({ media: mediaQuery, mode: entry.mode, updates });
    }
  }

  // §33 — `light-dark()`: a var the theme mode re-values (with no breakpoint value of its own) is written
  // once on `:root` as `light-dark(<light>, <dark>)`, and `color-scheme` picks the value per element: the OS
  // through `color-scheme: light dark` on the root, `[data-theme]` on any element. Its dependents need no
  // dark copy (the pair is resolved where it's used); other modes still re-declare theirs.
  if (lightDark) {
    const themeValues = new Set([...byMode.keys(), ...entries.flatMap(e => (e.mode ? [e.mode] : []))].filter(isThemeMode));
    const other = [...themeValues].filter(mode => mode !== LIGHT && mode !== "dark");
    if (other.length) {
      throw new Error(
        `css adapter: colorScheme "light-dark" writes two values per colour, light and dark; the theme mode also has ${other.map(m => `"${m}"`).join(", ")}.`,
      );
    }
    const responsive = new Set(entries.filter(e => e.mode !== undefined && isThemeMode(e.mode)).flatMap(e => Object.keys(e.updates)));
    const dark = { ...(byMode.get("dark") ?? {}) };
    const light = { ...(byMode.get(LIGHT) ?? {}) };
    variables = { ...variables };
    for (const name of new Set([...Object.keys(dark), ...Object.keys(light)])) {
      if (responsive.has(name) || variables[name] === undefined) continue;
      variables[name] = `light-dark(${light[name] ?? variables[name]}, ${dark[name] ?? variables[name]})`;
      delete dark[name];
      delete light[name];
    }
    byMode = new Map(byMode);
    if (byMode.has("dark")) byMode.set("dark", dark);
    if (byMode.has(LIGHT)) byMode.set(LIGHT, light);
  }

  // Mode order: theme values first, then other modes, each in first-use order.
  const used = [...new Set([...byMode.keys(), ...entries.flatMap(e => (e.mode ? [e.mode] : []))])];
  const firstUse = [...used.filter(isThemeMode), ...used.filter(m => !isThemeMode(m))];
  // §30 — with a nesting order, outer modes' blocks first, so an inner mode on the same element wins.
  const nesting = (options as { nesting?: readonly string[] } | undefined)?.nesting;
  const rank = (mode: string): number => {
    const at = nesting?.indexOf(splitMode(mode).mode) ?? -1;
    return at < 0 ? Number.MAX_SAFE_INTEGER : at;
  };
  const modes = nesting ? [...firstUse].sort((a, b) => rank(a) - rank(b)) : firstUse;

  // The vars each restore block restores: light ← every theme value but light; `<mode>.default` ← that mode.
  const restores = new Map<string, Set<string>>();
  const touch = (mode: string, names: Iterable<string>): void => {
    if (mode === LIGHT) return;
    const key = isThemeMode(mode) ? modeSelector(LIGHT, options) : `[${modeAttribute(splitMode(mode).mode, options)}="${RESET_MODE_VALUE}"]`;
    let set = restores.get(key);
    if (!set) restores.set(key, (set = new Set()));
    for (const name of names) set.add(name);
  };
  for (const mode of modes) {
    touch(mode, Object.keys(byMode.get(mode) ?? {}));
    for (const e of entries) if (e.mode === mode) touch(mode, Object.keys(e.updates));
  }

  const plain = blockList();
  plain.add("", ":root", lightDark ? { "color-scheme": "light dark", ...variables } : variables);
  if (lightDark) plain.add("", modeSelector(LIGHT, options), { "color-scheme": "light" });
  for (const [selector, names] of restores) plain.add("", selector, pickVariables(variables, names));
  for (const e of entries) {
    if (e.mode) continue;
    plain.add(e.media, ":root", e.updates);
    for (const [selector, names] of restores) plain.add(e.media, selector, pickVariables(e.updates, names));
  }

  const moded = blockList();
  if (lightDark) moded.add("", modeSelector("dark", options), { "color-scheme": "dark" });
  for (const mode of modes) {
    const vars = byMode.get(mode) ?? {};
    const osMedia = isThemeMode(mode) ? MODE_MEDIA[mode] : undefined;
    if (osMedia) moded.add(osMedia, modeOsSelector(mode, options), vars);
    moded.add("", modeSelector(mode, options), vars);
    for (const e of entries) {
      if (e.mode !== mode) continue;
      moded.add(e.media, modeSelector(mode, options), e.updates);
      if (osMedia) moded.add(combineMedia(e.media, osMedia), modeOsSelector(mode, options), e.updates);
    }
  }
  return [...plain.nodes(), ...moded.nodes()];
};

// ---------------------------------------------------------------------------
// Dependents follow a mode
// ---------------------------------------------------------------------------

/** A selector's comma-separated parts. */
const selectorParts = (selector: string): string[] => selector.split(/\s*,\s*/);

/** Whether a block applies only on `<html>` (`:root`, an OS-preference `:root:not(…)`), where vars recompute anyway. */
const rootOnly = (selector: string): boolean => selectorParts(selector).every(part => part.startsWith(":root"));

/**
 * A custom property resolves where it's declared, so `:root { --fill: var(--accent) }` is fixed at
 * `<html>`: a block that re-values `--accent` on a subtree (`[data-tone="alt"]`, a dark island) doesn't
 * reach `--fill`. For every block that isn't `<html>`-only, this writes again, under its selector, each
 * `:root` var whose `var()` chain reaches a var the block sets, with the var's breakpoint values too.
 * A var copied this way that also has a value in another mode keeps it in the subtree through a
 * combined selector (`[data-tone="danger"] [data-theme="dark"]`, same element as a compound).
 * Edits the lists in place; a copy lands in the list (subsystem) that owns the var.
 */
export const followModes = (lists: CssVariablesNode[][], rankOf?: NestingRank): void => {
  // Again until nothing changes, so a var pointing at a copied one is copied too (bounded).
  for (let pass = 0; pass < 4 && followOnce(lists, rankOf); pass++);
};

/** A single-mode block's place in the registry's `nesting` (0 = outermost); `undefined` for any other block. */
export type NestingRank = (selector: string) => number | undefined;

/**
 * §30 — the rank of a block that sets one mode (`[data-df-tone="danger"]`, `:root[data-theme="dark"],
 * [data-theme="dark"]`), from the registry's `nesting`. A mode the list leaves out ranks innermost.
 * `undefined` without a nesting order (every order is combined, as before).
 */
export const nestingRank = (nesting: readonly string[] | undefined, options?: ModeSelectorOptions): NestingRank | undefined => {
  if (!nesting) return undefined;
  const byAttribute = new Map(nesting.map((mode, i) => [modeAttribute(mode, options), i]));
  return selector => {
    const attributes = new Set<string>();
    for (const part of selectorParts(selector)) {
      const match = /^(?::root)?\[([\w-]+)="[^"]*"\]$/.exec(part);
      if (!match) return undefined;
      attributes.add(match[1]);
    }
    if (attributes.size !== 1) return undefined;
    return byAttribute.get([...attributes][0]) ?? nesting.length;
  };
};

/**
 * §30 — an outer mode around (or on) an inner one, at the inner one's specificity:
 * `:where([data-theme="dark"]) [data-palette="pastel"], [data-palette="pastel"]:where([data-theme="dark"])`.
 */
const nestedCombination = (outer: string, inner: string): string | undefined => {
  const outers = selectorParts(outer).filter(part => !part.startsWith(":root"));
  const inners = selectorParts(inner).filter(part => !part.startsWith(":root"));
  const parts = outers.flatMap(o => inners.flatMap(i => [`:where(${o}) ${i}`, `${i}:where(${o})`]));
  return parts.length ? parts.join(", ") : undefined;
};

/** The attribute a mode selector sets (`data-theme` from `:root[data-theme="dark"]` or `:root:not([data-theme="light"])`). */
const attributeOf = (selector: string): string => /\[([\w-]+)=/.exec(selector)?.[1] ?? selector;

/**
 * §32 — the theme on the root (an OS preference, or `data-theme` on `<html>`) is around every mode, whatever
 * the nesting order: `:where(:root[data-theme="dark"]) [data-palette="pastel"]:not(:where([data-theme]))`.
 * An element that sets the theme itself is left to its own block. `undefined` when `outer` can't sit on the root.
 */
const rootCombination = (outer: string, inner: string): string | undefined => {
  const roots = selectorParts(outer).filter(part => part.startsWith(":root[") || part.startsWith(":root:not("));
  const inners = selectorParts(inner).filter(part => !part.startsWith(":root"));
  const parts = roots.flatMap(r => inners.map(i => `:where(${r}) ${i}:not(:where([${attributeOf(r)}]))`));
  return parts.length ? parts.join(", ") : undefined;
};

const followOnce = (lists: CssVariablesNode[][], rankOf?: NestingRank): boolean => {
  let changed = false;
  const base: Record<string, string> = {};
  const atMedia = new Map<string, Record<string, string>>();
  const home = new Map<string, CssVariablesNode[]>();
  const users = new Map<string, Set<string>>();
  const link = (name: string, value: string): void => {
    for (const found of value.match(/var\(--[\w-]+/g) ?? []) {
      const used = found.slice(4);
      let set = users.get(used);
      if (!set) users.set(used, (set = new Set()));
      set.add(name);
    }
  };
  // The vars each non-root selector sets (any media), and its plain values.
  const written = new Map<string, Set<string>>();
  const plainOf = new Map<string, Record<string, string>>();
  // The OS-preference blocks (`@media (prefers-color-scheme: dark) { :root:not([…="light"]) }`).
  const osOf = new Map<string, { media: string; selector: string; values: Record<string, string> }>();
  for (const list of lists) {
    for (const node of list) {
      if (node.media && node.selector !== ":root" && rootOnly(node.selector) && node.selector.includes(":not(")) {
        const key = `${node.media}||${node.selector}`;
        const entry = osOf.get(key) ?? { media: node.media, selector: node.selector, values: {} };
        Object.assign(entry.values, node.variables);
        osOf.set(key, entry);
      }
      if (node.selector === ":root") {
        let vars = base;
        if (node.media) {
          vars = atMedia.get(node.media) ?? {};
          atMedia.set(node.media, vars);
        }
        for (const [name, value] of Object.entries(node.variables)) {
          vars[name] = value;
          if (!home.has(name)) home.set(name, list);
          link(name, value);
        }
      } else if (!rootOnly(node.selector)) {
        let set = written.get(node.selector);
        if (!set) written.set(node.selector, (set = new Set()));
        for (const name of Object.keys(node.variables)) set.add(name);
        if (!node.media) Object.assign(plainOf.get(node.selector) ?? (plainOf.set(node.selector, {}), plainOf.get(node.selector)!), node.variables);
      }
    }
  }
  // §30 — the nesting combinations written so far, kept in the order they were made.
  const combinations = new Set<CssVariablesNode>();
  const put = (list: CssVariablesNode[], media: string, selector: string, name: string, value: string, rank?: number): void => {
    let node = list.find(n => n.selector === selector && (n.media ?? "") === media);
    if (!node) {
      node = { kind: "variables", selector, ...(media ? { media } : {}), variables: {} };
      // A plain block goes before the list's first block for this selector (its breakpoint blocks win
      // after it); a breakpoint block goes after its last one. §30 — a nesting combination of a mode
      // at `rank` goes after that mode's (and outer modes') blocks and before an inner mode's, which then
      // wins on a shared element.
      const same = list.flatMap((n, i) => (n.selector === selector ? [i] : []));
      let after = -1;
      if (rank !== undefined) {
        list.forEach((n, i) => {
          const r = rankOf?.(n.selector);
          if (combinations.has(n) || (r !== undefined && r <= rank && !n.selector.includes(`="${RESET_MODE_VALUE}"]`))) after = i;
        });
        combinations.add(node);
      }
      list.splice(same.length ? (media ? same[same.length - 1] + 1 : same[0]) : after >= 0 ? after + 1 : list.length, 0, node);
    }
    if (!(name in node.variables)) {
      node.variables[name] = value;
      changed = true;
    }
  };
  for (const [selector, names] of written) {
    // §30 — with a nesting order, only single-mode blocks take copies (no combination of combinations).
    const rank = rankOf?.(selector);
    if (rankOf && rank === undefined) continue;
    // Every var whose chain reaches one this selector sets, minus the ones it sets itself.
    const found = new Set<string>();
    const queue = [...names];
    while (queue.length) {
      for (const user of users.get(queue.pop()!) ?? []) {
        if (found.has(user) || names.has(user)) continue;
        found.add(user);
        queue.push(user);
      }
    }
    for (const name of found) {
      const list = home.get(name)!;
      if (name in base) put(list, "", selector, name, base[name]);
      for (const [media, vars] of atMedia) if (name in vars) put(list, media, selector, name, vars[name]);
      // Its OS-preference value too: with the OS in dark and no `data-theme`, a moded subtree would
      // otherwise copy the light value. `:where()` keeps the block at this selector's weight, so it beats
      // the plain copy by order and an explicit `[data-theme]` around it still beats it.
      for (const os of osOf.values()) {
        if (!(name in os.values)) continue;
        // §32 — with a nesting order, a mode ordered outside the theme still has the OS preference around it
        // (it sits on `:root`).
        if (rankOf && !(rankOf(`[${attributeOf(os.selector)}="x"]`)! < rank!)) {
          const combined = rootCombination(os.selector, selector);
          if (combined) put(list, os.media, combined, name, os.values[name], rank);
          continue;
        }
        const inner = selectorParts(selector).filter(part => !part.startsWith(":root"));
        if (inner.length) put(list, os.media, inner.map(part => `:where(${os.selector}) ${part}`).join(", "), name, os.values[name], rank);
      }
      // Its value in another mode survives inside this subtree.
      for (const [other, values] of plainOf) {
        // Not a restore block (`[data-tone="default"]`): it recomputes on its own element already.
        if (other === selector || !(name in values) || other.includes(`="${RESET_MODE_VALUE}"]`)) continue;
        // §30 — with a nesting order, only a mode outside this one: an outer single-mode block.
        if (rankOf) {
          const outer = rankOf(other);
          if (outer === undefined) continue;
          // §32 — a mode nested inside this one, except the theme on the root, which is around everything.
          if (outer >= rank!) {
            const combined = rootCombination(other, selector);
            if (combined) put(list, "", combined, name, values[name], rank);
            continue;
          }
        }
        if (rankOf) {
          const combined = nestedCombination(other, selector);
          if (combined) put(list, "", combined, name, values[name], rank);
          continue;
        }
        const combined = new Set<string>();
        for (const outer of selectorParts(other)) {
          if (outer.startsWith(":root")) continue;
          for (const inner of selectorParts(selector)) {
            if (!inner.startsWith(":root")) combined.add(`${outer} ${inner}`);
            combined.add(`${outer}${inner}`);
          }
        }
        if (combined.size) put(list, "", [...combined].join(", "), name, values[name]);
      }
    }
    // §30 — with a nesting order, an outer mode's own value can reach this one where the base value
    // doesn't (dark `border: var(--accent-700)`, base `var(--neutral-200)`, a palette re-values the
    // accent): that var gets the outer mode's value inside this one too.
    if (!rankOf) continue;
    const reached = new Set([...names, ...found]);
    const reaches = (value: string): boolean => (value.match(/var\(--[\w-]+/g) ?? []).some(v => reached.has(v.slice(4)));
    const outerBlocks: Array<{ mode: string; media: string; selectors: string[]; values: Record<string, string> }> = [];
    // The OS blocks first: an explicit attribute, written after, beats them.
    for (const os of osOf.values()) {
      const inner = selectorParts(selector).filter(part => !part.startsWith(":root"));
      const nested = rankOf(`[${attributeOf(os.selector)}="x"]`)! < rank!;
      const combined = nested ? inner.map(part => `:where(${os.selector}) ${part}`).join(", ") : rootCombination(os.selector, selector);
      outerBlocks.push({ mode: attributeOf(os.selector), media: os.media, selectors: combined ? [combined] : [], values: os.values });
    }
    for (const [other, values] of plainOf) {
      const outer = rankOf(other);
      if (outer === undefined || other.includes(`="${RESET_MODE_VALUE}"]`)) continue;
      // §32 — the theme on the root, around a mode nested outside it.
      if (outer >= rank!) {
        const combined = rootCombination(other, selector);
        if (combined) outerBlocks.push({ mode: attributeOf(other), media: "", selectors: [combined], values });
        continue;
      }
      const combined = nestedCombination(other, selector);
      outerBlocks.push({ mode: attributeOf(other), media: "", selectors: combined ? [combined] : [], values });
    }
    const ownByMode = new Map<string, Set<string>>();
    for (const block of outerBlocks) {
      if (!block.selectors.length) continue;
      // Within the outer mode, a var whose value there reads (through that mode's values) one this mode moves.
      const own = new Set<string>();
      for (let grew = true; grew; ) {
        grew = false;
        // A var the outer block doesn't re-declare (the OS block has no copies) keeps its base value there.
        for (const name of new Set([...Object.keys(base), ...Object.keys(block.values)])) {
          const value = block.values[name] ?? base[name];
          if (own.has(name) || names.has(name) || found.has(name)) continue;
          if (reaches(value) || (value.match(/var\(--[\w-]+/g) ?? []).some(v => own.has(v.slice(4)))) {
            own.add(name);
            grew = true;
          }
        }
      }
      const set = ownByMode.get(block.mode) ?? new Set<string>();
      for (const name of own) set.add(name);
      ownByMode.set(block.mode, set);
    }
    // Every value of that mode, so the nearest one still wins (a light section on a dark OS).
    for (const block of outerBlocks) {
      if (!block.selectors.length) continue;
      for (const name of ownByMode.get(block.mode) ?? []) {
        put(home.get(name) ?? lists[0], block.media, block.selectors.join(", "), name, block.values[name] ?? base[name], rank);
      }
    }
  }
  return changed;
};

// ---------------------------------------------------------------------------
// Colors variable nodes
// ---------------------------------------------------------------------------

export type ColorsLoweringContext<TBreakpoint extends string = string> = {
  varName: VarNamer;
  /** The adapter's mode-attribute prefix (`modePrefix`). */
  modes?: ModeSelectorOptions;
  media: MediaDescriptor<TBreakpoint>;
  /** Formats a palette colour value for output (§20) — identity for `rgb`, else hex/oklch. */
  formatColor: (value: unknown) => string;
  /** §33 — `colorScheme: "light-dark"`: a colour's dark value is written with its light one, `light-dark(l, d)`. */
  lightDark?: boolean;
};

/**
 * A subsystem token-path → its uniform CSS variable name (§17): `[subsystem, property, variant, field]`
 * joined into a dotted path, then `varNameFromPath`. base = bare property (no `--base`); a variant and/or
 * a field append — `colors.primary` → `--<t>-colors-primary`, `colors.primary.dark` → `--…-primary-dark`,
 * `colors.primary.text` → `--…-primary-text`, and (dec.3) a variant's own extra
 * `colors.primary.loud.text` → `--…-primary-loud-text`.
 */
const subsystemVarName = (
  varName: VarNamer,
  subsystem: string,
  property: string,
  variant?: string,
  field?: string,
): string =>
  varName([subsystem, property, variant, field].filter(Boolean).join("."));

/**
 * Colors property tokens → `:root` variable node(s) + responsive media nodes. base →
 * `--<t>-colors-<name>`, `extras.text` → `--<t>-colors-<name>-text`, variants →
 * `--<t>-colors-<name>-<variant>`, all in Model order.
 */
export const deriveColorsVariableNodes = <TBreakpoint extends string = string>(
  properties: Record<string, PropertyModel>,
  ctx: ColorsLoweringContext<TBreakpoint>,
): CssVariablesNode[] => {
  const { varName, formatColor } = ctx;
  const nameFor = (property: string, variant?: string, field?: string): string =>
    subsystemVarName(varName, "colors", property, variant, field);
  const variables: Record<string, string> = {};

  for (const [name, model] of Object.entries(properties)) {
    if (model.base.external !== undefined) continue; // §W6b — parent owns the var; emit no definition
    variables[nameFor(name)] = formatColor(model.base.value);
    // §34 — every extra (`text`, `subtle`, …) → `--<t>-colors-<name>-<extra>`, as the mode blocks and the
    // variants already write them; only `text` used to be written here.
    for (const [ex, exRef] of Object.entries(model.extras ?? {})) {
      if (exRef.value != null && exRef.value !== "") variables[nameFor(name, undefined, ex)] = formatColor(exRef.value);
    }
    for (const [variant, v] of Object.entries(model.variants ?? {})) {
      variables[nameFor(name, variant)] = formatColor(v.base.value);
      // dec.3 — the variant's own extras → `--<t>-colors-<name>-<variant>-<extra>`.
      for (const [ex, exRef] of Object.entries(v.extras ?? {})) {
        if (exRef.value != null && exRef.value !== "") variables[nameFor(name, variant, ex)] = formatColor(exRef.value);
      }
    }
  }

  const formatResponsive = (ref: Ref): string => formatColor(ref.value);
  const byMode = collectColorsModes(properties, varName, formatColor);
  return assembleVariableNodes(variables, properties, ctx.media, nameFor, formatResponsive, byMode, ctx.modes, ctx.lightDark);
};

/**
 * Colors appearance-mode blocks (§10.3). For each palette colour's modes, re-declare the affected
 * base var names — `--<t>-colors-<name>` for the `base` field and `--<t>-colors-<name>-text` for the
 * `text` extra — with the mode value, grouped per mode into the dual media + `[data-theme]` blocks.
 */
const collectColorsModes = (
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
  formatColor: (value: unknown) => string,
): Map<string, Record<string, string>> => {
  const byMode = new Map<string, Record<string, string>>();
  for (const [name, model] of Object.entries(properties)) {
    if (!model.modes) continue;
    for (const entry of model.modes) {
      if (entry.mode === undefined) continue;
      const vars = modeVars(byMode, entry.mode);
      // WHERE — a `target` scopes the re-declaration onto that variant's var (`--colors-<name>-<target>`);
      // omit → the base var (byte-identical to the old field-map behaviour).
      const target = entry.target;
      const fields = entry.overrides ?? {};
      const baseRef = fields.base;
      if (baseRef && baseRef.value != null) {
        vars[subsystemVarName(varName, "colors", name, target)] = formatColor(baseRef.value);
      }
      for (const [field, ref] of Object.entries(fields)) {
        if (field === "base") continue;
        if (ref && ref.value != null && ref.value !== "") {
          vars[subsystemVarName(varName, "colors", name, target, field)] = formatColor(ref.value);
        }
      }
    }
  }
  return byMode;
};

/**
 * Build a `tokenPath → cssVarName` map for a subsystem's property tokens (base + `text` extras +
 * variants), each named uniformly via {@link varNameFromPath}, so the recipe lowering renders a
 * Model rule-set whose refs are token paths. Works for colors (with the `text` extra) and every
 * regular subsystem alike.
 */
const buildSubsystemPathToVar = (
  subsystem: string,
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
): Record<string, string> => {
  const map: Record<string, string> = {};
  for (const [name, model] of Object.entries(properties)) {
    // §W6b — an external token maps straight to the parent's var name, so refs lower to var(--…) verbatim.
    map[`${subsystem}.${name}`] = model.base.external ?? varName(`${subsystem}.${name}`);
    for (const [field, ref] of Object.entries(model.extras ?? {})) {
      if (ref?.value == null || ref.value === "") continue;
      map[`${subsystem}.${name}.${field}`] = varName(`${subsystem}.${name}.${field}`);
    }
    for (const [variant, v] of Object.entries(model.variants ?? {})) {
      map[`${subsystem}.${name}.${variant}`] = varName(`${subsystem}.${name}.${variant}`);
      for (const ex of Object.keys(v.extras ?? {})) {
        map[`${subsystem}.${name}.${variant}.${ex}`] = varName(`${subsystem}.${name}.${variant}.${ex}`);
      }
    }
  }
  return map;
};

// ---------------------------------------------------------------------------
// Raw-theme aliases → live var() links
// ---------------------------------------------------------------------------

/** A model Ref that is a plain alias (`ref`, no derivation chain, not external). */
const isAliasRef = (ref: Ref | undefined): ref is Ref & { ref: string } =>
  !!ref &&
  ref.ref !== undefined &&
  ref.fn === undefined &&
  (ref.modifiers === undefined || ref.modifiers.length === 0) &&
  ref.external === undefined;

const aliasValue = (ref: Ref & { ref: string }, pathToVar: Record<string, string>, varName: VarNamer): Ref => ({
  value: `var(${pathToVar[ref.ref] ?? varName(ref.ref)})`,
});

const inlineFields = (
  fields: Record<string, Ref> | undefined,
  pathToVar: Record<string, string>,
  varName: VarNamer,
): Record<string, Ref> | undefined => {
  if (!fields) return undefined;
  let next: Record<string, Ref> | undefined;
  for (const [key, ref] of Object.entries(fields)) {
    if (!isAliasRef(ref)) continue;
    next = next ?? { ...fields };
    next[key] = aliasValue(ref, pathToVar, varName);
  }
  return next;
};

/**
 * Rewrite every alias Ref (base, variants, extras, mode and responsive fields) into a literal
 * `var(--target)` value, so the variable lowering writes a live link instead of a copied value: the
 * alias then follows its target through modes, breakpoints and child-theme overrides. Properties
 * with no alias are returned by reference (byte-identical output).
 */
export const inlineAliasRefs = (
  properties: Record<string, PropertyModel>,
  pathToVar: Record<string, string>,
  varName: VarNamer,
): Record<string, PropertyModel> => {
  let out: Record<string, PropertyModel> | undefined;
  for (const [name, pm] of Object.entries(properties)) {
    if (name.includes("--")) continue; // structural config tokens keep their own ref lowering
    let next: PropertyModel | undefined;
    const edit = (): PropertyModel => (next = next ?? { ...pm });
    if (isAliasRef(pm.base)) edit().base = aliasValue(pm.base, pathToVar, varName);
    const extras = inlineFields(pm.extras, pathToVar, varName);
    if (extras) edit().extras = extras;
    if (pm.variants) {
      let variants: Record<string, VariantModel> | undefined;
      for (const [v, variant] of Object.entries(pm.variants)) {
        const base = isAliasRef(variant.base) ? aliasValue(variant.base, pathToVar, varName) : variant.base;
        const vExtras = inlineFields(variant.extras, pathToVar, varName);
        if (base === variant.base && !vExtras) continue;
        variants = variants ?? { ...pm.variants };
        variants[v] = { ...variant, base, ...(vExtras ? { extras: vExtras } : {}) };
      }
      if (variants) edit().variants = variants;
    }
    for (const key of ["modes", "responsive"] as const) {
      const list = pm[key];
      if (!list) continue;
      let changed: PropertyOverride[] | undefined;
      list.forEach((entry, i) => {
        let fields = inlineFields(entry.overrides, pathToVar, varName);
        // A breakpoint entry's `ref` names a same-property variant (`"hover"`) or, dotted, any token
        // (`"colors.other"`): the dotted form links to that token's variable, like an alias.
        const crossRef = key === "responsive" && typeof entry.ref === "string" && entry.ref.includes(".") ? entry.ref : undefined;
        if (crossRef) fields = { ...(fields ?? entry.overrides), base: aliasValue({ ref: crossRef }, pathToVar, varName) };
        if (!fields) return;
        changed = changed ?? [...list];
        const { ref: _ref, ...rest } = entry;
        changed[i] = { ...(crossRef ? rest : entry), overrides: fields } as PropertyOverride;
      });
      if (changed) edit()[key] = changed;
    }
    if (!next) continue;
    out = out ?? { ...properties };
    out[name] = next;
  }
  return out ?? properties;
};

/** `tokenPath → cssVarName` for every subsystem at once, so an alias can point across subsystems. */
export const buildAllPathToVar = (model: ThemeModel, varName: VarNamer): Record<string, string> => {
  const map: Record<string, string> = {};
  for (const [subsystem, sub] of Object.entries(model.subsystems)) {
    if (sub.properties) Object.assign(map, buildSubsystemPathToVar(subsystem, sub.properties, varName));
  }
  return map;
};

export const buildColorsPathToVar = (
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
): Record<string, string> => buildSubsystemPathToVar("colors", properties, varName);

// ---------------------------------------------------------------------------
// Regular subsystems (typography / effects): base + variants only
// ---------------------------------------------------------------------------

type RegularVariableSpec = {
  /** `:root` value formatting — reads the whole {@link Ref} (value / struct / resolved `unit`). */
  formatRoot: (propertyKey: string, ref: Ref) => string;
  /** Responsive value formatting (defaults to {@link dimensionCss}). */
  formatResponsive?: (ref: Ref) => string;
};

type RegularLoweringContext<TBreakpoint extends string = string> = {
  varName: VarNamer;
  media: MediaDescriptor<TBreakpoint>;
  /** The adapter's mode-attribute prefix (`modePrefix`). */
  modes?: ModeSelectorOptions;
};

/**
 * Regular subsystem properties → variable node(s) (§17 uniform naming). Each `(property, variant)`
 * names `--<t>-<subsystem>-<property>[-<variant>]` with the subsystem's value formatting (base first,
 * then authored variants, matching the token-map order). Responsive overrides + modes reuse the name.
 */
const deriveRegularVariableNodes = <TBreakpoint extends string = string>(
  subsystem: string,
  properties: Record<string, PropertyModel>,
  ctx: RegularLoweringContext<TBreakpoint>,
  spec: RegularVariableSpec,
): CssVariablesNode[] => {
  const { varName } = ctx;
  const nameFor: ResolveVariableName = (property, variant, field) =>
    subsystemVarName(varName, subsystem, property, variant, field);

  const variables: Record<string, string> = {};
  for (const [name, model] of Object.entries(properties)) {
    if (model.base.external !== undefined) continue; // §W6b — parent owns the var; emit no definition
    variables[nameFor(name)] = spec.formatRoot(name, model.base);
    for (const [variant, v] of Object.entries(model.variants ?? {})) {
      variables[nameFor(name, variant)] = spec.formatRoot(name, v.base);
      // dec.3 — the variant's own extras → `--<t>-<subsystem>-<name>-<variant>-<extra>`.
      for (const [ex, exRef] of Object.entries(v.extras ?? {})) {
        variables[nameFor(name, variant, ex)] = spec.formatRoot(name, exRef);
      }
    }
  }

  const formatResponsive = spec.formatResponsive ?? dimensionCss;
  const byMode = collectRegularModes(properties, (key, variant) => nameFor(key, variant), spec.formatRoot);
  return assembleVariableNodes(variables, properties, ctx.media, nameFor, formatResponsive, byMode, ctx.modes);
};

/**
 * Regular-subsystem appearance-mode blocks (§10.3). Regular subsystems own no extras, so a mode
 * redefines only the property's base var (via the same `formatRoot` formatting the base emit uses);
 * any non-base mode field is ignored. Grouped per mode into the dual media/attr blocks.
 */
const collectRegularModes = (
  properties: Record<string, PropertyModel>,
  varNameFor: (property: string, variant?: string) => string,
  formatRoot: (propertyKey: string, ref: Ref) => string,
): Map<string, Record<string, string>> => {
  const byMode = new Map<string, Record<string, string>>();
  for (const [name, model] of Object.entries(properties)) {
    if (!model.modes) continue;
    for (const entry of model.modes) {
      if (entry.mode === undefined) continue;
      const baseRef = entry.overrides?.base;
      if (baseRef == null || (baseRef.struct == null && baseRef.value == null)) continue;
      // WHERE — a `target` scopes onto that variant's var; omit → the base var.
      modeVars(byMode, entry.mode)[varNameFor(name, entry.target)] = formatRoot(name, baseRef);
    }
  }
  return byMode;
};

/** Build a `tokenPath → cssVarName` map for a regular subsystem (uniform naming). */
const buildRegularPathToVar = (
  subsystem: string,
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
): Record<string, string> => buildSubsystemPathToVar(subsystem, properties, varName);

// --- Typography ---

/**
 * Typography property tokens → `:root` variable node(s). Length leaves (`fontSize`, `letterSpacing`)
 * carry a resolved `unit` from the §21 pass; unit-less numbers (`fontWeight`, `lineHeight` when un-unitted)
 * and strings (`fontFamily`) stringify raw — {@link dimensionCss} does both.
 */
export const deriveTypographyVariableNodes = <TBreakpoint extends string = string>(
  properties: Record<string, PropertyModel>,
  ctx: RegularLoweringContext<TBreakpoint>,
): CssVariablesNode[] =>
  deriveRegularVariableNodes("typography", properties, ctx, {
    formatRoot: (_propertyKey, ref) => dimensionCss(ref),
  });

export const buildTypographyPathToVar = (
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
): Record<string, string> => buildRegularPathToVar("typography", properties, varName);

// --- Effects ---

// --- Structured effects value composition (§15) ---
// The Model carries shadow/transition values as structure (`Ref.struct`); the CSS adapter is where
// they become CSS text. A layer/part's `color` is a `colors.*` token path → `var(--…)` via the
// global path→var map (colors processed before effects — the §14.4 cross-subsystem watch-point).
// Shadow geometry fields carry a resolved unit (§21) — `shadowDimCss`; an absent (required) offset
// defaults to `0` in the layer's unit ({@link layerUnit}), so a drop-shadow stays `0px …` not `0 …`.

/** Resolve a shadow layer's `colors.*` color ref → `var(--…)`; falls back to the raw path if unmapped.
 *  Translucency lives in the referenced colour (an `alpha` colour variant — §13.3), not here. */
const resolveColorRef = (color: string, pathToVar: Record<string, string>): string => {
  const varName = pathToVar[color];
  return varName ? `var(${varName})` : color;
};

/** The layer's shared length unit — read from the first resolved geometry field; `px` if none resolved. */
const layerUnit = (layer: ShadowLayer): string => {
  for (const field of [layer.offsetX, layer.offsetY, layer.blur, layer.spread]) {
    if (field !== undefined && typeof field !== "number") return field.unit;
  }
  return "px";
};

/** Compose one structured shadow layer → CSS `[inset] <x> <y> [blur] [spread] [color]` (§21 units). */
const composeShadowLayer = (
  layer: ShadowLayer,
  pathToVar: Record<string, string>,
): string => {
  const zero = `0${layerUnit(layer)}`;
  const len = (dim: ShadowDimension | undefined): string => (dim === undefined ? zero : shadowDimCss(dim));
  const parts: string[] = [];
  if (layer.inset) parts.push("inset");
  parts.push(len(layer.offsetX), len(layer.offsetY));
  // `spread` is only valid after a `blur` slot — emit `blur` (default 0) when spread is present.
  if (layer.spread != null) parts.push(len(layer.blur), len(layer.spread));
  else if (layer.blur != null) parts.push(len(layer.blur));
  if (layer.color) parts.push(resolveColorRef(layer.color, pathToVar));
  return parts.join(" ");
};

/** Compose a shadow value (one or more layers) → a comma-joined `box-shadow` string. */
const composeShadow = (
  layers: ShadowLayer[],
  pathToVar: Record<string, string>,
): string => layers.map(layer => composeShadowLayer(layer, pathToVar)).join(", ");

/** Compose one structured transition part → CSS `<property> <duration>ms [timing] [delay]ms`. */
const composeTransitionPart = (part: TransitionPart): string => {
  const parts: string[] = [part.property];
  // A bare `delay` needs a `duration` slot ahead of it (CSS reads the first time as duration).
  if (part.duration != null || part.delay != null) parts.push(`${part.duration ?? 0}ms`);
  if (part.timingFunction) parts.push(part.timingFunction);
  if (part.delay != null) parts.push(`${part.delay}ms`);
  return parts.join(" ");
};

/** Compose a transition value (one or more parts) → a comma-joined `transition` string. */
const composeTransition = (parts: TransitionPart[]): string =>
  parts.map(composeTransitionPart).join(", ");

/** Compose one structured gradient (§27) → `linear-gradient(…)` / `radial-gradient(…)` / `conic-gradient(…)`.
 *  Stop colours resolve through the global path→var map (`transparent` passes through). */
const composeGradientLayer = (layer: GradientLayer, pathToVar: Record<string, string>): string => {
  const at = layer.position ? `at ${layer.position[0]}% ${layer.position[1]}%` : undefined;
  const lead =
    layer.type === "linear"
      ? `${layer.angle ?? 180}deg`
      : layer.type === "radial"
        ? [layer.shape, at].filter(Boolean).join(" ")
        : [layer.angle !== undefined ? `from ${layer.angle}deg` : undefined, at].filter(Boolean).join(" ");
  const stops = layer.stops.map(stop => {
    const color = resolveColorRef(stop.color, pathToVar);
    return stop.at !== undefined ? `${color} ${stop.at}%` : color;
  });
  return `${layer.type}-gradient(${[lead, ...stops].filter(Boolean).join(", ")})`;
};

/** Compose a gradient value (one or more layers, first on top) → a comma-joined `background-image`. */
const composeGradient = (layers: GradientLayer[], pathToVar: Record<string, string>): string =>
  layers.map(layer => composeGradientLayer(layer, pathToVar)).join(", ");

/** True for a structured gradient value (its layers carry `stops`). */
const isGradientStruct = (value: readonly unknown[]): boolean => {
  const first = value[0];
  return !!first && typeof first === "object" && "stops" in first;
};

/** Compose a structured effects value → CSS by property (`transitions`, `gradient`, else shadow). */
const composeEffectsStruct = (
  propertyKey: string,
  value: readonly unknown[],
  pathToVar: Record<string, string>,
): string =>
  propertyKey === "transitions"
    ? composeTransition(value as TransitionPart[])
    : propertyKey === "gradient" || isGradientStruct(value)
      ? composeGradient(value as GradientLayer[], pathToVar)
      : composeShadow(value as ShadowLayer[], pathToVar);

/**
 * Compose a structured effects value without a property key (the responsive path, where only the
 * value is in hand): a transition part carries a `property` field; a shadow layer does not.
 */
const composeEffectsStructAuto = (
  value: readonly unknown[],
  pathToVar: Record<string, string>,
): string => {
  const first = value[0];
  const isTransition = !!first && typeof first === "object" && "property" in first;
  if (isTransition) return composeTransition(value as TransitionPart[]);
  if (isGradientStruct(value)) return composeGradient(value as GradientLayer[], pathToVar);
  return composeShadow(value as ShadowLayer[], pathToVar);
};

/**
 * Effects property tokens → `:root` variable node(s). `blur` carries a resolved length unit (§21);
 * `shadow` / `transitions` compose from their structured {@link Ref.struct} value (§15) into CSS text —
 * a layer/part `color` ref resolves via `ctx.pathToVar` (the global map, colors already merged); the
 * scalars (`opacity` / `zIndex`) are unit-less. {@link dimensionCss} covers blur + the unit-less scalars.
 */
export const deriveEffectsVariableNodes = <TBreakpoint extends string = string>(
  properties: Record<string, PropertyModel>,
  ctx: RegularLoweringContext<TBreakpoint> & { pathToVar?: Record<string, string> },
): CssVariablesNode[] => {
  const pathToVar = ctx.pathToVar ?? {};
  return deriveRegularVariableNodes("effects", properties, ctx, {
    formatRoot: (propertyKey, ref) =>
      ref.struct ? composeEffectsStruct(propertyKey, ref.struct, pathToVar) : dimensionCss(ref),
    formatResponsive: ref =>
      ref.struct ? composeEffectsStructAuto(ref.struct, pathToVar) : dimensionCss(ref),
  });
};

export const buildEffectsPathToVar = (
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
): Record<string, string> => buildRegularPathToVar("effects", properties, varName);

// --- Borders (§14) ---

/**
 * Borders property tokens → `:root` variable node(s). width/offset/radius carry a resolved length unit
 * (§21); `style` (a keyword string) has no unit. {@link dimensionCss} covers both.
 */
export const deriveBordersVariableNodes = <TBreakpoint extends string = string>(
  properties: Record<string, PropertyModel>,
  ctx: RegularLoweringContext<TBreakpoint>,
): CssVariablesNode[] =>
  deriveRegularVariableNodes("borders", properties, ctx, {
    formatRoot: (_propertyKey, ref) => dimensionCss(ref),
  });

export const buildBordersPathToVar = (
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
): Record<string, string> =>
  buildRegularPathToVar("borders", properties, varName);

// --- Animation (§10.2) ---

/** Motion-token keys whose numeric value formats as a `<n>ms` time. `easing` stays a raw string. */
const MS_ANIMATION_KEYS = new Set(["duration", "delay"]);

const formatMs = (value: unknown): string => (typeof value === "number" ? `${value}ms` : str(value));

/** Animation motion tokens (duration/easing/delay) → `:root` variable node(s). Numeric durations/delays
 *  format as ms (time, not length — animation is outside the §21 length registry, so no `unit` is baked). */
export const deriveAnimationVariableNodes = <TBreakpoint extends string = string>(
  properties: Record<string, PropertyModel>,
  ctx: RegularLoweringContext<TBreakpoint>,
): CssVariablesNode[] =>
  deriveRegularVariableNodes("animation", properties, ctx, {
    formatRoot: (propertyKey, ref) =>
      typeof ref.value === "number" && MS_ANIMATION_KEYS.has(propertyKey) ? `${ref.value}ms` : str(ref.value),
    formatResponsive: ref => formatMs(ref.value),
  });

export const buildAnimationPathToVar = (
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
): Record<string, string> => buildRegularPathToVar("animation", properties, varName);

// --- Layout ---

/** A structural-config property key (`columns--size`, `container--inset`) vs a regular one (`spacing`). */
const isLayoutConfigKey = (key: string): boolean => key.includes("--");

/** Split layout's merged property map into the regular tokens and the structural-config tokens (order kept). */
export const splitLayoutProperties = (
  properties: Record<string, PropertyModel>,
): { regular: Record<string, PropertyModel>; config: Record<string, PropertyModel> } => {
  const regular: Record<string, PropertyModel> = {};
  const config: Record<string, PropertyModel> = {};
  for (const [key, model] of Object.entries(properties)) {
    if (isLayoutConfigKey(key)) config[key] = model;
    else regular[key] = model;
  }
  return { regular, config };
};

/**
 * Layout regular property tokens → `:root` variable node(s). spacing/gutters carry a resolved length
 * unit (§21); `aspectRatio` is unit-less. {@link dimensionCss} covers both.
 */
export const deriveLayoutVariableNodes = <TBreakpoint extends string = string>(
  properties: Record<string, PropertyModel>,
  ctx: RegularLoweringContext<TBreakpoint>,
): CssVariablesNode[] =>
  deriveRegularVariableNodes("layout", properties, ctx, {
    formatRoot: (_propertyKey, ref) => dimensionCss(ref),
  });

/** The fixed layout knobs that always get a canonical base var name, even when unauthored. */
const LAYOUT_BASE_KEYS = ["spacing", "gutters", "aspectRatio"] as const;

/**
 * A `tokenPath → cssVarName` map for the whole layout subsystem — regular tokens via the uniform
 * naming (`layout.spacing.relaxed` → `--<t>-layout-spacing-relaxed`) **and** structural-config
 * tokens (`layout.container--inset` → `--<t>-layout-container-inset`), so the structural rule
 * declarations (which reference config tokens by path) resolve to the config `:root` var names.
 */
export const buildLayoutPathToVar = (
  properties: Record<string, PropertyModel>,
  varName: VarNamer,
): Record<string, string> => {
  const { regular, config } = splitLayoutProperties(properties);
  const map = buildRegularPathToVar("layout", regular, varName);
  // Seed the canonical base names for the fixed layout knobs (spacing/gutters/aspectRatio) so a
  // structural declaration referencing a base token (`layout.spacing`) always resolves to its var
  // name — even when no such property is authored (the default container with an empty `layout: {}`
  // references `layout.spacing`; the OLD generator hardcoded `var(--…-layout-spacing--base)`). For a
  // theme that DOES author these, the value is identical to the regular map entry — a no-op.
  for (const key of LAYOUT_BASE_KEYS) {
    const path = `layout.${key}`;
    if (!(path in map)) map[path] = varName(path);
  }
  for (const key of Object.keys(config)) {
    map[`layout.${key}`] = varName(`layout.${key}`);
  }
  return map;
};

/**
 * Layout structural-config tokens → `:root` variable node(s), one node per config group
 * (`columns`, `container`), grouped by the key's leading `<group>--` segment in first-seen order.
 * Each var is `--<t>-layout-<key>` (uniform); its value is the literal or a `var(--…)` (via
 * `pathToVar`) — so `--<t>-layout-columns-gutter: var(--<t>-layout-gutters)`.
 */
export const deriveLayoutConfigVariableNodes = (
  config: Record<string, PropertyModel>,
  ctx: { varName: VarNamer; pathToVar: Record<string, string> },
): CssVariablesNode[] => {
  const byGroup = new Map<string, Record<string, string>>();
  for (const [key, model] of Object.entries(config)) {
    const group = key.split("--")[0];
    let vars = byGroup.get(group);
    if (!vars) {
      vars = {};
      byGroup.set(group, vars);
    }
    vars[ctx.varName(`layout.${key}`)] = String(refToStyleValue(model.base, ctx.pathToVar));
  }
  return Array.from(byGroup.values(), (variables): CssVariablesNode => ({
    kind: "variables",
    selector: ":root",
    variables,
  }));
};

// ---------------------------------------------------------------------------
// Container rule lowering (two-pass: bases in reverse, medias forward)
// ---------------------------------------------------------------------------

/**
 * Lower a container {@link RuleSetGroup} to `CssRuleNode[]`. Unlike `lowerRecipeGroup` (which
 * interleaves base + medias per variant), the container generator emitted **all bases first**
 * (via `unshift`, so reverse of processing order) then **all medias** (forward). Reproduce that:
 * pass 1 emits base rules in reverse group order; pass 2 emits media overrides in forward order.
 * Byte-identical to the old `deriveContainerRules`, without the reverse node↔rule-set codec.
 */
export const lowerContainerGroup = <TBreakpoint extends string = string>(
  group: RuleSetGroup,
  options: LowerRecipeGroupOptions<TBreakpoint>,
): LowerRecipeGroupResult => {
  const { media, selectorBuilder, pathToVar } = options;
  const entries = Object.entries(group);
  const variants: Record<string, string> = {};
  for (const [name] of entries) variants[name] = selectorBuilder(name);

  const baseNodes: CssRuleNode[] = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const [name, ruleSet] = entries[i];
    const declarations = declarationsFromRefs(ruleSet.declarations, pathToVar);
    if (declarations.length) baseNodes.push({ kind: "rule", selector: selectorBuilder(name), declarations });
  }

  const mediaNodes: CssRuleNode[] = [];
  for (const [name, ruleSet] of entries) {
    for (const override of ruleSet.overrides) {
      if (isStateCondition(override) || !override.breakpoint) continue;
      const mediaQuery = resolveMediaQuery(
        media,
        override.breakpoint as TBreakpoint,
        (override.query ?? "exact") as MediaVariant,
        override.orientation,
      );
      if (!mediaQuery) continue;
      const declarations = declarationsFromRefs(override.declarations ?? {}, pathToVar);
      if (!declarations.length) continue;
      mediaNodes.push({ kind: "rule", selector: selectorBuilder(name), media: mediaQuery, declarations });
    }
  }

  return { nodes: [...baseNodes, ...mediaNodes], variants };
};

// ---------------------------------------------------------------------------
// Recipe rule lowering (forward: Model rule-sets → CssRuleNode[])
// ---------------------------------------------------------------------------

/** A declaration ref → its CSS value: a `var(--…)` (via `pathToVar`), optionally wrapped; else the literal. */
const refToStyleValue = (ref: Ref, pathToVar: Record<string, string>): string | number => {
  if (ref.join) return ref.join.map(part => refToStyleValue(part, pathToVar)).join("");
  if (ref.local !== undefined) return `var(${pathToVar[ref.local] ?? ref.local})`;
  if (ref.ref === undefined) return ref.value as string | number;
  const v = `var(${pathToVar[ref.ref] ?? ref.ref})`;
  return ref.wrap ? `${ref.wrap}(${v})` : v;
};

const declarationsFromRefs = (
  decls: Record<string, Ref>,
  pathToVar: Record<string, string>,
): CssDeclaration[] =>
  // A component-local variable is set under its address, which `pathToVar` names like a token's.
  Object.entries(decls).map(([property, ref]) => ({ property: pathToVar[property] ?? property, value: refToStyleValue(ref, pathToVar) }));

// ---------------------------------------------------------------------------
// Globals lowering (§9) — preset `kind:"reset"` (`:where(sel)`) + themed `kind:"globals"` elements
// ---------------------------------------------------------------------------

/**
 * Suffix each comma-part of a raw selector (`h1,h2` + `.subtle` → `h1.subtle,h2.subtle`; `a` +
 * `:hover` → `a:hover`). Applies a variant class or a state pseudo to every element in a grouped
 * selector, not just the last — so a globals variant/state on `h1,h2` scopes both.
 */
const suffixSelector = (selector: string, suffix: string): string =>
  selector
    .split(",")
    .map(part => `${part.trim()}${suffix}`)
    .join(",");

/**
 * Lower one preset `kind:"reset"` rule-set → a specificity-0 `:where(sel) { … }` node. Literal
 * declarations pass through; token-path refs resolve via `globalPathToVar`, and an unresolved ref is
 * **dropped** (the opportunistic `defaults` `h1`–`h6` heading map / `static` layer — a ratio-less
 * theme drops the missing scale step). Never throws — the throw policy lives on themed elements.
 */
const lowerResetRuleSet = (
  ruleSet: RuleSet,
  globalPathToVar: Record<string, string>,
): CssRuleNode[] => {
  const selector = ruleSet.selector;
  if (!selector) return [];
  const declarations: CssDeclaration[] = [];
  for (const [property, ref] of Object.entries(ruleSet.declarations)) {
    if (ref.ref === undefined) {
      declarations.push({ property, value: ref.value as string | number });
      continue;
    }
    const varName = globalPathToVar[ref.ref];
    if (varName) declarations.push({ property, value: `var(${varName})` });
    // else drop: the scale step / token isn't present → omit this declaration.
  }
  return declarations.length ? [{ kind: "rule", selector: `:where(${selector})`, declarations }] : [];
};

/**
 * Emit one themed rule (a globals element base, or one of its variants) at `selector`: the base
 * declarations, its breakpoint-only overrides as `@media` blocks, then its state overrides as
 * `selector:state` rules (canonical order, source-order-last so they win), then container overrides.
 * Refs are validated up-front in `createTheme` (`validateGlobalsRefs`), so `declarationsFromRefs`
 * lowers them without a per-adapter throw.
 */
const emitGlobalsRule = <TBreakpoint extends string>(
  nodes: CssRuleNode[],
  selector: string,
  declarations: Record<string, Ref>,
  overrides: RuleSetOverride[],
  pathToVar: Record<string, string>,
  media: MediaDescriptor<TBreakpoint>,
  containers: ContainerDescriptors | undefined,
  modes?: ModeSelectorOptions,
): void => {
  const base = declarationsFromRefs(declarations, pathToVar);
  if (base.length) nodes.push({ kind: "rule", selector, declarations: base });

  for (const override of overrides) {
    if (isStateCondition(override) || override.container !== undefined || !override.breakpoint) continue;
    const mediaQuery = resolveMediaQuery(
      media,
      override.breakpoint as TBreakpoint,
      (override.query ?? "exact") as MediaVariant,
      override.orientation,
    );
    if (!mediaQuery) continue;
    const decls = declarationsFromRefs(override.declarations ?? {}, pathToVar);
    if (decls.length) nodes.push({ kind: "rule", selector, media: mediaQuery, declarations: decls });
  }

  const stateOverrides = overrides.filter(isStateCondition);
  for (const override of orderStateOverrides(stateOverrides)) {
    const decls = declarationsFromRefs(override.declarations ?? {}, pathToVar);
    if (!decls.length) continue;
    const mediaQuery = override.breakpoint
      ? resolveMediaQuery(
          media,
          override.breakpoint as TBreakpoint,
          (override.query ?? "exact") as MediaVariant,
          override.orientation,
        )
      : "";
    // One rule per suffix: a vendor pseudo-element family (`range-thumb`) is written as separate rules.
    for (const stateSelector of conditionSuffixes(override, modes) ?? []) {
      const node: CssRuleNode = { kind: "rule", selector: suffixSelector(selector, stateSelector), declarations: decls };
      if (mediaQuery) node.media = mediaQuery;
      nodes.push(node);
    }
  }

  for (const override of overrides) {
    if (!override.container) continue;
    const query = containerQueryFor(override, containers);
    if (!query) continue;
    const decls = declarationsFromRefs(override.declarations ?? {}, pathToVar);
    if (!decls.length) continue;
    nodes.push({ kind: "rule", selector, media: query, declarations: decls });
  }
};

/**
 * Lower the globals subsystem's rule-set groups to `CssRuleNode[]`. Two kinds coexist:
 *  - `kind:"reset"` (preset `static` / `defaults`) → specificity-0 `:where(sel)` (drop policy).
 *  - `kind:"globals"` (themed `elements`) → a bare `sel { … }` at a higher tier, its `states` /
 *    `responsive` overrides, and each delta-only variant as a self-scoped `sel.<variant>` rule.
 * Groups render in insertion order (`static` → `defaults` → `elements`).
 */
export const lowerGlobalsGroups = <TBreakpoint extends string>(
  ruleSets: Record<string, RuleSetGroup>,
  globalPathToVar: Record<string, string>,
  media: MediaDescriptor<TBreakpoint>,
  containers?: ContainerDescriptors,
  modes?: ModeSelectorOptions,
): CssRuleNode[] => {
  const nodes: CssRuleNode[] = [];
  for (const ruleSetGroup of Object.values(ruleSets)) {
    for (const ruleSet of Object.values(ruleSetGroup)) {
      if (ruleSet.kind === "globals") {
        const selector = ruleSet.selector;
        if (!selector) continue;
        emitGlobalsRule(nodes, selector, ruleSet.declarations, ruleSet.overrides, globalPathToVar, media, containers, modes);
        for (const [variantName, variant] of Object.entries(ruleSet.variants ?? {})) {
          const variantSelector = suffixSelector(selector, `.${variantName}`);
          emitGlobalsRule(nodes, variantSelector, variant.declarations, variant.overrides, globalPathToVar, media, containers, modes);
        }
      } else {
        nodes.push(...lowerResetRuleSet(ruleSet, globalPathToVar));
      }
    }
  }
  return nodes;
};

// ---------------------------------------------------------------------------
// Container context declaration (§10.5) — `.<prefix>-cq-<name> { container-type; container-name }`
// ---------------------------------------------------------------------------

/**
 * Lower the theme's `containers` config to the utility classes that establish each named containment
 * context: `.<classPrefix>-cq-<name> { container-type: <type>; container-name: <name>; }` (§10.5 D4).
 * A distinct `cq` segment avoids colliding with layout's `.<prefix>-container` max-width wrapper. Put
 * on a wrapper element; the recipe's `@container <name> (…)` rules then respond to it. The context
 * class routes through `containerClass` (§7B `kind:"container"`), so a naming override remaps it
 * consistently with `theme.classes.containers.context.<name>`.
 */
export const deriveContainerContextNodes = (
  containers: Record<string, ContainerModel> | undefined,
  containerClass: (name: string) => string,
): CssRuleNode[] => {
  const nodes: CssRuleNode[] = [];
  for (const [name, container] of Object.entries(containers ?? {})) {
    nodes.push({
      kind: "rule",
      selector: `.${containerClass(name)}`,
      declarations: [
        { property: "container-type", value: container.type },
        { property: "container-name", value: name },
      ],
    });
  }
  return nodes;
};

// --- State → selector table + canonical ordering ---

/** State name → selector suffix (canonical order) — the shared CSS-family table in `adapter-kit`. */
export const CSS_STATE_SELECTORS: Readonly<Record<string, string>> = STATE_SELECTORS;

/** The states the CSS adapter can render (the validation set for recipe normalization). */
export const CSS_KNOWN_STATES: ReadonlyArray<string> = KNOWN_STATES;

/** Pseudo-element name → selector(s) — the shared table; a vendor family is written as separate rules. */
export const CSS_PSEUDO_SELECTORS: Readonly<Record<string, readonly string[]>> = PSEUDO_SELECTORS;

/** The pseudo-element names this adapter renders (core validates `pseudo` blocks against it). */
export const CSS_KNOWN_PSEUDOS: ReadonlyArray<string> = KNOWN_PSEUDOS;

const STATE_ORDER: Record<string, number> = Object.fromEntries(KNOWN_STATES.map((name, i) => [name, i]));

/** §32 — a utility's media condition. */
const ENV_MEDIA: Record<string, string> = {
  print: "@media print",
  "motion-reduce": "@media (prefers-reduced-motion: reduce)",
  "motion-safe": "@media (prefers-reduced-motion: no-preference)",
};

/**
 * §32 — a utility override's selectors and media, one entry per rule: a mode around the element (on it or an
 * ancestor; the theme also by the OS), a marked parent (`group`) or earlier sibling (`peer`) in a state, and a
 * media condition. `undefined` when the override carries none of these.
 */
const utilityConditionRules = (
  override: RuleSetOverride,
  selector: string,
  baseMedia: string,
  modes: ModeSelectorOptions | undefined,
  markerClass: ((marker: "group" | "peer") => string) | undefined,
): Array<{ selector: string; media: string }> | undefined => {
  if (override.around === undefined && override.env === undefined && override.marker === undefined) return undefined;
  const withMedia = (extra: string | undefined): string => (!extra ? baseMedia : baseMedia ? combineMedia(baseMedia, extra) : extra);
  const media = withMedia(override.env ? ENV_MEDIA[override.env] : undefined);
  let target = selector;
  if (override.marker) {
    const own = override.state === undefined ? "" : (stateSelectorOf(override.state) ?? "");
    const marker = `.${markerClass ? markerClass(override.marker) : override.marker}${own}`;
    target = override.marker === "group" ? `${marker} ${selector}` : `${marker} ~ ${selector}`;
  } else if (override.state !== undefined) {
    target = `${selector}${stateSelectorOf(override.state) ?? ""}`;
  }
  if (override.around === undefined) return [{ selector: target, media }];
  const attribute = modeSelectorOf(override.around, modes);
  const rules = [{ selector: `:where(${attribute}) ${target}, ${target}:where(${attribute})`, media }];
  // The theme follows the OS too, unless the page asks for the other value.
  const osMedia = isThemeMode(override.around) ? MODE_MEDIA[override.around] : undefined;
  if (osMedia) rules.unshift({ selector: `:where(${modeOsSelector(override.around, modes)}) ${target}`, media: withMedia(osMedia) });
  return rules;
};

const deriveStateNodes = <TBreakpoint extends string>(
  ruleSet: RuleSet,
  selector: string,
  media: MediaDescriptor<TBreakpoint>,
  pathToVar: Record<string, string>,
  modes?: ModeSelectorOptions,
  markerClass?: (marker: "group" | "peer") => string,
): CssRuleNode[] => {
  // dec.8 — `target`ed state overrides emit against a SIBLING selector, appended last by the caller
  // so they win; the base state rules here are the un-targeted ones (byte-identical to before).
  const stateOverrides = ruleSet.overrides.filter(o => isStateCondition(o) && !o.target && !o.within);
  if (!stateOverrides.length) return [];

  const nodes: CssRuleNode[] = [];
  for (const override of orderStateOverrides(stateOverrides)) {
    const declarations = declarationsFromRefs(override.declarations ?? {}, pathToVar);
    if (!declarations.length) continue;

    const mediaQuery = override.breakpoint
      ? resolveMediaQuery(
          media,
          override.breakpoint as TBreakpoint,
          (override.query ?? "exact") as MediaVariant,
          override.orientation,
        )
      : "";

    // §32 — a utility's mode, media or marker condition.
    const utilityRules = utilityConditionRules(override, selector, mediaQuery, modes, markerClass);
    if (utilityRules) {
      for (const rule of utilityRules) {
        const node: CssRuleNode = { kind: "rule", selector: rule.selector, declarations };
        if (rule.media) node.media = rule.media;
        nodes.push(node);
      }
      continue;
    }

    // One rule per suffix: a vendor pseudo-element family (`range-thumb`) is written as separate rules.
    for (const stateSelector of conditionSuffixes(override, modes) ?? []) {
      const node: CssRuleNode = { kind: "rule", selector: `${selector}${stateSelector}`, declarations };
      if (mediaQuery) node.media = mediaQuery;
      nodes.push(node);
    }
  }
  return nodes;
};

export type LowerRecipeGroupOptions<TBreakpoint extends string = string> = {
  media: MediaDescriptor<TBreakpoint>;
  selectorBuilder: (variantName: string) => string;
  pathToVar: Record<string, string>;
  /** Container-query descriptors (§10.5) — resolve a `{ container, size, query }` override → `@container …`. */
  containers?: ContainerDescriptors;
  /** The adapter's mode-attribute prefix (`modePrefix`) for recipe mode rules. */
  modes?: ModeSelectorOptions;
  /** components: another component's `within` (`components:rating.root`) → the selectors of that
   *  recipe and each of its variants; `undefined` when it names no recipe. */
  crossWithin?: (within: string) => string[] | undefined;
  /** §32, utilities: the class a `group-<state>` / `peer-<state>` utility reads its state from. */
  markerClass?: (marker: "group" | "peer") => string;
};

/**
 * Resolve a container override's `{ container, size, query }` to its `@container <name> (…)` prelude
 * via the container descriptors, or `""` when the container/size/descriptors are absent (§10.5).
 */
const containerQueryFor = (
  override: RuleSetOverride,
  containers: ContainerDescriptors | undefined,
): string => {
  if (!override.container || !override.size) return "";
  const descriptor = containers?.[override.container];
  if (!descriptor) return "";
  const query = (override.query ?? "min") as MediaVariant;
  return descriptor[query](override.size);
};

export type LowerRecipeGroupResult = {
  nodes: CssRuleNode[];
  variants: Record<string, string>;
};

/**
 * A Model recipe {@link RuleSetGroup} → recipe `CssRuleNode[]` (+ variant → selector map).
 * Forward lowering: base + breakpoint-conditioned overrides render first (per variant), then
 * state (+ state×breakpoint) overrides append as `:state` rules so they win by source order.
 */
export const lowerRecipeGroup = <TBreakpoint extends string = string>(
  group: RuleSetGroup,
  options: LowerRecipeGroupOptions<TBreakpoint>,
): LowerRecipeGroupResult => {
  const { media, selectorBuilder: ownSelector, pathToVar, modes, crossWithin } = options;
  const nodes: CssRuleNode[] = [];
  const variants: Record<string, string> = {};
  // A child rule-set (layout columns) is written under its parent: `<parent> > .<class>`, or every
  // direct child at zero specificity (`:where(<parent> > *)`). Its class map entry is the bare class.
  const selectorBuilder = (name: string): string => {
    const child = group[name]?.child;
    if (!child) return ownSelector(name);
    const parent = ownSelector(child.of);
    return child.class ? `${parent} > ${classSelector(child.class)}` : `:where(${parent} > *)`;
  };

  for (const [name, ruleSet] of Object.entries(group)) {
    const selector = selectorBuilder(name);
    if (!ruleSet.child) variants[name] = selector;
    else if (ruleSet.child.class) variants[name] = `.${ruleSet.child.class}`;

    const baseDeclarations = declarationsFromRefs(ruleSet.declarations, pathToVar);
    if (baseDeclarations.length) nodes.push({ kind: "rule", selector, declarations: baseDeclarations });

    for (const override of ruleSet.overrides) {
      if (isStateCondition(override) || !override.breakpoint) continue;
      const mediaQuery = resolveMediaQuery(
        media,
        override.breakpoint as TBreakpoint,
        (override.query ?? "exact") as MediaVariant,
        override.orientation,
      );
      if (!mediaQuery) continue;
      const declarations = declarationsFromRefs(override.declarations ?? {}, pathToVar);
      if (!declarations.length) continue;
      nodes.push({ kind: "rule", selector, media: mediaQuery, declarations });
    }
  }

  const stateNodes: CssRuleNode[] = [];
  for (const [name, ruleSet] of Object.entries(group)) {
    stateNodes.push(...deriveStateNodes(ruleSet, selectorBuilder(name), media, pathToVar, modes, options.markerClass));
  }

  // `within` state overrides (components): the condition is a sibling recipe's (its root, and each
  // root variant — core expanded those) — `.<group>-<within><cond> .<group>-<part>`, or the part's
  // `target` variant. After the parts' own states, in canonical order.
  for (const [name, ruleSet] of Object.entries(group)) {
    const within = ruleSet.overrides.filter(o => isStateCondition(o) && o.within);
    for (const override of orderStateOverrides(within)) {
      // Same component: core already expanded the root's variants. Another component's
      // (`components:rating.root`): its recipe and each variant, as one selector list.
      const owners = override.within! in group ? [selectorBuilder(override.within!)] : crossWithin?.(override.within!);
      if (!owners)
        throw new Error(
          `css adapter: recipe "${name}": a state is within "${override.within}", which is not a recipe of the same group.`,
        );
      // The state / `has` belongs to the sibling; a pseudo-element belongs to the part, written last.
      // No state / `has`: the part follows the sibling itself (`.root-sm .part`).
      const condition = elementConditionSuffix(override, modes) ?? "";
      const declarations = declarationsFromRefs(override.declarations ?? {}, pathToVar);
      if (!declarations.length) continue;
      const part = override.target ? `${name}-${override.target}` : name;
      const mediaQuery = override.breakpoint
        ? resolveMediaQuery(
            media,
            override.breakpoint as TBreakpoint,
            (override.query ?? "exact") as MediaVariant,
            override.orientation,
          )
        : "";
      for (const pseudo of pseudoSuffixes(override.pseudo) ?? []) {
        const node: CssRuleNode = {
          kind: "rule",
          selector: owners.map(owner => `${owner}${condition} ${selectorBuilder(part)}${pseudo}`).join(", "),
          declarations,
        };
        if (mediaQuery) node.media = mediaQuery;
        stateNodes.push(node);
      }
    }
  }

  // dec.8 — `target`ed state overrides: emit `<item>-<target>:state` against the desugared sibling
  // (§7A), collected across the whole group and appended LAST so they beat the sibling's inherited
  // (un-targeted) state rules by source order.
  const targetedStateNodes: CssRuleNode[] = [];
  for (const [name, ruleSet] of Object.entries(group)) {
    for (const override of ruleSet.overrides) {
      if (!isStateCondition(override) || !override.target || override.within) continue;
      const declarations = declarationsFromRefs(override.declarations ?? {}, pathToVar);
      if (!declarations.length) continue;
      const siblingSelector = selectorBuilder(`${name}-${override.target}`);
      const mediaQuery = override.breakpoint
        ? resolveMediaQuery(
            media,
            override.breakpoint as TBreakpoint,
            (override.query ?? "exact") as MediaVariant,
            override.orientation,
          )
        : "";
      for (const stateSelector of conditionSuffixes(override, modes) ?? []) {
        const node: CssRuleNode = { kind: "rule", selector: `${siblingSelector}${stateSelector}`, declarations };
        if (mediaQuery) node.media = mediaQuery;
        targetedStateNodes.push(node);
      }
    }
  }

  // Container-query overrides (§10.5): each `{ container, size }` override → a rule wrapped in an
  // `@container <name> (…)` prelude (carried on the node's generic `media` field). Appended last so
  // they win by source order, like state rules. Skipped entirely when no `containers` are configured.
  const containerNodes: CssRuleNode[] = [];
  for (const [name, ruleSet] of Object.entries(group)) {
    const selector = selectorBuilder(name);
    for (const override of ruleSet.overrides) {
      if (!override.container) continue;
      const query = containerQueryFor(override, options.containers);
      if (!query) continue;
      const declarations = declarationsFromRefs(override.declarations ?? {}, pathToVar);
      if (!declarations.length) continue;
      containerNodes.push({ kind: "rule", selector, media: query, declarations });
    }
  }

  return { nodes: [...nodes, ...stateNodes, ...containerNodes, ...targetedStateNodes], variants };
};

// ---------------------------------------------------------------------------
// Animation lowering (§10.2) — keyframes at-rules + animation-shorthand recipes
// ---------------------------------------------------------------------------

/** The token-path prefix an `animation-name` ref carries — it resolves to the bare keyframe id. */
const KEYFRAME_REF_PREFIX = "animation.keyframes.";

/**
 * Lower the animation subsystem's keyframes to `@keyframes` at-rule nodes. Each step keeps its
 * verbatim `stop`; declarations resolve through `globalPathToVar` — a literal `{ value }` passes
 * through, a token-path `{ ref }` (e.g. `colors.surface`) becomes `var(--…)` (so a keyframe can
 * animate a themed value). Each identifier is the emitted name from `names` (the theme-prefixed
 * `dt-spin`, so two themes on one page don't collide), falling back to the authored name.
 */
export const lowerKeyframes = (
  keyframes: Record<string, Keyframe>,
  globalPathToVar: Record<string, string>,
  names: ReadonlyMap<string, string> = new Map(),
): CssKeyframesNode[] => {
  const nodes: CssKeyframesNode[] = [];
  for (const [name, keyframe] of Object.entries(keyframes)) {
    const steps = keyframe.steps.map(step => ({
      stop: step.stop,
      declarations: Object.entries(step.declarations).map(([property, ref]): CssDeclaration => ({
        property,
        value: refToStyleValue(ref, globalPathToVar),
      })),
    }));
    nodes.push({ kind: "keyframes", name: names.get(name) ?? name, steps });
  }
  return nodes;
};

/** The `animation:` shorthand sub-property order — first `<time>` = duration, second = delay; name last. */
const ANIMATION_LONGHAND_ORDER: ReadonlyArray<string> = [
  "animation-duration",
  "animation-timing-function",
  "animation-delay",
  "animation-iteration-count",
  "animation-direction",
  "animation-fill-mode",
  "animation-play-state",
  "animation-name",
];

/** Resolve an `animation-name` ref to its emitted keyframe identifier, validating it against the known set. */
const resolveKeyframeName = (
  ref: Ref,
  keyframeNames: ReadonlyMap<string, string>,
  selector: string,
): string => {
  const name =
    ref.ref !== undefined
      ? ref.ref.startsWith(KEYFRAME_REF_PREFIX)
        ? ref.ref.slice(KEYFRAME_REF_PREFIX.length)
        : ref.ref
      : str(ref.value);
  if (!keyframeNames.has(name)) {
    throw new Error(
      `css adapter: animation recipe '${selector}' references unknown keyframe '${name}' — ` +
        `no matching entry in animation.keyframes`,
    );
  }
  return keyframeNames.get(name) as string;
};

/**
 * Replace every `animation.keyframes.<name>` ref in a rule-set group (base, overrides, globals element
 * variants) with the emitted keyframe identifier — a component `css` `animationName:
 * ref("animation.keyframes.spin")` lowers to `animation-name: dt-spin`, not a `var()`. Core has already
 * validated the name. Returns the group untouched when nothing refers to a keyframe.
 */
export const inlineKeyframeRefs = (group: RuleSetGroup, keyframeNames: ReadonlyMap<string, string>): RuleSetGroup => {
  if (!keyframeNames.size) return group;
  const inline = (ref: Ref): Ref => {
    if (ref.join) return ref.join.some(part => inline(part) !== part) ? { join: ref.join.map(inline) } : ref;
    const name = ref.ref?.startsWith(KEYFRAME_REF_PREFIX) ? keyframeNames.get(ref.ref.slice(KEYFRAME_REF_PREFIX.length)) : undefined;
    return name === undefined ? ref : { value: name };
  };
  const swap = (decls: Record<string, Ref> | undefined): Record<string, Ref> | undefined => {
    if (!decls) return decls;
    let out: Record<string, Ref> | undefined;
    for (const [property, ref] of Object.entries(decls)) {
      const next = inline(ref);
      if (next === ref) continue;
      out ??= { ...decls };
      out[property] = next;
    }
    return out ?? decls;
  };
  const out: RuleSetGroup = {};
  for (const [key, ruleSet] of Object.entries(group)) {
    out[key] = {
      ...ruleSet,
      declarations: swap(ruleSet.declarations) ?? {},
      overrides: ruleSet.overrides.map(o => ({ ...o, declarations: swap(o.declarations) ?? {} })),
      ...(ruleSet.variants
        ? {
            variants: Object.fromEntries(
              Object.entries(ruleSet.variants).map(([name, v]) => [
                name,
                { ...v, declarations: swap(v.declarations) ?? {}, overrides: (v.overrides ?? []).map(o => ({ ...o, declarations: swap(o.declarations) ?? {} })) },
              ]),
            ),
          }
        : {}),
    };
  }
  return out;
};

/**
 * Compose one animation declaration set (base or override) into an `animation:` shorthand string in
 * canonical sub-property order. Duration/easing/delay refs → `var(--…)` (or literal); the
 * `animation-name` ref → the bare, validated keyframe identifier. Returns `""` when nothing is set.
 */
const composeAnimationShorthand = (
  decls: Record<string, Ref>,
  pathToVar: Record<string, string>,
  keyframeNames: ReadonlyMap<string, string>,
  selector: string,
): string => {
  const parts: string[] = [];
  for (const longhand of ANIMATION_LONGHAND_ORDER) {
    const ref = decls[longhand];
    if (!ref) continue;
    parts.push(
      longhand === "animation-name"
        ? resolveKeyframeName(ref, keyframeNames, selector)
        : String(refToStyleValue(ref, pathToVar)),
    );
  }
  return parts.join(" ");
};

export type LowerAnimationGroupOptions<TBreakpoint extends string = string> =
  LowerRecipeGroupOptions<TBreakpoint> & { keyframeNames: ReadonlyMap<string, string> };

/**
 * Lower an animation recipe {@link RuleSetGroup} to class rules whose single declaration is the
 * composed `animation:` shorthand — base first, then breakpoint overrides, then state overrides
 * (canonical order, source-order wins) — mirroring {@link lowerRecipeGroup}'s node ordering with a
 * whole-set shorthand composer in place of the per-declaration lowering.
 */
export const lowerAnimationRecipeGroup = <TBreakpoint extends string = string>(
  group: RuleSetGroup,
  options: LowerAnimationGroupOptions<TBreakpoint>,
): LowerRecipeGroupResult => {
  const { media, selectorBuilder, pathToVar, keyframeNames, modes } = options;
  const nodes: CssRuleNode[] = [];
  const variants: Record<string, string> = {};

  const shorthandNode = (
    selector: string,
    decls: Record<string, Ref>,
    mediaQuery?: string,
  ): CssRuleNode | undefined => {
    const shorthand = composeAnimationShorthand(decls, pathToVar, keyframeNames, selector);
    if (!shorthand) return undefined;
    const node: CssRuleNode = { kind: "rule", selector, declarations: [{ property: "animation", value: shorthand }] };
    if (mediaQuery) node.media = mediaQuery;
    return node;
  };

  for (const [name, ruleSet] of Object.entries(group)) {
    const selector = selectorBuilder(name);
    variants[name] = selector;

    const base = shorthandNode(selector, ruleSet.declarations);
    if (base) nodes.push(base);

    for (const override of ruleSet.overrides) {
      if (isStateCondition(override) || !override.breakpoint) continue;
      const mediaQuery = resolveMediaQuery(
        media,
        override.breakpoint as TBreakpoint,
        (override.query ?? "exact") as MediaVariant,
        override.orientation,
      );
      if (!mediaQuery) continue;
      const node = shorthandNode(selector, override.declarations ?? {}, mediaQuery);
      if (node) nodes.push(node);
    }
  }

  const stateNodes: CssRuleNode[] = [];
  for (const [name, ruleSet] of Object.entries(group)) {
    const selector = selectorBuilder(name);
    const stateOverrides = ruleSet.overrides.filter(isStateCondition);
    for (const override of orderStateOverrides(stateOverrides)) {
      const stateSelector = conditionSuffixes(override, modes)?.[0];
      if (!stateSelector) continue;
      let mediaQuery: string | undefined;
      if (override.breakpoint) {
        mediaQuery = resolveMediaQuery(
          media,
          override.breakpoint as TBreakpoint,
          (override.query ?? "exact") as MediaVariant,
          override.orientation,
        ) || undefined;
      }
      const node = shorthandNode(`${selector}${stateSelector}`, override.declarations ?? {}, mediaQuery);
      if (node) stateNodes.push(node);
    }
  }

  // Container-query overrides (§10.5): compose the shorthand and wrap it in `@container <name> (…)`.
  const containerNodes: CssRuleNode[] = [];
  for (const [name, ruleSet] of Object.entries(group)) {
    const selector = selectorBuilder(name);
    for (const override of ruleSet.overrides) {
      if (!override.container) continue;
      const query = containerQueryFor(override, options.containers);
      if (!query) continue;
      const node = shorthandNode(selector, override.declarations ?? {}, query);
      if (node) containerNodes.push(node);
    }
  }

  return { nodes: [...nodes, ...stateNodes, ...containerNodes], variants };
};

// ---------------------------------------------------------------------------
// Merged (flattened) rule-set lowering — the `components` emit mode (§9d/9e)
// ---------------------------------------------------------------------------

/** Sort merged state keys by the canonical `CSS_STATE_SELECTORS` order (hover before disabled, …). */
const orderStateKeys = (keys: string[]): string[] =>
  [...keys].sort(
    (a, b) =>
      (STATE_ORDER[a] ?? Number.MAX_SAFE_INTEGER) - (STATE_ORDER[b] ?? Number.MAX_SAFE_INTEGER),
  );

export type LowerMergedRuleSetOptions<TBreakpoint extends string = string> = {
  /** The base selector for the flattened variant (e.g. `.app-buttons-primary`). */
  selector: string;
  media: MediaDescriptor<TBreakpoint>;
  pathToVar: Record<string, string>;
  /** Container-query descriptors (§10.5) — resolve a merged container bucket → `@container …`. */
  containers?: ContainerDescriptors;
  /** The adapter's mode-attribute prefix (`modePrefix`) for mode buckets. */
  modes?: ModeSelectorOptions;
  /** The selectors of the recipes a `within` names (each variant its own), for the merged `within` rules. */
  withinOwners?: (within: string) => string[] | undefined;
};

/**
 * Lower one flattened {@link MergedRuleSet} to `CssRuleNode[]` — the format-neutral twin of
 * {@link lowerRecipeGroup} for the `components` emit mode. Reuses the same declaration lowering,
 * state→selector table, and media resolution: `base` → the base rule at `selector`; each `state`
 * → a `${selector}:hover`/`:disabled`/… rule (canonical order); each responsive entry → an
 * `@media` block (with an optional state selector). Declarations stay as `var(--…)` refs — inline
 * baking is a render-time choice the adapter makes downstream (via `enrichDeclarationsWithRefs`).
 */
export const lowerMergedRuleSet = <TBreakpoint extends string = string>(
  merged: MergedRuleSet,
  options: LowerMergedRuleSetOptions<TBreakpoint>,
): CssRuleNode[] => {
  const { selector, media, pathToVar, containers, modes, withinOwners } = options;
  const nodes: CssRuleNode[] = [];

  const baseDeclarations = declarationsFromRefs(merged.base, pathToVar);
  if (baseDeclarations.length) nodes.push({ kind: "rule", selector, declarations: baseDeclarations });

  for (const state of orderStateKeys(Object.keys(merged.states))) {
    const stateSelector = stateSelectorOf(state);
    if (!stateSelector) continue;
    const declarations = declarationsFromRefs(merged.states[state], pathToVar);
    if (declarations.length) {
      nodes.push({ kind: "rule", selector: `${selector}${stateSelector}`, declarations });
    }
  }

  // Mode buckets follow the other buckets, in the ADR 0002 order among themselves. (The flattened path
  // writes breakpoint / `has` / pseudo buckets after the states, an older order than ADR 0002's.)
  const buckets = [
    ...merged.responsive.filter(e => e.mode === undefined && e.env === undefined),
    ...orderStateOverrides(merged.responsive.filter(e => e.mode !== undefined && e.env === undefined)),
    // §33 — `motion-reduce` / `motion-safe` last, inside their media query.
    ...orderStateOverrides(merged.responsive.filter(e => e.env !== undefined)),
  ];
  for (const entry of buckets) {
    // A viewport bucket → `@media`; a container bucket (§10.5) → `@container` (carried on the same
    // generic `media` field). Both may still carry a state selector.
    // A `has` bucket with no breakpoint / container is a plain rule (no at-rule).
    const conditioned = entry.container !== undefined || entry.breakpoint !== undefined;
    const atRule = !conditioned
      ? undefined
      : entry.container
        ? containerQueryFor(entry as RuleSetOverride, containers)
        : resolveMediaQuery(
            media,
            entry.breakpoint as TBreakpoint,
            (entry.query ?? "exact") as MediaVariant,
            entry.orientation,
          );
    if (conditioned && !atRule) continue;
    const declarations = declarationsFromRefs(entry.declarations, pathToVar);
    if (!declarations.length) continue;
    const env = entry.env ? ENV_MEDIA[entry.env] : undefined;
    const prelude = env ? (atRule ? combineMedia(atRule, env) : env) : atRule;
    // One rule per suffix: a vendor pseudo-element family (`range-thumb`) is written as separate rules.
    for (const stateSelector of conditionSuffixes(entry, modes) ?? [""]) {
      nodes.push({ kind: "rule", selector: `${selector}${stateSelector}`, ...(prelude ? { media: prelude } : {}), declarations });
    }
  }

  // `within` rules last, like the group lowering: `.<owner><condition> <selector><pseudo>`, the
  // condition on the owner, a pseudo-element on the part.
  for (const override of orderWithin(merged.within)) {
    const owners = withinOwners?.(override.within!);
    if (!owners) throw new Error(`css adapter: "${selector}": a state is within "${override.within}", which is not a recipe.`);
    const declarations = declarationsFromRefs(override.declarations ?? {}, pathToVar);
    if (!declarations.length) continue;
    const condition = elementConditionSuffix(override, modes) ?? "";
    const atRule = override.breakpoint
      ? resolveMediaQuery(media, override.breakpoint as TBreakpoint, (override.query ?? "exact") as MediaVariant, override.orientation)
      : undefined;
    if (override.breakpoint && !atRule) continue;
    for (const pseudo of pseudoSuffixes(override.pseudo) ?? []) {
      nodes.push({
        kind: "rule",
        selector: owners.map(owner => `${owner}${condition} ${selector}${pseudo}`).join(", "),
        ...(atRule ? { media: atRule } : {}),
        declarations,
      });
    }
  }

  return nodes;
};
