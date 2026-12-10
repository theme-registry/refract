/**
 * The shared recipe renderer (§8) — one lowering, two sinks.
 *
 * A recipe {@link RuleSet} lowers to a format-neutral node tree ({@link RecipeNode}) — base
 * declarations, composition spreads, state / breakpoint / colour-scheme conditional blocks — that
 * BOTH sinks walk:
 *  - **`recipeSource`** serializes it to `css\`…\`` **source** (`${({ theme }) => theme.…}` value
 *    reads, `${sibling}` composition spreads, `theme.media` / `theme.scheme` tagged-template blocks)
 *    for `emit()`.
 *  - **`recipePlainCss`** renders it to a **live CSS string** off a runtime theme object (values
 *    resolved from `props.theme`, breakpoints as concrete `@media`, dark as `prefers-color-scheme` /
 *    `[data-theme]`) — the body of a lazy `css` block for the runtime surface.
 *
 * Values read from the theme, never `var()`; dark mode lives *in the recipe block* (§10.3), so it
 * tree-shakes with the recipe and switches with a plain CSS recalc — no `:root`, no provider swap.
 */
import type { MediaDescriptor, MediaVariant } from "@theme-registry/refract";
import type { Ref, RuleSet, RuleSetGroup, RuleSetOverride, ThemeModel } from "@theme-registry/refract";
import { orderStateOverrides, resolveMediaQuery, DEFAULT_MEDIA_QUERY } from "./lowering";
import { classSelector, conditionSuffixes, elementConditionSuffix, FORCED_COLORS_QUERY, forcedColorsFix, isForcedColorsFocus, isStateCondition, pseudoSuffixes } from "@theme-registry/refract/adapter-kit";
import { themeAccess } from "./identifiers";
import type { ThemeData } from "./theme-object";

export type { SchemeOption } from "./scheme";
import { schemeGuard, schemeRealizations, type SchemeOption } from "./scheme";
import { modeAttribute, THEME_MODE } from "@theme-registry/refract/adapter-kit";
import type { ModeSelectorOptions } from "@theme-registry/refract/adapter-kit";

// ---------------------------------------------------------------------------
// Node tree (the shared lowering)
// ---------------------------------------------------------------------------

/** One fragment of a declaration value: literal text, a theme token read, or an appearance-mode read. */
type Fragment =
  | { lit: string }
  | { ref: string }
  | { modeRef: { mode: string; path: string } };

const ENV_MEDIA: Record<string, string> = {
  print: "@media print",
  "motion-reduce": "@media (prefers-reduced-motion: reduce)",
  "motion-safe": "@media (prefers-reduced-motion: no-preference)",
};

type RecipeNode =
  | { type: "decl"; property: string; value: Fragment[] }
  /** A nested selector block (`&:hover`, `[data-theme="dark"] &`) — arrow-form value reads. */
  | { type: "block"; selector: string; children: RecipeNode[] }
  /** A breakpoint block realized via `theme.media.<bp>.<query>` (captured-form reads inside). */
  | { type: "media"; breakpoint: string; query: MediaVariant; orientation?: "landscape" | "portrait"; children: RecipeNode[] }
  /** A colour-scheme block realized via `theme.scheme.<mode>` (captured-form reads inside). */
  | { type: "scheme"; mode: string; children: RecipeNode[] }
  /** A composition spread of a sibling recipe (`${componentsButtonsPrimary}` / inline its CSS). */
  | { type: "spread"; subsystem: string; group: string; variant: string };

/** Context threaded into the IR builder + both sinks. */
export interface RecipeContext {
  readonly model: ThemeModel;
  readonly media: MediaDescriptor<string>;
  readonly data: ThemeData;
  readonly scheme: SchemeOption;
  /** The concrete `@media (prefers-color-scheme: <mode>)` string per realizable mode. */
  readonly prefers: Record<string, string>;
  /** The mode-attribute prefix (`modePrefix`) for recipe mode rules and the theme attribute. */
  readonly modes?: ModeSelectorOptions;
  /** §30 — end each recipe with its `@media (forced-colors: active)` fixes. */
  readonly forcedColors?: boolean;
}

const str = (value: unknown): string => (value == null ? "" : String(value));

