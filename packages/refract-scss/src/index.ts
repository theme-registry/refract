/**
 * The SCSS adapter — lowers the format-neutral {@link ThemeModel} to idiomatic Sass.
 *
 * The third output adapter. Like CSS its `TUnit` is `string`, but the output is genuinely a
 * different format: tokens become compile-time **`$variables`** (not `:root` custom properties),
 * declaration refs render as **`$dt-…`** (not `var(--…)`), and each rule-set nests its
 * state/breakpoint overrides with `&` / `@media` the Sass way. Recipes are emitted as **classes**
 * and composition is the option-C **class list** (as in the CSS adapter) — the same class surface,
 * generated from Sass source.
 *
 * Naming is uniform + path-based (`$dt-<subsystem>-<path>`, `.dt-<subsystem>-<group>-<variant>`) —
 * SCSS is its own format, so it does not chase the CSS adapter's byte-for-byte variable/class names.
 *
 * KNOWN LIMITATION (inherent to compile-time Sass variables): `$variables` capture each token's
 * BASE value only. Responsive / mode *token* variation — which the CSS adapter emits as
 * `@media { :root { --x: … } }` / `[data-tone="danger"] { --x: … }` custom-property reassignments —
 * cannot be expressed as a `$variable` (a Sass var is neither media- nor attribute-conditional).
 * Recipe and globals **mode rules** (`&[data-size="sm"]`) are fully supported, like states. Recipe-level breakpoint overrides, which re-emit whole
 * declarations, are fully supported via nested `@media`.
 *
 * Worked reference: `src/adapters/css/`. Core stays format-agnostic; all naming + state handling live here.
 */
import type { Literal, Ref, RuleSet, RuleSetGroup, RuleSetOverride, StructuredValue, ThemeModel } from "@theme-registry/refract";
import { buildTokenMap, mergeComponentRuleSet, parseRuleSetReference } from "@theme-registry/refract";
import type { MediaDescriptor, MediaVariant } from "@theme-registry/refract";
import type { AdapterSpec, PreviewDescriptor, RenderContext, ThemeAdapter, UsageDescriptor, UsageRecipe } from "@theme-registry/refract";
import { defineAdapter } from "@theme-registry/refract";
import {
  KNOWN_STATES,
  KNOWN_PSEUDOS,
  conditionSuffixes,
  isStateCondition,
  orderStateOverrides,
  modeAttribute,
  elementConditionSuffix,
  pseudoSuffixes,
  withinRecipes,
  withinOverridesOf,
  orderWithin,
  classSelector,
  composeEffect,
  effectColors,
  FORCED_COLORS_QUERY,
  forcedColorsFix,
  isForcedColorsFocus,
  trimComponents,
  columnsClassName,
  nameColumnChildren,
  nameGlobalsVariants,
  recipeGroupSegment,
} from "@theme-registry/refract/adapter-kit";
import type { ClassKind, ModeSelectorOptions, UtilityAddress } from "@theme-registry/refract/adapter-kit";
import { RefractError } from "@theme-registry/refract";
import type { ResolvedComponentClass, ScssAdapterOptions, ScssUnit } from "./types";
import { createCssAdapter } from "@theme-registry/refract-css";

export type { ResolvedComponentClass, ScssAdapterOptions, ScssUnit } from "./types";

/** What the SCSS adapter adds to the theme (§33): `createTheme(raw, { adapter: createScssAdapter() }).scss`. */
export type ScssThemeExtension = {
  readonly media: RenderContext["media"];
  /** The whole document: `$variables`, then the rules. */
  readonly scss: string;
  readonly variablesScss: string;
  readonly rulesScss: string;
  /** subsystem → group → variant → class (a component's `{ className, classList }`). */
  readonly classes: Record<string, Record<string, Record<string, unknown>>>;
};

/** `state → selector suffix`, nested as `&<suffix>` — the shared CSS-family table (SCSS compiles to CSS). */
const SCSS_KNOWN_STATES: ReadonlyArray<string> = KNOWN_STATES;

/** Sanitize one identifier segment to `[a-z0-9-]` (drops `.` / `--` collisions to single dashes). */
const sanitizeSegment = (segment: string): string =>
  segment.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();

/** `$dt-colors-primary-dark` from a token path + prefix. */
const scssVarName = (path: string, prefix: string): string =>
  `$${prefix}-${path.split(".").map(sanitizeSegment).join("-")}`;

/** `dt-colors-solid-primary` from an address + prefix (no leading dot). */
const scssClassName = (subsystem: string, group: string, variant: string, prefix: string): string =>
  [prefix, subsystem, recipeGroupSegment(subsystem, group, variant), variant].filter((s): s is string => s !== undefined).map(sanitizeSegment).join("-");

/** Normalize a filename to a `.scss` extension (plan defaults are CSS-centric). */
const scssName = (name: string): string =>
  name.endsWith(".scss") ? name : `${name.replace(/\.[^./]+$/, "")}.scss`;

/** Turn a filename into a Sass partial (`_name.scss`) for `@use`. */
const scssPartial = (name: string): string => {
  const scss = scssName(name);
  const slash = scss.lastIndexOf("/");
  const dir = slash >= 0 ? scss.slice(0, slash + 1) : "";
  const base = scss.slice(slash + 1);
  return `${dir}${base.startsWith("_") ? base : `_${base}`}`;
};

/** The `@use` reference for a partial — its basename without leading `_` or `.scss`. */
const useRef = (partial: string): string => {
  const slash = partial.lastIndexOf("/");
  return partial
    .slice(slash + 1)
    .replace(/^_/, "")
    .replace(/\.scss$/, "");
};