/** A rule-set declaration `Ref` → its value fragments. Returns `undefined` to SKIP the declaration
 *  (a structured token the theme object doesn't carry). A literal is emitted as-is; a token ref (with
 *  optional adapter `wrap`, e.g. `blur(…)`) becomes a theme read. */
const refFragments = (ref: Ref, data: ThemeData): Fragment[] | undefined => {
  if (ref.join) {
    const parts = ref.join.map(part => refFragments(part, data));
    return parts.some(p => p === undefined) ? undefined : (parts as Fragment[][]).flat();
  }
  if (ref.local !== undefined) return [{ lit: `var(${data.localVar(ref.local)})` }];
  if (ref.ref === undefined) return [{ lit: str(ref.value) }];
  const keyframe = data.keyframeNames?.get(ref.ref);
  if (keyframe !== undefined) return [{ lit: keyframe }];
  if (!data.tokenPaths.has(ref.ref)) return undefined; // an absent token
  const read: Fragment = { ref: ref.ref };
  return ref.wrap ? [{ lit: `${ref.wrap}(` }, read, { lit: ")" }] : [read];
};

/** A declaration key → its CSS property: a component-local variable is set under its address. */
const propertyName = (key: string, data: ThemeData): string => (key.startsWith("components.") ? data.localVar(key) : key);

const declNodes = (declarations: Record<string, Ref> | undefined, data: ThemeData): RecipeNode[] => {
  const nodes: RecipeNode[] = [];
  for (const [property, ref] of Object.entries(declarations ?? {})) {
    const value = refFragments(ref, data);
    if (value) nodes.push({ type: "decl", property: propertyName(property, data), value });
  }
  return nodes;
};

/** Parse a component composition reference (`"colors:solid.primary"`) into its address. */
const parseReference = (
  reference: string,
): { subsystem: string; group: string; variant: string } | undefined => {
  const [subsystem, rest] = reference.split(":");
  if (!subsystem || !rest) return undefined;
  const dot = rest.indexOf(".");
  if (dot < 0) return undefined;
  return { subsystem, group: rest.slice(0, dot), variant: rest.slice(dot + 1) };
};

/** Mode-override declarations for a set of declarations, reading `theme.modes.<mode>.…`. */
const modeDeclNodes = (
  declarations: Record<string, Ref> | undefined,
  mode: string,
  data: ThemeData,
): RecipeNode[] => {
  const overridden = data.modeOverridePaths[mode];
  if (!overridden) return [];
  const nodes: RecipeNode[] = [];
  for (const [property, ref] of Object.entries(declarations ?? {})) {
    if (ref.ref !== undefined && overridden.has(ref.ref)) {
      nodes.push({ type: "decl", property: propertyName(property, data), value: [{ modeRef: { mode, path: ref.ref } }] });
    } else if (ref.join?.some(part => part.ref !== undefined && overridden.has(part.ref))) {
      const value = refFragments(ref, data)?.map(f => ("ref" in f && overridden.has(f.ref) ? { modeRef: { mode, path: f.ref } } : f));
      if (value) nodes.push({ type: "decl", property: propertyName(property, data), value });
    }
  }
  return nodes;
};

/** A declaration's literal value (a token read gives the token's value), for the forced-colors check. */
const literalOf = (ref: Ref, data: ThemeData): string => {
  if (ref.join) return ref.join.map(part => literalOf(part, data)).join("");
  if (ref.ref !== undefined && data.tokenPaths.has(ref.ref)) {
    const { subsystem, key } = themeAccess(ref.ref);
    const literal = (data.tree as Record<string, Record<string, unknown> | undefined>)[subsystem]?.[key];
    if (literal !== undefined) return str(literal);
  }
  return str(ref.value);
};

/**
 * §30 — a recipe's forced-colors block: the base rule's fix as plain declarations, each state's fix in its
 * `&<state>` block (not `within`, not a breakpoint). Empty when nothing needs one.
 */
const forcedColorsBlock = (ruleSet: RuleSet, stateOverrides: readonly RuleSetOverride[], ctx: RecipeContext): RecipeNode[] => {
  const inputs = (declarations: Record<string, Ref> | undefined) =>
    Object.entries(declarations ?? {}).map(([property, ref]) => ({ property, value: literalOf(ref, ctx.data) }));
  const decls = (fix: ReturnType<typeof forcedColorsFix>): RecipeNode[] =>
    fix.map(d => ({ type: "decl", property: d.property, value: [{ lit: d.value }] }));
  const children: RecipeNode[] = decls(forcedColorsFix("&", inputs(ruleSet.declarations)));
  // Edges first, focus rings last, so a focused part that also matches an edge rule shows its ring.
  const focus: RecipeNode[] = [];
  for (const override of orderStateOverrides([...stateOverrides])) {
    if (override.breakpoint) continue;
    for (const suffix of conditionSuffixes(override, ctx.modes) ?? []) {
      const fix = forcedColorsFix(`&${suffix}`, inputs(override.declarations));
      if (fix.length) (isForcedColorsFocus(suffix) ? focus : children).push({ type: "block", selector: `&${suffix}`, children: decls(fix) });
    }
  }
  children.push(...focus);
  return children.length ? [{ type: "block", selector: `@media ${FORCED_COLORS_QUERY}`, children }] : [];
};

/**
 * Lower one recipe {@link RuleSet} (+ optional composition `references`) to the shared node tree:
 * spreads → base declarations → breakpoint blocks → state blocks → colour-scheme blocks.
 */
export const buildRecipeIR = (ruleSet: RuleSet, ctx: RecipeContext): RecipeNode[] => {
  const nodes: RecipeNode[] = [];

  // Composition (components): spread each referenced sibling recipe first.
  for (const reference of ruleSet.references ?? []) {
    const parsed = parseReference(reference);
    if (parsed) nodes.push({ type: "spread", ...parsed });
  }

  // Base declarations.
  nodes.push(...declNodes(ruleSet.declarations, ctx.data));

  // Breakpoint-only overrides → a media block.
  for (const override of ruleSet.overrides) {
    if (isStateCondition(override) || !override.breakpoint) continue;
    const children = declNodes(override.declarations, ctx.data);
    if (children.length) {
      nodes.push({
        type: "media",
        breakpoint: override.breakpoint,
        query: (override.query ?? DEFAULT_MEDIA_QUERY) as MediaVariant,
        orientation: override.orientation,
        children,
      });
    }
  }

  // State (+ state×breakpoint) overrides → a `&:hover`-style block, canonical LVHA order. `within`
  // rules are added by {@link withinBlocks}, under the recipe that carries them.
  const stateOverrides = ruleSet.overrides.filter(o => isStateCondition(o) && !o.within);
  for (const override of orderStateOverrides(stateOverrides)) {
    const children = declNodes(override.declarations, ctx.data);
    if (!children.length) continue;
    // One block per suffix: a vendor pseudo-element family (`range-thumb`) is written as separate
    // rules, since one unknown selector in a group drops the whole rule.
    for (const stateSelector of conditionSuffixes(override, ctx.modes) ?? (override.env ? [""] : [])) {
      let block: RecipeNode = { type: "block", selector: `&${stateSelector}`, children };
      // §33 — `motion-reduce` / `motion-safe`: a nested `@media` block (styled-components nests at-rules).
      if (override.env) block = { type: "block", selector: ENV_MEDIA[override.env], children: stateSelector ? [block] : children };
      if (override.breakpoint) {
        nodes.push({
          type: "media",
          breakpoint: override.breakpoint,
          query: (override.query ?? DEFAULT_MEDIA_QUERY) as MediaVariant,
          orientation: override.orientation,
          children: [block],
        });
      } else {
        nodes.push(block);
      }
    }
  }

  // Colour-scheme blocks (§10.3) — one per mode whose fields this recipe reads, plus the light restore.
  nodes.push(
    ...themeModeBlocks(ctx, lead => `${lead}&`, mode => {
      const pick = (declarations: Record<string, Ref> | undefined, restore: boolean): RecipeNode[] => {
        const moded = modeDeclNodes(declarations, mode, ctx.data);
        if (!restore) return moded;
        const props = new Set(moded.map(n => (n.type === "decl" ? n.property : "")));
        return declNodes(declarations, ctx.data).filter(n => n.type === "decl" && props.has(n.property));
      };
      const build = (restore: boolean): RecipeNode[] => {
        const out = [...pick(ruleSet.declarations, restore)];
        for (const override of orderStateOverrides(stateOverrides.filter(o => !o.env))) {
          const children = pick(override.declarations, restore);
          if (!children.length) continue;
          for (const stateSelector of conditionSuffixes(override, ctx.modes) ?? []) out.push({ type: "block", selector: `&${stateSelector}`, children });
        }
        return out;
      };
      return { mode: build(false), restore: build(true) };
    }),
  );

  if (ctx.forcedColors) nodes.push(...forcedColorsBlock(ruleSet, stateOverrides, ctx));

  return nodes;
};