export const createScssAdapter = (options: ScssAdapterOptions = {}): ThemeAdapter<ScssUnit, ScssThemeExtension> => {
  const prefix = options.prefix ?? "dt";
  const optionInline = options.inline ?? false;
  if (options.modePrefix !== undefined && !/^[a-z][a-z0-9-]*$/.test(options.modePrefix)) {
    throw new Error(`scss adapter: modePrefix "${options.modePrefix}" must be lowercase letters, digits and hyphens (it becomes data-${options.modePrefix}-<mode>).`);
  }
  // General modes: the attribute prefix recipe / globals mode rules are built with.
  const modes: ModeSelectorOptions | undefined = options.modePrefix ? { modePrefix: options.modePrefix } : undefined;
  const indentWidth = options.indent ?? 2;
  const IND = " ".repeat(indentWidth);
  const pad = (level: number): string => IND.repeat(level);
  // §W9 — optional cascade-layer wrap for the full-document output (single emit + runtime `scss`).
  const layer = options.layer;
  const layerName = layer === true ? "refract" : typeof layer === "object" ? layer.name : layer || undefined;
  const order = typeof layer === "object" ? layer.order : undefined;
  if (order && !order.includes(layerName!.split(".")[0])) {
    throw new Error(`scss adapter: layer order [${order.join(", ")}] must include the theme's layer "${layerName!.split(".")[0]}".`);
  }
  const indentBody = (scss: string): string =>
    scss
      .trimEnd()
      .split("\n")
      .map(line => (line ? `${IND}${line}` : line))
      .join("\n");
  const orderLine = order ? `@layer ${order.join(", ")};\n\n` : "";

  const spec: AdapterSpec<ScssUnit> = {
    name: "scss",
    version: 1,
    // SCSS compiles to CSS, so it renders the same state selectors CSS does.
    allowedStates: SCSS_KNOWN_STATES,
    allowedPseudos: KNOWN_PSEUDOS,
    bind(model: ThemeModel, ctx: RenderContext) {
      const media = ctx.media;
      const ENV_MEDIA: Record<string, string> = {
        print: "@media print",
        "motion-reduce": "@media (prefers-reduced-motion: reduce)",
        "motion-safe": "@media (prefers-reduced-motion: no-preference)",
      };
      const tokenMap = buildTokenMap(model);

      // §7B / §28 — the optional naming hook (the CSS adapter's `NamingOverrides`), with its collision
      // check. Without it every class keeps its built-in name.
      const classSeen = new Map<string, string>();
      const classNameOf = (kind: ClassKind, subsystem: string, group: string, variant: string, utility?: UtilityAddress): string => {
        const builtIn = kind === "columns" ? columnsClassName(sanitizeSegment(prefix), variant) : scssClassName(subsystem, group, variant, prefix);
        if (!options.naming?.className) return builtIn;
        const name = sanitizeSegment(
          options.naming.className(
            utility ? { kind, subsystem, group, variant, utility } : { kind, subsystem, group, variant },
            { classToken: sanitizeSegment(prefix), name: builtIn },
          ),
        );
        const key = `${kind}:${subsystem}.${group}.${variant}`;
        const previous = classSeen.get(name);
        if (!name || (previous !== undefined && previous !== key)) {
          throw new RefractError(
            "REFRACT_E_NAMING",
            name
              ? `naming override: class name "${name}" is produced by both "${previous}" and "${key}" — className must map distinct rule-sets to distinct names`
              : `naming override: className returned an empty/invalid name for "${key}"`,
          );
        }
        classSeen.set(name, key);
        return name;
      };
      // §39 — the column grid's children take prefixed names (`<prefix>-span-6`), like every other class.
      model = nameColumnChildren(model, cls => classNameOf("columns", "layout", "columns", cls));
      // §41 — a globals element variant is a prefixed class on the element (`a.dt-subtle`).
      model = nameGlobalsVariants(model, v => `${sanitizeSegment(prefix)}-${sanitizeSegment(v)}`);
      // §33 — `trimComponents`: only the components whose classes `content` / `keep` name.
      if (ctx.trimComponents && ctx.keepClass) {
        model = trimComponents(model, ctx.keepClass, (group, variant) => classNameOf("recipe", "components", group, variant));
      }

      // §28 Q1 — with utility classes, a layer splits in two: the theme in `<layer>.components`, the
      // utilities in `<layer>.utilities`, each file stating the order. §30 — globals get `<layer>.base`,
      // declared first.
      const utilityGroups = model.subsystems.utilities?.ruleSets ?? {};
      const hasUtilities = Object.keys(utilityGroups).length > 0;
      const hasBase = Object.values(model.subsystems.globals?.ruleSets ?? {}).some(group => Object.keys(group).length > 0);
      const subLayers = layerName && (hasUtilities || hasBase)
        ? { base: `${layerName}.base`, theme: `${layerName}.components`, utilities: `${layerName}.utilities` }
        : undefined;
      type LayerPart = "base" | "theme" | "utilities";
      const subLayerOrder = (): string =>
        subLayers ? `@layer ${[hasBase && subLayers.base, subLayers.theme, hasUtilities && subLayers.utilities].filter(Boolean).join(", ")};\n\n` : "";
      const layerHead = (): string => `${orderLine}${subLayerOrder()}`;
      const wrapLayer = (scss: string, part: LayerPart = "theme"): string => {
        if (!layerName || !scss) return scss;
        return `${layerHead()}@layer ${subLayers ? subLayers[part] : layerName} {\n${indentBody(scss)}\n}\n`;
      };
      const layerDoc = (theme: string, utilities: string, base = ""): string => {
        if (!layerName) return [base, theme, utilities].filter(Boolean).join("\n\n");
        if (!subLayers) return wrapLayer(theme);
        const block = (name: string, body: string): string => body && `@layer ${name} {\n${indentBody(body)}\n}\n`;
        const parts = [block(subLayers.base, base), block(subLayers.theme, theme), block(subLayers.utilities, utilities)].filter(Boolean);
        return parts.length ? `${layerHead()}${parts.join("\n")}` : "";
      };

      const safeResolve = (path: string): Literal | undefined => {
        try {
          return ctx.resolve(path);
        } catch {
          return undefined;
        }
      };

      /**
       * A token value → its SCSS text. §21: length units are resolved format-neutrally in core and baked
       * onto the leaf's `Ref.unit`; a numeric length token appends its resolved unit (looked up on the
       * token map), everything else (unit-less numbers, colours, strings) passes through raw.
       */
      const formatTokenValue = (path: string, value: Literal | undefined): string => {
        if (typeof value !== "number") return String(value ?? "");
        const unit = tokenMap[path]?.unit;
        return unit ? `${value}${unit}` : `${value}`;
      };

      const applyWrap = (value: string, wrap?: string): string => (wrap ? `${wrap}(${value})` : value);

      /** A colour token in a composed value: its `$variable`, or its resolved value when inlined. */
      const colorText = (path: string, inline: boolean): string =>
        inline ? String(safeResolve(path) ?? path) : scssVarName(path, prefix);

      /** A structured token (§15 shadow / transition, §27 gradient): its layers / parts, or undefined. */
      const structOf = (ref: Ref | undefined): StructuredValue | undefined => (ref?.struct?.length ? ref.struct : undefined);


      /** The colour tokens a composed token reads (a gradient's stops, a shadow's layers). */
      const colorDeps = (ref: Ref | undefined): string[] => (ref?.struct ? effectColors(ref.struct) : []);

      /** `animation.keyframes.<name>` → the emitted keyframe name (`df-spin`), the CSS adapter's. */
      const KEYFRAME_REF = "animation.keyframes.";
      const keyframes = model.subsystems.animation?.keyframes ?? {};
      const keyframeName = (path: string): string | undefined => {
        const name = path.startsWith(KEYFRAME_REF) ? path.slice(KEYFRAME_REF.length) : undefined;
        return name !== undefined && keyframes[name] ? `${prefix}-${sanitizeSegment(name)}` : undefined;
      };

      /** A component-local variable's CSS name, from its address (`components.checkbox.on`). */
      const localVar = (address: string): string => scssVarName(address, prefix).replace("$", "--");
      /** Sass reads a `$var` as text inside a custom property or a composite string unless it's interpolated. */
      const interpolate = (ref: Ref, value: string): string =>
        ref.ref !== undefined ? value.replace(/\$[\w-]+/g, "#{$&}") : value;

      /** Render one declaration value: a `$var` ref (default), or a baked literal (inline). */
      const renderValue = (ref: Ref, inline: boolean): string => {
        if (ref.join) return ref.join.map(part => interpolate(part, renderValue(part, inline))).join("");
        if (ref.local !== undefined) return `var(${localVar(ref.local)})`;
        if (ref.ref !== undefined) {
          const frame = keyframeName(ref.ref);
          if (frame !== undefined) return frame;
          const struct = inline ? structOf(tokenMap[ref.ref]) : undefined;
          if (struct) return applyWrap(composeEffect(struct, color => colorText(color, true)), ref.wrap);
          // §W6b — an external token has no `$var`; reference the parent's CSS variable directly.
          const external = tokenMap[ref.ref]?.external;
          if (external !== undefined) return applyWrap(`var(${external})`, ref.wrap);
          if (inline) return applyWrap(formatTokenValue(ref.ref, safeResolve(ref.ref) ?? ref.value), ref.wrap);
          return applyWrap(scssVarName(ref.ref, prefix), ref.wrap);
        }
        return applyWrap(String(ref.value ?? ""), ref.wrap);
      };

      const renderDeclarations = (decls: Record<string, Ref>, level: number, inline: boolean): string =>
        Object.entries(decls)
          .map(([key, ref]) => {
            const property = key.startsWith("components.") ? localVar(key) : key;
            const value = renderValue(ref, inline);
            return `${pad(level)}${property}: ${property.startsWith("--") ? interpolate(ref, value) : value};`;
          })
          .join("\n");

      /** The full `@media (…)` at-rule for a viewport override (empty when unresolved). The core media
       *  descriptor already includes the `@media` keyword, so it is used verbatim as the block prelude. */
      const mediaQueryFor = (override: Pick<RuleSetOverride, "breakpoint" | "query" | "orientation">): string => {
        const breakpoint = override.breakpoint;
        if (breakpoint === undefined) return "";
        const query = (override.query ?? "exact") as MediaVariant;
        const orientation = override.orientation;
        if (!orientation) return (media as MediaDescriptor<string>)[breakpoint]?.[query] ?? "";
        if (query === "min") return media.min(breakpoint, { orientation });
        if (query === "max") return media.max(breakpoint, { orientation });
        return media.exact(breakpoint, { orientation });
      };

      /** One override → its nested block (`&:hover { … }`, `@media (…) { … }`, or both). */
      const renderOverride = (override: RuleSetOverride, level: number, inline: boolean): string => {
        // `within` rules are written by renderWithin, under the recipe that carries them.
        if (override.within) return "";
        const decls = override.declarations ?? {};
        // One nested block per suffix: a vendor pseudo-element family (`range-thumb`) is written as
        // separate rules, since one unknown selector in a group drops the whole rule.
        const stateSuffixes: Array<string | undefined> = (isStateCondition(override) && conditionSuffixes(override, modes)) || [
          undefined,
        ];
        const atRule = override.breakpoint !== undefined ? mediaQueryFor(override) : undefined;
        // Nothing renderable (e.g. a pure variant/target swap — not expressible in a $var recipe class).
        if (!Object.keys(decls).length) return "";
        if (override.breakpoint !== undefined && !atRule) return "";

        return stateSuffixes
          .map(stateSuffix => {
            const open: string[] = [];
            const close: string[] = [];
            let cur = level;
            if (atRule) {
              open.push(`${pad(cur)}${atRule} {`);
              close.unshift(`${pad(cur)}}`);
              cur += 1;
            }
            // §33 — `motion-reduce` / `motion-safe` (and a utility's `print`): a nested media query.
            if (override.env) {
              open.push(`${pad(cur)}${ENV_MEDIA[override.env]} {`);
              close.unshift(`${pad(cur)}}`);
              cur += 1;
            }
            if (stateSuffix) {
              open.push(`${pad(cur)}&${stateSuffix} {`);
              close.unshift(`${pad(cur)}}`);
              cur += 1;
            }
            return [...open, renderDeclarations(decls, cur, inline), ...close].join("\n");
          })
          .join("\n");
      };

      /** Order overrides: canonical state order, base-state (no bp) before responsive. */
      const orderOverrides = (overrides: RuleSetOverride[]): RuleSetOverride[] => {
        const rank = new Map(orderStateOverrides(overrides.filter(isStateCondition)).map((o, i) => [o, i]));
        return [...overrides].sort((a, b) => {
          const abp = a.breakpoint !== undefined ? 1 : 0;
          const bbp = b.breakpoint !== undefined ? 1 : 0;
          if (abp !== bbp) return abp - bbp;
          return (rank.get(a) ?? -1) - (rank.get(b) ?? -1);
        });
      };

      /**
       * A component part's `within` rule, nested under the part with the parent selector:
       * `.<owner><condition> &<pseudo> { … }` (one owner per variant of the recipe it names), in an
       * `@media` block for a breakpoint. Compiles to the CSS adapter's selectors.
       */
      const renderWithin = (override: RuleSetOverride, group: string, level: number, inline: boolean): string => {
        const owners = withinRecipes(model.subsystems.components?.ruleSets, group, override.within!)?.map(
          ([owner, recipe]) => `.${classNameOf("recipe", "components", owner, recipe)}`,
        );
        if (!owners) throw new Error(`scss adapter: a state is within "${override.within}", which is not a recipe.`);
        const decls = override.declarations ?? {};
        if (!Object.keys(decls).length) return "";
        const atRule = override.breakpoint !== undefined ? mediaQueryFor(override) : undefined;
        if (override.breakpoint !== undefined && !atRule) return "";
        const condition = elementConditionSuffix(override, modes) ?? "";
        return (pseudoSuffixes(override.pseudo) ?? [])
          .map(pseudo => {
            const cur = atRule ? level + 1 : level;
            const rule = [
              `${pad(cur)}${owners.map(owner => `${owner}${condition} &${pseudo}`).join(", ")} {`,
              renderDeclarations(decls, cur + 1, inline),
              `${pad(cur)}}`,
            ].join("\n");
            return atRule ? `${pad(level)}${atRule} {\n${rule}\n${pad(level)}}` : rule;
          })
          .join("\n");
      };

      /** Render a `{ declarations, overrides }` block under a selector (recipe class / reset selector). */
      const renderRuleSet = (
        selector: string,
        declarations: Record<string, Ref>,
        overrides: RuleSetOverride[],
        inline: boolean,
        within?: { group: string; overrides: RuleSetOverride[] },
      ): string => {
        const parts: string[] = [`${selector} {`];
        const base = renderDeclarations(declarations, 1, inline);
        if (base) parts.push(base);
        for (const override of orderOverrides(overrides)) {
          const block = renderOverride(override, 1, inline);
          if (block) parts.push(block);
        }
        // `within` rules last, after the part's own states (as in the CSS output).
        for (const override of within?.overrides ?? []) {
          const block = renderWithin(override, within!.group, 1, inline);
          if (block) parts.push(block);
        }
        parts.push(`}`);
        return parts.join("\n");
      };

      /**
       * Render a themed globals element (§9) `kind:"globals"` rule-set → a bare, nested SCSS block:
       * `selector { <decls>; <&:state / @media overrides>; &.<variant> { <delta>; <overrides> } }`.
       * Unlike the preset `:where()` reset layer, the selector is bare (higher tier) and each
       * delta-only variant nests as `&.<variant>`.
       */
      const renderGlobalsElement = (ruleSet: RuleSet, inline: boolean): string => {
        const selector = ruleSet.selector ?? "*";
        const parts: string[] = [`${selector} {`];
        const base = renderDeclarations(ruleSet.declarations, 1, inline);
        if (base) parts.push(base);
        for (const override of orderOverrides(ruleSet.overrides)) {
          const block = renderOverride(override, 1, inline);
          if (block) parts.push(block);
        }
        for (const [variantName, variant] of Object.entries(ruleSet.variants ?? {})) {
          const vparts: string[] = [`${pad(1)}&.${variantName} {`];
          const vbase = renderDeclarations(variant.declarations, 2, inline);
          if (vbase) vparts.push(vbase);
          for (const override of orderOverrides(variant.overrides)) {
            const block = renderOverride(override, 2, inline);
            if (block) vparts.push(block);
          }
          vparts.push(`${pad(1)}}`);
          parts.push(vparts.join("\n"));
        }
        parts.push(`}`);
        return parts.join("\n");
      };

      // ── Precompute class names for every recipe/utility variant (components' class list needs
      //    sibling classes) — mirrors the CSS adapter's `selectors` map. ──
      const selectors: Record<string, Record<string, Record<string, string>>> = {};
      for (const [subsystem, subModel] of Object.entries(model.subsystems)) {
        if (subsystem === "components" || subsystem === "globals") continue;
        for (const [group, ruleSetGroup] of Object.entries(subModel.ruleSets ?? {})) {
          for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
            (selectors[subsystem] ??= {})[group] ??= {};
            // Layout columns: the grid takes `<prefix>-columns`; a child rule-set's class is its own
            // bare class (scoped under the grid), and the every-child rule has none.
            if (ruleSet.child) {
              if (ruleSet.child.class) selectors[subsystem][group][variant] = ruleSet.child.class;
              continue;
            }
            if (ruleSet.kind === "utility" && ruleSet.utility) {
              // A utility class (§28): named through the `utility` kind; a build's `content` scan drops unused ones.
              const name = classNameOf("utility", subsystem, group, variant, ruleSet.utility);
              if (!ctx.keepClass || ctx.keepClass(name)) selectors[subsystem][group][variant] = name;
              continue;
            }
            selectors[subsystem][group][variant] =
              subsystem === "layout" && group === "columns" && variant === "grid"
                ? classNameOf("columns", subsystem, group, variant)
                : classNameOf("recipe", subsystem, group, variant);
          }
        }
      }

      // ── Components: option-C class list (referenced recipe classes + own delta class). ──
      const componentClasses: Record<string, Record<string, ResolvedComponentClass>> = {};
      const components = model.subsystems.components;
      if (components) {
        for (const [group, ruleSetGroup] of Object.entries(components.ruleSets ?? {})) {
          for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
            const ownClass = classNameOf("recipe", "components", group, variant);
            const referenced = (ruleSet.references ?? [])
              .map(reference => {
                const parsed = parseRuleSetReference(reference);
                return parsed ? selectors[parsed.subsystem]?.[parsed.group]?.[parsed.variant] : undefined;
              })
              .filter((cls): cls is string => cls !== undefined);
            const classList = [...referenced, ownClass];
            (componentClasses[group] ??= {})[variant] = { className: classList.join(" "), classList };
          }
        }
      }

      // ── Moded tokens (§30) ──
      // A Sass variable holds one value, fixed at compile time, so a token a mode changes is a CSS
      // custom property: `$df-colors-accent: var(--df-colors-accent);`, its `:root` and mode blocks
      // written as the CSS adapter writes them (same selectors, OS preference, restore blocks), next to
      // the `$variables`. A token no mode touches keeps its plain value. Inline bakes base values.
      type VariablesNode = { kind: "variables"; selector: string; media?: string; variables: Record<string, string> };
      let modedCache: { nodes: VariablesNode[]; moded: Set<string>; varOf: (path: string) => string | undefined } | undefined;
      const modedVars = () => {
        if (modedCache) return modedCache;
        const hasModes = Object.values(model.subsystems).some(sub =>
          Object.values(sub.properties ?? {}).some(property => (property as { modes?: unknown[] }).modes?.length),
        );
        if (optionInline || !hasModes) return (modedCache = { nodes: [], moded: new Set(), varOf: () => undefined });
        const css = (createCssAdapter({ prefix, ...(options.modePrefix ? { modePrefix: options.modePrefix } : {}), ...(options.colorScheme ? { colorScheme: options.colorScheme } : {}) }) as unknown as {
          bind: (m: ThemeModel, c: RenderContext) => { extend: (x: object) => { nodes: Array<{ kind: string }>; varName: (path: string) => string | undefined } };
        })
          .bind(model, ctx)
          .extend({});
        const nodes = css.nodes.filter((node): node is VariablesNode => node.kind === "variables");
        const moded = new Set<string>();
        for (const node of nodes) if (node.selector !== ":root") for (const name of Object.keys(node.variables)) moded.add(name);
        // §33 — `light-dark()`: a colour lives on `:root` only, as its light/dark pair, and so does every var
        // that reads one; each stays a custom property (a Sass value would fix the light one).
        const root = nodes.filter(node => node.selector === ":root" && !node.media).flatMap(node => Object.entries(node.variables));
        const pairs = root.filter(([, value]) => String(value).includes("light-dark("));
        for (const [name] of pairs) moded.add(name);
        for (let grew = pairs.length > 0; grew; ) {
          grew = false;
          for (const [name, value] of root) {
            if (moded.has(name)) continue;
            if ((String(value).match(/var\(--[^),\s]+/g) ?? []).some(match => moded.has(match.slice(4)))) {
              moded.add(name);
              grew = true;
            }
          }
        }
        moded.delete("color-scheme");
        return (modedCache = { nodes, moded, varOf: css.varName });
      };
      /** `--df-x` when the token at `path` changes with a mode. */
      const modedVarOf = (path: string): string | undefined => {
        const { moded, varOf } = modedVars();
        if (!moded.size) return undefined;
        const name = varOf(path);
        return name && moded.has(name) ? name : undefined;
      };
      /**
       * The CSS blocks of the moded vars `keep` accepts, plus every var their values read, until each
       * `var()` in the blocks is defined.
       */
      const modedBlocks = (keep: (name: string) => boolean = () => true): string => {
        const { nodes, moded } = modedVars();
        const wanted = new Set([...moded].filter(keep));
        if (!wanted.size) return "";
        // §33 — the `color-scheme` that picks a `light-dark()` value goes wherever the theme blocks go.
        wanted.add("color-scheme");
        for (let grew = true; grew; ) {
          grew = false;
          for (const node of nodes) {
            for (const [name, value] of Object.entries(node.variables)) {
              if (!wanted.has(name)) continue;
              for (const match of String(value).match(/var\(--[^),\s]+/g) ?? []) {
                const dep = match.slice(4);
                if (!wanted.has(dep)) {
                  wanted.add(dep);
                  grew = true;
                }
              }
            }
          }
        }
        const blocks: string[] = [];
        for (const node of nodes) {
          const vars = Object.entries(node.variables).filter(([name]) => wanted.has(name));
          if (!vars.length) continue;
          const body = vars.map(([name, value]) => `${name}: ${value};`);
          const rule = (depth: number) => `${pad(depth)}${node.selector} {\n${body.map(line => `${pad(depth + 1)}${line}`).join("\n")}\n${pad(depth)}}`;
          blocks.push(node.media ? `${node.media} {\n${rule(1)}\n}` : rule(0));
        }
        return blocks.join("\n");
      };

      // ── Primitives ──
      /** One token's `$variable: value;` line (composed for a gradient, shadow or transition). */
      const definitionOf = (path: string): string | undefined => {
        const ref = tokenMap[path];
        if (!ref || ref.external !== undefined) return undefined; // §W6b — parent owns the var
        const moded = modedVarOf(path);
        if (moded) return `${scssVarName(path, prefix)}: var(${moded});`;
        const struct = structOf(ref);
        if (struct) return `${scssVarName(path, prefix)}: ${composeEffect(struct, color => colorText(color, false))};`;
        const value = safeResolve(path) ?? ref.value;
        return value === undefined ? undefined : `${scssVarName(path, prefix)}: ${formatTokenValue(path, value)};`;
      };

      const renderVariablesFor = (subsystem: string): string => {
        // Inline bakes values into declarations, so there are no `$variables` to define.
        if (optionInline) return "";
        const prefixDot = `${subsystem}.`;
        const lines: string[] = [];
        for (const path of Object.keys(tokenMap)) {
          if (!path.startsWith(prefixDot)) continue;
          const line = definitionOf(path);
          if (line) lines.push(line);
        }
        const varPrefix = `--${sanitizeSegment(prefix)}-${sanitizeSegment(subsystem)}-`;
        const blocks = modedBlocks(name => name.startsWith(varPrefix));
        return [lines.join("\n"), blocks].filter(Boolean).join("\n\n");
      };

      /** `@keyframes df-spin { … }` for the named keyframes (all of them by default). */
      const renderKeyframes = (inline: boolean, names: Iterable<string> = Object.keys(keyframes)): string =>
        [...names]
          .map(name => {
            const steps = keyframes[name].steps.map(step => {
              const decls = Object.entries(step.declarations)
                .map(([property, ref]) => `${pad(2)}${property}: ${renderValue(ref, inline)};`)
                .join("\n");
              return `${pad(1)}${step.stop} {\n${decls}\n${pad(1)}}`;
            });
            return `@keyframes ${prefix}-${sanitizeSegment(name)} {\n${steps.join("\n")}\n}`;
          })
          .join("\n\n");

      const renderRecipeFor = (subsystem: string, group: string, variant: string, inline: boolean): string => {
        const ruleSet = model.subsystems[subsystem]?.ruleSets?.[group]?.[variant];
        if (!ruleSet) return "";
        if (ruleSet.kind === "globals") {
          return renderGlobalsElement(ruleSet, inline);
        }
        if (ruleSet.kind === "reset") {
          const target = ruleSet.selector ?? "*";
          return renderRuleSet(`:where(${target})`, ruleSet.declarations, ruleSet.overrides, inline);
        }
        if (ruleSet.child) {
          const parent = selectors[subsystem]?.[group]?.[ruleSet.child.of];
          if (!parent) return "";
          const selector = ruleSet.child.class ? `.${parent} > ${classSelector(ruleSet.child.class)}` : `:where(.${parent} > *)`;
          return renderRuleSet(selector, ruleSet.declarations, ruleSet.overrides, inline);
        }
        const cls =
          subsystem === "components"
            ? classNameOf("recipe", "components", group, variant)
            : selectors[subsystem]?.[group]?.[variant];
        if (!cls) return "";
        const within =
          subsystem === "components"
            ? { group, overrides: withinOverridesOf(model.subsystems.components!.ruleSets![group], variant) }
            : undefined;
        return renderRuleSet(`.${cls}`, ruleSet.declarations, ruleSet.overrides, inline, within);
      };

      /**
       * §32 — `shareVariantBase`: a component group's rules, the declarations a run of consecutive variants
       * shares written once under a selector list (`.a, .b { … }`) before them. A declaration is shared when
       * every variant of the window renders it alike and no variant sets a property of its family elsewhere
       * (its other declarations, any state / mode / breakpoint / `within` rule): hoisting it then changes no
       * outcome, even for an element carrying two of the classes. A window needs three shared declarations.
       */
      const familyOf = (property: string): string => {
        if (property.startsWith("--")) return property;
        if (/^(inset|top|right|bottom|left)(-|$)/.test(property)) return "inset";
        if (/^(gap|row-gap|column-gap)$/.test(property)) return "gap";
        if (/^(place|align|justify)-/.test(property)) return "place";
        return property.split("-")[0];
      };
      const sharedGroup = (group: string, ruleSetGroup: RuleSetGroup, inline: boolean): string[] => {
        const variants = Object.keys(ruleSetGroup);
        const plain = (v: string): boolean => {
          const rs = ruleSetGroup[v];
          return !rs.child && rs.kind !== "globals" && rs.kind !== "reset";
        };
        const line = (rs: RuleSet, key: string): string => renderDeclarations({ [key]: rs.declarations[key] }, 1, inline);
        const touched = (rs: RuleSet, variant: string): Set<string> => {
          const families = new Set<string>();
          const within = withinOverridesOf(ruleSetGroup, variant);
          for (const o of [...rs.overrides, ...within]) for (const key of Object.keys(o.declarations ?? {})) families.add(familyOf(key));
          return families;
        };
        const sharedOf = (window: string[]): string[] => {
          const sets = window.map(v => ruleSetGroup[v]);
          const [first, ...rest] = sets;
          let common = Object.keys(first.declarations).filter(k => rest.every(rs => k in rs.declarations && line(rs, k) === line(first, k)));
          const blocked = new Set<string>();
          window.forEach((v, i) => touched(sets[i], v).forEach(f => blocked.add(f)));
          for (;;) {
            const keep = new Set(common.filter(k => !blocked.has(familyOf(k))));
            let grew = false;
            for (const rs of sets) {
              for (const k of Object.keys(rs.declarations)) {
                if (!keep.has(k) && !blocked.has(familyOf(k))) {
                  blocked.add(familyOf(k));
                  grew = true;
                }
              }
            }
            common = [...keep];
            if (!grew) return common.filter(k => !blocked.has(familyOf(k)));
          }
        };
        const out: string[] = [];
        for (let i = 0; i < variants.length; ) {
          if (!plain(variants[i])) {
            const rule = renderRecipeFor("components", group, variants[i], inline);
            if (rule) out.push(rule);
            i++;
            continue;
          }
          let stop = i + 1;
          let shared: string[] = [];
          while (stop < variants.length && plain(variants[stop])) {
            const next = sharedOf(variants.slice(i, stop + 1));
            if (next.length < 3) break;
            shared = next;
            stop++;
          }
          const window = variants.slice(i, stop);
          if (window.length > 1) {
            const first = ruleSetGroup[window[0]];
            const selectorsOf = window.map(v => `.${classNameOf("recipe", "components", group, v)}`);
            out.push(`${selectorsOf.join(", ")} {\n${renderDeclarations(Object.fromEntries(shared.map(k => [k, first.declarations[k]])), 1, inline)}\n}`);
          }
          for (const v of window) {
            const rs = ruleSetGroup[v];
            const own = window.length > 1 ? Object.fromEntries(Object.entries(rs.declarations).filter(([k]) => !shared.includes(k))) : rs.declarations;
            const within = { group, overrides: withinOverridesOf(ruleSetGroup, v) };
            const rule = renderRuleSet(`.${classNameOf("recipe", "components", group, v)}`, own, rs.overrides, inline, within);
            if (rule.split("\n").length > 2) out.push(rule);
          }
          i = stop;
        }
        return out;
      };

      // §30 — the forced-colors fixes of one rule set: its base rule and each state rule (not `within`,
      // not a breakpoint), judged on the baked values. Rendered as one block outside the layer.
      type ForcedRule = [selector: string, body: string];
      const forcedColorsOf = (
        selector: string,
        declarations: Record<string, Ref>,
        overrides: readonly RuleSetOverride[],
        within?: { group: string; overrides: readonly RuleSetOverride[] },
      ): ForcedRule[] => {
        if (!options.forcedColors) return [];
        const inputs = (decls: Record<string, Ref>) =>
          Object.entries(decls).map(([property, ref]) => ({ property, value: renderValue(ref, true) }));
        const rules: ForcedRule[] = [];
        const add = (sel: string, decls: Record<string, Ref>): void => {
          const fix = forcedColorsFix(sel, inputs(decls));
          if (fix.length) rules.push([sel, fix.map(d => `    ${d.property}: ${d.value};`).join("\n")]);
        };
        add(selector, declarations);
        for (const override of overrides) {
          if (override.within || override.breakpoint !== undefined || !isStateCondition(override)) continue;
          for (const suffix of conditionSuffixes(override, modes) || []) add(`${selector}${suffix}`, override.declarations ?? {});
        }
        // `within` rules: the part under each owner recipe (as renderWithin writes them).
        for (const override of within?.overrides ?? []) {
          if (override.breakpoint !== undefined) continue;
          const owners = withinRecipes(model.subsystems.components?.ruleSets, within!.group, override.within!) ?? [];
          const condition = elementConditionSuffix(override, modes) ?? "";
          for (const pseudo of pseudoSuffixes(override.pseudo) ?? []) {
            for (const [owner, recipe] of owners) {
              add(`.${classNameOf("recipe", "components", owner, recipe)}${condition} ${selector}${pseudo}`, override.declarations ?? {});
            }
          }
        }
        return rules;
      };
      const forcedColorsBlock = (rules: readonly ForcedRule[]): string => {
        const byBody = new Map<string, string[]>();
        for (const [selector, body] of rules) {
          const selectors = byBody.get(body) ?? [];
          if (!selectors.includes(selector)) selectors.push(selector);
          byBody.set(body, selectors);
        }
        if (!byBody.size) return "";
        // Edges first, focus rings last, so a focused part that also matches an edge rule shows its ring.
        const groups = [...byBody];
        const ordered = [...groups.filter(([, s]) => !isForcedColorsFocus(s[0])), ...groups.filter(([, s]) => isForcedColorsFocus(s[0]))];
        const blocks = ordered.map(([body, selectors]) => `  ${selectors.join(",\n  ")} {\n${body}\n  }`);
        return `@media ${FORCED_COLORS_QUERY} {\n${blocks.join("\n\n")}\n}\n`;
      };
      const withForcedColors = (scss: string, rules: readonly ForcedRule[]): string => {
        const block = forcedColorsBlock(rules);
        return block ? `${scss.trimEnd()}${scss.trim() ? "\n\n" : ""}${block}` : scss;
      };
      /** Every recipe rule's fixes (not globals, resets or utilities), in document order. */
      const allForcedColors = (): ForcedRule[] => {
        if (!options.forcedColors) return [];
        const rules: ForcedRule[] = [];
        for (const [subsystem, subModel] of Object.entries(model.subsystems)) {
          if (subsystem === "utilities") continue;
          for (const [group, ruleSetGroup] of Object.entries(subModel.ruleSets ?? {})) {
            for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
              if (ruleSet.kind === "globals" || ruleSet.kind === "reset") continue;
              let selector: string | undefined;
              if (ruleSet.child) {
                const parent = selectors[subsystem]?.[group]?.[ruleSet.child.of];
                selector = parent && ruleSet.child.class ? `.${parent} > ${classSelector(ruleSet.child.class)}` : undefined;
              } else {
                const cls = subsystem === "components" ? classNameOf("recipe", "components", group, variant) : selectors[subsystem]?.[group]?.[variant];
                selector = cls ? `.${cls}` : undefined;
              }
              const within = subsystem === "components" && !ruleSet.child
                ? { group, overrides: withinOverridesOf(model.subsystems.components!.ruleSets![group], variant) }
                : undefined;
              if (selector) rules.push(...forcedColorsOf(selector, ruleSet.declarations, ruleSet.overrides, within));
            }
          }
        }
        return rules;
      };

      // Aggregate builders (reused by the aggregators, `extend`, and `emit`).
      const allVariables = (): string =>
        Object.keys(model.subsystems)
          .map(renderVariablesFor)
          .filter(Boolean)
          .join("\n\n");

      /**
       * Rules: `theme` (everything but globals and utilities, keyframes first), `base` (globals),
       * `utilities`, `rules` (theme + globals in model order, for an unlayered file), or `all`.
       */
      const allRecipes = (part: LayerPart | "rules" | "all" = "all"): string => {
        const parts: string[] = [];
        for (const [subsystem, subModel] of Object.entries(model.subsystems)) {
          const own: LayerPart = subsystem === "utilities" ? "utilities" : subsystem === "globals" ? "base" : "theme";
          if (part === "rules" ? own === "utilities" : part !== "all" && part !== own) continue;
          for (const [group, ruleSetGroup] of Object.entries(subModel.ruleSets ?? {})) {
            if (subsystem === "components" && options.shareVariantBase) {
              parts.push(...sharedGroup(group, ruleSetGroup, optionInline));
              continue;
            }
            for (const variant of Object.keys(ruleSetGroup)) {
              const rule = renderRecipeFor(subsystem, group, variant, optionInline);
              if (rule) parts.push(rule);
            }
          }
        }
        const frames = part === "theme" || part === "rules" || part === "all" ? renderKeyframes(optionInline) : "";
        return [frames, ...parts].filter(Boolean).join("\n\n");
      };

      const allScss = (): string => [allVariables(), allRecipes()].filter(Boolean).join("\n\n");
      /**
       * The whole document, layered: variables and the theme's rules, then the utilities. With two
       * sublayers the `$variables` go first, outside both: Sass scopes a variable to its block, and they
       * write no CSS.
       */
      /**
       * §30 — a scoped child theme: Sass values are fixed at compile time, so the scope holds each rule with
       * its values baked, under the selector (`S { .df-… { … } }`). A delta keeps the rules whose baked
       * output differs from the parent's (a changed token reaches every rule that reads it); `isolate`
       * keeps every rule. Globals stay with the parent.
       */
      const scope = ctx.scope;
      const scopedScss = (): string => {
        const S = scope!.selector;
        const baked = { ...options, inline: true, layer: undefined, forcedColors: false };
        const child = createScssAdapter(baked).bind(model, { ...ctx, scope: undefined });
        const parent = scope!.isolate ? undefined : createScssAdapter(baked).bind(scope!.parent.model, scope!.parent.ctx);
        const parts: Record<"theme" | "utilities", string[]> = { theme: [], utilities: [] };
        for (const [subsystem, subModel] of Object.entries(model.subsystems)) {
          if (subsystem === "globals") continue;
          for (const [group, ruleSetGroup] of Object.entries(subModel.ruleSets ?? {})) {
            for (const variant of Object.keys(ruleSetGroup)) {
              const rule = child.renderRecipe(subsystem, group, variant);
              if (!rule || (parent && parent.renderRecipe(subsystem, group, variant) === rule)) continue;
              parts[subsystem === "utilities" ? "utilities" : "theme"].push(rule);
            }
          }
        }
        const under = (rules: string[]): string => (rules.length ? `${S} {\n${indentBody(rules.join("\n\n"))}\n}` : "");
        const frames = scope!.isolate ? renderKeyframes(true) : "";
        return layerDoc([frames, under(parts.theme)].filter(Boolean).join("\n\n"), under(parts.utilities));
      };

      const layeredScss = (): string => {
        if (scope) return scopedScss();
        const utilities = allRecipes("utilities");
        if (!subLayers) {
          return withForcedColors(layerDoc([allVariables(), allRecipes("rules")].filter(Boolean).join("\n\n"), utilities), allForcedColors());
        }
        const variables = allVariables();
        const doc = layerDoc(allRecipes("theme"), utilities, allRecipes("base"));
        return withForcedColors(variables ? `${variables}\n\n${doc}` : doc, allForcedColors());
      };

      const collectClasses = (): Record<string, Record<string, Record<string, unknown>>> => {
        const out: Record<string, Record<string, Record<string, unknown>>> = {};
        for (const [subsystem, groups] of Object.entries(selectors)) {
          const g: Record<string, Record<string, string>> = {};
          for (const [group, variants] of Object.entries(groups)) g[group] = { ...variants };
          out[subsystem] = g;
        }
        if (components) out.components = componentClasses;
        return out;
      };

      return {
        recipeName(subsystem, group, variant) {
          const ruleSet = model.subsystems[subsystem]?.ruleSets?.[group]?.[variant];
          if (ruleSet?.kind === "reset" || ruleSet?.kind === "globals") return "";
          if (subsystem === "components") return classNameOf("recipe", "components", group, variant);
          return selectors[subsystem]?.[group]?.[variant] ?? "";
        },

        // Preview (§20): a browser can't load Sass — the partials must be compiled first. Token
        // plates still render from the format-neutral export; recipes are listed by name only.
        describePreview(): PreviewDescriptor {
          return {
            stylesheets: [],
            unavailable:
              "This target emits Sass partials, which a browser cannot load directly — compile them " +
              "to CSS first (or add a CSS target to this config) for a live render. Token values " +
              "below are exact; recipe class names are the ones the partials compile to.",
          };
        },

        // Self-documentation: the REAL class names recipes compile to (globals/reset carry no class),
        // plus Sass-specific `@use` prose for the emitted guide (llms.txt).
        describeUsage(): UsageDescriptor {
          const recipes: UsageRecipe[] = [];
          for (const [subsystem, sub] of Object.entries(model.subsystems)) {
            for (const [group, ruleSetGroup] of Object.entries(sub.ruleSets ?? {})) {
              for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
                if (ruleSet?.kind === "reset" || ruleSet?.kind === "globals") continue;
                const name =
                  subsystem === "components"
                    ? classNameOf("recipe", "components", group, variant)
                    : selectors[subsystem]?.[group]?.[variant] ?? "";
                if (name) recipes.push({ subsystem, group, variant, name });
              }
            }
          }
          return {
            format: "scss",
            summary: [
              "This theme is emitted as Sass partials: a `$`-variables layer plus recipe rules that compile to CSS classes.",
              'Pull it into your Sass entry with `@use`: `@use "theme" as *;` (or `@use "variables" as *;` for just the tokens), then compile to CSS.',
              'Apply the recipe class names below to your markup: `<button class="<class>">`. Values resolve through Sass variables (or baked literals under the `inline` option).',
              "A token a mode changes is a CSS custom property (`$x: var(--x)`) with its mode blocks next to the variables; set the mode attribute on any element. Other tokens are plain Sass values.",
            ],
            recipes,
            modeAttributeOf: mode => modeAttribute(mode, modes),
          };
        },
        renderRecipe(subsystem, group, variant) {
          return renderRecipeFor(subsystem, group, variant, optionInline);
        },
        renderVariables(subsystem) {
          return renderVariablesFor(subsystem);
        },
        join(parts) {
          return parts.filter(Boolean).join("\n\n");
        },

        // The full document is variables-then-rules; override so the aggregate ordering is explicit.
        renderAllVariables: allVariables,
        renderAllRecipes: allRecipes,
        renderAll: allScss,

        extend() {
          return {
            media,
            get scss() {
              return layeredScss();
            },
            get variablesScss() {
              return allVariables();
            },
            get rulesScss() {
              return allRecipes();
            },
            get classes() {
              return collectClasses();
            },
          };
        },

        emit(plan) {
          const type = plan?.type ?? "single";
          if (scope && type !== "single") {
            throw new Error(`scss adapter: a scoped child theme emits one file (single), not '${type}': its rules carry baked values, so there's no variables partial to split out.`);
          }

          if (type === "single") {
            const file = plan?.type === "single" ? plan.file : "theme.scss";
            return { files: { [scssName(file)]: layeredScss() } };
          }

          // Baking values leaves no `$variables` to split out — contradicts every multi-file mode.
          if (optionInline && (type === "split" || type === "subsystem")) {
            throw new Error(
              `scss adapter: emit mode '${type}' cannot be combined with the global inline option ` +
                `(inline bakes values, leaving no $variables file)`,
            );
          }

          if (plan?.type === "split") {
            // A `_variables.scss` partial + a rules file that `@use`s it (Sass module system — NOT
            // the banned `@import`), so the rules' `$dt-…` refs resolve.
            const varsFile = scssPartial(plan.variables);
            const rulesFile = scssName(plan.file);
            const use = `@use "${useRef(varsFile)}" as *;\n\n`;
            // `utilities` names the utility classes' own file and `base` the globals' own file (§30);
            // without them they join the rules file, each in its sublayer.
            const utilities = allRecipes("utilities");
            const base = allRecipes("base");
            const rules = subLayers
              ? layerDoc(allRecipes("theme"), plan.utilities ? "" : utilities, plan.base ? "" : base)
              : layerDoc(allRecipes(plan.base ? "theme" : "rules"), plan.utilities ? "" : utilities);
            return {
              files: {
                [rulesFile]: withForcedColors(`${use}${rules}`, allForcedColors()),
                ...(plan.utilities && utilities ? { [scssName(plan.utilities)]: `${use}${wrapLayer(utilities, "utilities")}` } : {}),
                ...(plan.base && base ? { [scssName(plan.base)]: `${use}${wrapLayer(base, "base")}` } : {}),
                [varsFile]: allVariables(),
              },
            };
          }

          if (plan?.type === "subsystem") {
            // Per-subsystem Sass files need cross-subsystem `@use` wiring (a component `@use`s the
            // colors/typography/… partials it composes). Deferred — a clear, honest v1 boundary.
            throw new Error("scss adapter: emit mode 'subsystem' is not supported yet");
          }

          if (plan?.type === "components") {
            // Each component variant → one self-contained class (its merged declarations). `inline`
            // (default true) bakes values; `inline: false` keeps `$var` refs + a tree-shaken partial.
            const componentRuleSets = model.subsystems.components?.ruleSets ?? {};
            const inline = plan.inline;

            const filesByName: Record<string, string[]> = {};
            const forcedByFile: Record<string, ForcedRule[]> = {};
            const keyframesByFile: Record<string, Set<string>> = {};
            const referencedPaths: string[] = [];
            const seen = new Set<string>();
            const reference = (path: string): void => {
              if (seen.has(path)) return;
              seen.add(path);
              referencedPaths.push(path);
            };

            for (const [group, ruleSetGroup] of Object.entries(componentRuleSets)) {
              for (const variant of Object.keys(ruleSetGroup)) {
                const merged = mergeComponentRuleSet(model, group, variant);
                const selector = `.${classNameOf("recipe", "components", group, variant)}`;
                // Flatten the merged view into a rule-set shape renderRuleSet understands.
                const overrides: RuleSetOverride[] = [
                  ...Object.entries(merged.states).map(([state, declarations]) => ({ state, declarations })),
                  ...merged.responsive.map(entry => {
                    const { declarations, ...condition } = entry;
                    return { ...condition, declarations } as RuleSetOverride;
                  }),
                ];
                const rule = renderRuleSet(selector, merged.base, overrides, inline, { group, overrides: orderWithin(merged.within) });
                const filename = scssName(plan.filename({ group, variant }));
                (filesByName[filename] ??= []).push(rule);
                (forcedByFile[filename] ??= []).push(...forcedColorsOf(selector, merged.base, overrides, { group, overrides: orderWithin(merged.within) }));

                for (const path of merged.referencedPaths) {
                  // A keyframe the part names goes in its file, and the tokens its steps read join the partial.
                  if (keyframeName(path) !== undefined) {
                    const name = path.slice(KEYFRAME_REF.length);
                    (keyframesByFile[filename] ??= new Set()).add(name);
                    for (const step of keyframes[name].steps) {
                      for (const ref of Object.values(step.declarations)) if (ref.ref !== undefined && !inline) reference(ref.ref);
                    }
                  } else if (!inline) {
                    reference(path);
                  }
                }
              }
            }
            for (const [filename, names] of Object.entries(keyframesByFile)) filesByName[filename].push(renderKeyframes(inline, names));

            // The utility classes' own file (§28): baked, or reading `$variables` that join the partial.
            let utilitiesFile: [name: string, rules: string] | undefined;
            if (plan.utilities && hasUtilities) {
              const rules: string[] = [];
              for (const [group, ruleSetGroup] of Object.entries(utilityGroups)) {
                for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
                  const rule = renderRecipeFor("utilities", group, variant, inline);
                  if (!rule) continue;
                  rules.push(rule);
                  if (inline) continue;
                  for (const declarations of [ruleSet.declarations, ...ruleSet.overrides.map(o => o.declarations ?? {})]) {
                    for (const ref of Object.values(declarations)) if (ref.ref !== undefined) reference(ref.ref);
                  }
                }
              }
              if (rules.length) utilitiesFile = [scssName(plan.utilities), wrapLayer(rules.join("\n\n"), "utilities")];
            }

            // The globals' own file (§30): element rules and resets, baked or reading `$variables`.
            let baseFile: [name: string, rules: string] | undefined;
            if (plan.base && hasBase) {
              const rules: string[] = [];
              for (const [group, ruleSetGroup] of Object.entries(model.subsystems.globals?.ruleSets ?? {})) {
                for (const [variant, ruleSet] of Object.entries(ruleSetGroup)) {
                  const rule = renderRecipeFor("globals", group, variant, inline);
                  if (!rule) continue;
                  rules.push(rule);
                  if (inline) continue;
                  for (const declarations of [ruleSet.declarations, ...ruleSet.overrides.map(o => o.declarations ?? {})]) {
                    for (const ref of Object.values(declarations)) if (ref.ref !== undefined) reference(ref.ref);
                  }
                }
              }
              if (rules.length) baseFile = [scssName(plan.base), wrapLayer(rules.join("\n\n"), "base")];
            }

            const files: Record<string, string> = {};
            const usesVars = !inline && referencedPaths.length > 0 && plan.variables !== false;
            if (baseFile) {
              files[baseFile[0]] = usesVars ? `@use "${useRef(scssPartial(plan.variables as string))}" as *;\n\n${baseFile[1]}` : baseFile[1];
            }
            if (utilitiesFile) {
              files[utilitiesFile[0]] = usesVars ? `@use "${useRef(scssPartial(plan.variables as string))}" as *;\n\n${utilitiesFile[1]}` : utilitiesFile[1];
            }
            for (const [name, parts] of Object.entries(filesByName)) {
              const body = wrapLayer(parts.join("\n\n"));
              files[name] = withForcedColors(usesVars ? `@use "${useRef(scssPartial(plan.variables as string))}" as *;\n\n${body}` : body, forcedByFile[name] ?? []);
            }

            // Tree-shaken variables partial — only the referenced token paths — unless `variables: false`.
            if (!inline && plan.variables !== false) {
              // A composed token's colours are defined first, so Sass finds them.
              const defined = new Set<string>();
              const lines: string[] = [];
              const define = (path: string): void => {
                if (defined.has(path)) return;
                defined.add(path);
                colorDeps(tokenMap[path]).forEach(define);
                const line = definitionOf(path);
                if (line) lines.push(line);
              };
              referencedPaths.forEach(define);
              const modedNames = new Set([...defined].map(modedVarOf).filter((name): name is string => !!name));
              const blocks = modedBlocks(name => modedNames.has(name));
              if (lines.length) files[scssPartial(plan.variables)] = [lines.join("\n"), blocks].filter(Boolean).join("\n\n");
            }

            return { files };
          }

          throw new Error(`scss adapter: emit mode '${type}' not yet implemented`);
        },
      };
    },
  };

  return defineAdapter<ScssUnit, ScssThemeExtension>(spec);
};