/**
 * A recipe's theme-mode blocks, every one at the same specificity (one `:root` or one extra attribute)
 * so source order decides, nearest attribute first for two levels of nesting:
 * 1. the OS block, `theme.scheme.<mode>` (guarded by `:root:not([…="light"])` in the helper);
 * 2. the light restore, `:root[L] X, :root [L] X` (base values) — a light toggle beats the OS;
 * 3. the attribute block, `:root[D] X, :root [D] X`;
 * 4. light inside dark, `[D] [L] X`;
 * 5. a third and a fourth level, `[D] [L] [D] X` and `[D] [L] [D] [L] X`, one attribute more each, so
 *    they win by specificity. Deeper than four levels resolves as the fourth (a documented limit). `light` itself, when a theme
 * authors values for it, keeps the plain attribute / OS blocks. `selectorFor(lead)` builds `X`.
 */
const themeModeBlocks = (
  ctx: RecipeContext,
  selectorFor: (lead: string) => string,
  childrenOf: (mode: string) => { mode: RecipeNode[]; restore: RecipeNode[] },
): RecipeNode[] => {
  const attr = (value: string): string => `[${modeAttribute(THEME_MODE, ctx.modes)}="${value}"]`;
  const L = attr("light");
  const list = (...leads: string[]): string => leads.map(selectorFor).join(", ");
  const out: RecipeNode[] = [];
  const restore = new Map<string, RecipeNode>();
  const attributeBlocks: Array<[string, RecipeNode[]]> = [];
  for (const mode of ctx.data.modeNames) {
    const { mode: children, restore: base } = childrenOf(mode);
    if (!children.length) continue;
    const { media, attribute } = schemeRealizations(mode, ctx.scheme);
    if (media) out.push({ type: "scheme", mode, children });
    if (mode === "light") {
      if (attribute) out.push({ type: "block", selector: list(`${L} `), children });
      continue;
    }
    for (const node of base) restore.set(nodeKey(node), node);
    if (attribute) attributeBlocks.push([mode, children]);
  }
  if (!restore.size) return out;
  const restored = [...restore.values()];
  out.push({ type: "block", selector: list(`:root${L} `, `:root ${L} `), children: restored });
  for (const [mode, children] of attributeBlocks) {
    out.push({ type: "block", selector: list(`:root${attr(mode)} `, `:root ${attr(mode)} `), children });
  }
  for (const [mode] of attributeBlocks) out.push({ type: "block", selector: list(`${attr(mode)} ${L} `), children: restored });
  // Deeper levels: each adds an attribute, so it outranks the shallower ones whatever their order.
  for (const [mode, children] of attributeBlocks) {
    out.push({ type: "block", selector: list(`${attr(mode)} ${L} ${attr(mode)} `), children });
    out.push({ type: "block", selector: list(`${attr(mode)} ${L} ${attr(mode)} ${L} `), children: restored });
  }
  return out;
};

/** A key that merges restore nodes: a declaration by property, a block by selector. */
const nodeKey = (node: RecipeNode): string =>
  node.type === "decl" ? `decl:${node.property}` : node.type === "block" ? `block:${node.selector}` : JSON.stringify(node);

/**
 * A component part's `within` rules as blocks of its recipe: `.<owner><condition> &<pseudo>`, the
 * parent found by Refract's class (the app puts it on the parent element from the `classNames` export).
 * A breakpoint wraps the block in a media node. A colour-scheme value gets its own block: under the
 * scheme media query, or `[data-theme="dark"] .<owner>:hover &`, with the attribute above the owner.
 */
export const withinBlocks = (
  overrides: readonly RuleSetOverride[],
  ownersOf: (within: string) => string[] | undefined,
  ctx: RecipeContext,
): RecipeNode[] => {
  const out: RecipeNode[] = [];
  const atBreakpoint = (override: RuleSetOverride, block: RecipeNode): RecipeNode =>
    override.breakpoint
      ? {
          type: "media",
          breakpoint: override.breakpoint,
          query: (override.query ?? DEFAULT_MEDIA_QUERY) as MediaVariant,
          orientation: override.orientation,
          children: [block],
        }
      : block;
  for (const override of overrides) {
    const owners = ownersOf(override.within!);
    if (!owners) throw new Error(`styled-components adapter: a state is within "${override.within}", which is not a recipe.`);
    const condition = elementConditionSuffix(override, ctx.modes) ?? "";
    for (const pseudo of pseudoSuffixes(override.pseudo) ?? []) {
      const selector = (lead: string) => owners.map(owner => `${lead}${owner}${condition} &${pseudo}`).join(", ");
      const children = declNodes(override.declarations, ctx.data);
      if (children.length) out.push(atBreakpoint(override, { type: "block", selector: selector(""), children }));
      const blocks = themeModeBlocks(ctx, selector, mode => {
        const moded = modeDeclNodes(override.declarations, mode, ctx.data);
        const props = new Set(moded.map(n => (n.type === "decl" ? n.property : "")));
        return { mode: moded, restore: declNodes(override.declarations, ctx.data).filter(n => n.type === "decl" && props.has(n.property)) };
      });
      for (const block of blocks) {
        // The OS block keeps the part's own selector inside the scheme helper; the others carry it.
        if (block.type === "scheme") out.push({ ...block, children: [atBreakpoint(override, { type: "block", selector: selector(""), children: block.children })] });
        else out.push(atBreakpoint(override, block));
      }
    }
  }
  // §30 — the within rules' forced-colors fixes (not at a breakpoint), in one block after them.
  if (ctx.forcedColors) {
    const forced: RecipeNode[] = [];
    for (const override of overrides) {
      if (override.breakpoint) continue;
      const owners = ownersOf(override.within!) ?? [];
      const condition = elementConditionSuffix(override, ctx.modes) ?? "";
      for (const pseudo of pseudoSuffixes(override.pseudo) ?? []) {
        const selector = owners.map(owner => `${owner}${condition} &${pseudo}`).join(", ");
        const inputs = Object.entries(override.declarations ?? {}).map(([property, ref]) => ({ property, value: literalOf(ref, ctx.data) }));
        const fix = forcedColorsFix(selector, inputs);
        if (fix.length) forced.push({ type: "block", selector, children: fix.map(d => ({ type: "decl", property: d.property, value: [{ lit: d.value }] })) });
      }
    }
    // Edges first, focus rings last (see isForcedColorsFocus).
    const isFocus = (node: RecipeNode): boolean => node.type === "block" && isForcedColorsFocus(node.selector);
    const ordered = [...forced.filter(n => !isFocus(n)), ...forced.filter(isFocus)];
    if (ordered.length) out.push({ type: "block", selector: `@media ${FORCED_COLORS_QUERY}`, children: ordered });
  }
  return out;
};

/**
 * Child rule-sets of `parent` (layout columns) as nested blocks of the parent's recipe: `& > .<class>`,
 * or every direct child at zero specificity (`:where(& > *)`); breakpoint overrides wrap the block in a
 * media node. A child rule-set is never a recipe of its own.
 */
export const childBlocks = (group: Record<string, RuleSet>, parent: string, ctx: RecipeContext): RecipeNode[] => {
  const out: RecipeNode[] = [];
  for (const ruleSet of Object.values(group)) {
    if (ruleSet.child?.of !== parent) continue;
    const selector = ruleSet.child.class ? `& > ${classSelector(ruleSet.child.class)}` : ":where(& > *)";
    const base = declNodes(ruleSet.declarations, ctx.data);
    if (base.length) out.push({ type: "block", selector, children: base });
    for (const override of ruleSet.overrides) {
      if (isStateCondition(override) || !override.breakpoint) continue;
      const children = declNodes(override.declarations, ctx.data);
      if (!children.length) continue;
      out.push({
        type: "media",
        breakpoint: override.breakpoint,
        query: (override.query ?? DEFAULT_MEDIA_QUERY) as MediaVariant,
        orientation: override.orientation,
        children: [{ type: "block", selector, children }],
      });
    }
  }
  return out;
};

/**
 * Lower the `globals` subsystem's rule-sets (§9) into `block` nodes for the `GlobalStyle` — one raw
 * `<selector> { … }` per rule-set. Two kinds:
 *  - `kind:"reset"` (preset `static` / `defaults`) — declaration-only (literals as-is, token refs as
 *    theme reads).
 *  - `kind:"globals"` (themed `elements`) — the element's base declarations PLUS its state/breakpoint/
 *    colour-scheme blocks (via {@link buildRecipeIR}) and each delta-only variant nested as a
 *    `&.<variant>` block. Dark rides the referenced token's own modes — realized *inside* the element
 *    block as a `theme.scheme.<mode>` / `[data-theme]` conditional (same as recipes), no `:root`.
 * Feeds the `GlobalStyle` emitter + the runtime `GlobalStyle`.
 */
export const buildGlobalsIR = (
  groups: Record<string, RuleSetGroup> | undefined,
  ctx: RecipeContext,
): RecipeNode[] => {
  const nodes: RecipeNode[] = [];
  for (const group of Object.values(groups ?? {})) {
    for (const ruleSet of Object.values(group)) {
      if (!ruleSet.selector) continue;
      if (ruleSet.kind === "globals") {
        const children = buildRecipeIR(ruleSet, ctx);
        for (const [variantName, variant] of Object.entries(ruleSet.variants ?? {})) {
          const variantRuleSet: RuleSet = {
            kind: "globals",
            selector: ruleSet.selector,
            declarations: variant.declarations,
            overrides: variant.overrides,
          };
          const variantChildren = buildRecipeIR(variantRuleSet, ctx);
          if (variantChildren.length) {
            children.push({ type: "block", selector: `&.${variantName}`, children: variantChildren });
          }
        }
        if (children.length) nodes.push({ type: "block", selector: ruleSet.selector, children });
      } else {
        const children = declNodes(ruleSet.declarations, ctx.data);
        if (children.length) nodes.push({ type: "block", selector: ruleSet.selector, children });
      }
    }
  }
  return nodes;
};

// ---------------------------------------------------------------------------
// Sink 1 — source serialization (emit)
// ---------------------------------------------------------------------------

const INDENT = "  ";

/** `.md` for an identifier key, `["2xl"]` for any other. */
const member = (key: string): string => (/^[A-Za-z_$][\w$]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`);

/** Text placed in a template literal's source: a backslash (`.\32 xl-6`), a backtick and `${` kept as written. */
const templateText = (text: string): string => text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");

/** A theme read `theme.<subsystem>.<key>` (optionally under `modes.<mode>`). */
const accessExpr = (path: string, mode?: string): string => {
  const { subsystem, key } = themeAccess(path);
  return mode ? `theme.modes.${mode}.${subsystem}.${key}` : `theme.${subsystem}.${key}`;
};

/** Serialize one declaration's value fragments. `captured` = inside a media/scheme tagged template
 *  (the outer arrow already bound `theme`, so reads are bare `${theme.…}` not `${({theme})=>…}`). */
const fragmentsSource = (fragments: Fragment[], captured: boolean): string =>
  fragments
    .map(fragment => {
      if ("lit" in fragment) return templateText(fragment.lit);
      const expr = "ref" in fragment ? accessExpr(fragment.ref) : accessExpr(fragment.modeRef.path, fragment.modeRef.mode);
      return captured ? `\${${expr}}` : `\${({ theme }) => ${expr}}`;
    })
    .join("");

interface SourceOptions {
  /** The export identifier for a spread reference (`components`,`buttons`,`primary` → `componentsButtonsPrimary`). */
  spreadName(subsystem: string, group: string, variant: string): string;
}

const nodeSource = (node: RecipeNode, indent: string, captured: boolean, opts: SourceOptions): string => {
  switch (node.type) {
    case "decl":
      return `${indent}${node.property}: ${fragmentsSource(node.value, captured)};`;
    case "spread":
      return `${indent}\${${opts.spreadName(node.subsystem, node.group, node.variant)}}`;
    case "block": {
      const inner = node.children.map(c => nodeSource(c, indent + INDENT, captured, opts)).join("\n");
      return `${indent}${templateText(node.selector)} {\n${inner}\n${indent}}`;
    }
    case "media": {
      const target = node.orientation
        ? `theme.media.${node.query}(${JSON.stringify(node.breakpoint)}, { orientation: ${JSON.stringify(node.orientation)} })`
        : `theme.media${member(node.breakpoint)}.${node.query}`;
      const inner = node.children.map(c => nodeSource(c, indent + INDENT, true, opts)).join("\n");
      return `${indent}\${({ theme }) => ${target}\`\n${inner}\n${indent}\`}`;
    }
    case "scheme": {
      const inner = node.children.map(c => nodeSource(c, indent + INDENT, true, opts)).join("\n");
      return `${indent}\${({ theme }) => theme.scheme.${node.mode}\`\n${inner}\n${indent}\`}`;
    }
  }
};

/** Serialize a recipe's node tree to the body of a `css\`…\`` template (2-space indented). */
export const recipeSource = (nodes: RecipeNode[], opts: SourceOptions): string =>
  nodes.map(node => nodeSource(node, INDENT, false, opts)).join("\n");

// ---------------------------------------------------------------------------
// Sink 2 — live plain-CSS rendering (runtime)
// ---------------------------------------------------------------------------

/** Read a value off the runtime theme object: `theme[subsystem][key]` (optionally under `modes.<mode>`). */
const readTheme = (theme: Record<string, any>, path: string, mode?: string): unknown => {
  const { subsystem, key } = themeAccess(path);
  const root = mode ? theme?.modes?.[mode] : theme;
  return root?.[subsystem]?.[key];
};

const fragmentsValue = (fragments: Fragment[], theme: Record<string, any>): string =>
  fragments
    .map(fragment => {
      if ("lit" in fragment) return fragment.lit;
      if ("ref" in fragment) return str(readTheme(theme, fragment.ref));
      return str(readTheme(theme, fragment.modeRef.path, fragment.modeRef.mode));
    })
    .join("");

/** Resolve a sibling recipe's live CSS (composition) — injected by the adapter's lazy registry. */
export type SpreadRenderer = (
  subsystem: string,
  group: string,
  variant: string,
  theme: Record<string, any>,
) => string;

const nodePlainCss = (
  node: RecipeNode,
  theme: Record<string, any>,
  ctx: RecipeContext,
  spread: SpreadRenderer,
): string => {
  switch (node.type) {
    case "decl":
      return `${node.property}: ${fragmentsValue(node.value, theme)};`;
    case "spread":
      return spread(node.subsystem, node.group, node.variant, theme);
    case "block": {
      const inner = node.children.map(c => nodePlainCss(c, theme, ctx, spread)).join(" ");
      return `${node.selector} { ${inner} }`;
    }
    case "media": {
      const query = resolveMediaQuery(ctx.media, node.breakpoint, node.query, node.orientation);
      const inner = node.children.map(c => nodePlainCss(c, theme, ctx, spread)).join(" ");
      return query ? `${query} { ${inner} }` : inner;
    }
    case "scheme": {
      const query = ctx.prefers[node.mode] ?? "";
      const inner = node.children.map(c => nodePlainCss(c, theme, ctx, spread)).join(" ");
      return query ? `${query} { ${schemeGuard(node.mode, modeAttribute(THEME_MODE, ctx.modes))} { ${inner} } }` : inner;
    }
  }
};

/** Render a recipe's node tree to a live CSS string off a runtime theme object. */
export const recipePlainCss = (
  nodes: RecipeNode[],
  theme: Record<string, any>,
  ctx: RecipeContext,
  spread: SpreadRenderer,
): string => nodes.map(node => nodePlainCss(node, theme, ctx, spread)).join("\n");
