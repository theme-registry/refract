/**
 * The literal theme object (§8) — the SC target's replacement for CSS `:root` variables.
 *
 * `buildThemeData` walks the Model's property tokens into a nested `{ [subsystem]: { [camelKey]: literal } }`
 * tree (variants/extras fold into their group as camelCased keys — `primary` → `primaryText`), plus a
 * parallel `modes` tree (§10.3 appearance-mode overrides — only the fields a mode redefines). The object
 * **is** the indirection: values are resolved literals, no `var()`. The same data serves two sinks — a
 * live JS object for the runtime `theme` (recipes read it from styled-components context) and an
 * object-literal source string for `emit()`.
 *
 * Structured compound tokens (§15 shadow / transition `Ref.struct`) are **skipped** — the SC adapter's
 * structured composition is deferred, exactly as the prior stylesheet lane skipped their `:root` vars.
 * A gradient (§27) is the exception: it composes to a CSS string with its stop colours resolved, and
 * again per appearance mode when one of those colours changes.
 */
import type { GradientLayer, ThemeModel, Ref, Literal } from "@theme-registry/refract";
import { themeKey } from "./identifiers";

/** A resolved literal in the theme object: a number stays a number (`fontWeight`), a length/colour is a string. */
export type ThemeLiteral = string | number;
type ThemeTree = Record<string, Record<string, ThemeLiteral>>;
type ModesTree = Record<string, ThemeTree>;

export interface ThemeData {
  /** `subsystem → key → literal` (no `modes` / helpers — those are attached by the caller). */
  readonly tree: ThemeTree;
  /** `mode → subsystem → key → literal` — only the fields each mode redefines. */
  readonly modes: ModesTree;
  /** The mode names present (`["dark"]`), in first-seen order. */
  readonly modeNames: string[];
  /** Every dotted token path that made it into the tree (non-struct) — recipe refs check membership. */
  readonly tokenPaths: Set<string>;
  /** `mode → set of dotted token paths that carry an override` — the recipe scheme block reads this. */
  readonly modeOverridePaths: Record<string, Set<string>>;
}

/** A structured gradient token (§27) — its layers carry `stops`. */
const gradientOf = (ref: Ref): GradientLayer[] | undefined => {
  const first = ref.struct?.[0] as { stops?: unknown } | undefined;
  return first && typeof first === "object" && Array.isArray(first.stops) ? (ref.struct as GradientLayer[]) : undefined;
};

/** Compose a gradient to CSS text with each stop colour looked up by `colorOf` (a resolved literal). */
const composeGradient = (layers: GradientLayer[], colorOf: (path: string) => string): string =>
  layers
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

/** Format one token `Ref` to its theme-object literal. Returns `undefined` for a structured token
 *  (skipped) — except a gradient, which composes to a string with its stop colours resolved. */
const formatValue = (ref: Ref, path: string, resolve: (path: string) => Literal): ThemeLiteral | undefined => {
  const gradient = gradientOf(ref);
  if (gradient) return composeGradient(gradient, color => String(resolve(color)));
  if (ref.struct !== undefined) return undefined;
  if (ref.external !== undefined) return `var(${ref.external})`; // §W6b — the theme entry IS the parent var

  const raw: Literal = ref.value !== undefined ? ref.value : resolve(path);
  // §21: a length leaf carries its resolved unit — emit `value + unit` as a string. A unit-less number
  // (fontWeight / lineHeight / opacity) has no `unit` and stays a JS number, so the theme object types
  // it as `number`.
  if (ref.unit !== undefined) return `${raw}${ref.unit}`;
  return raw;
};

/** Walk the Model into the nested theme tree + modes tree. `resolve` fills in pure-alias tokens. */
export const buildThemeData = (model: ThemeModel, resolve: (path: string) => Literal): ThemeData => {
  const tree: ThemeTree = {};
  const modes: ModesTree = {};
  const modeNames: string[] = [];
  const tokenPaths = new Set<string>();
  const modeOverridePaths: Record<string, Set<string>> = {};

  // Where each token path lives in the tree, and which tokens are raw-theme aliases (`{ ref }`), so
  // an alias can follow its target's mode values below (the theme object holds values, not links).
  const locations = new Map<string, { subsystem: string; key: string }>();
  const aliases: Array<{ subsystem: string; key: string; path: string; target: string }> = [];
  const gradients: Array<{ subsystem: string; key: string; path: string; layers: GradientLayer[] }> = [];

  const put = (subsystem: string, key: string, path: string, ref: Ref): void => {
    const value = formatValue(ref, path, resolve);
    if (value === undefined) return; // structured token — deferred
    (tree[subsystem] ??= {})[key] = value;
    tokenPaths.add(path);
    locations.set(path, { subsystem, key });
    if (isAliasRef(ref)) aliases.push({ subsystem, key, path, target: ref.ref });
    const layers = gradientOf(ref);
    if (layers) gradients.push({ subsystem, key, path, layers });
  };

  for (const [subsystem, sub] of Object.entries(model.subsystems)) {
    for (const [property, pm] of Object.entries(sub.properties ?? {})) {
      put(subsystem, themeKey([property]), `${subsystem}.${property}`, pm.base);
      for (const [extra, ref] of Object.entries(pm.extras ?? {})) {
        put(subsystem, themeKey([property, extra]), `${subsystem}.${property}.${extra}`, ref);
      }
      for (const [variant, v] of Object.entries(pm.variants ?? {})) {
        put(subsystem, themeKey([property, variant]), `${subsystem}.${property}.${variant}`, v.base);
        // dec.3 — a variant's own extras map to `<property><Variant><Extra>` in the SC theme object.
        for (const [extra, ref] of Object.entries(v.extras ?? {})) {
          put(subsystem, themeKey([property, variant, extra]), `${subsystem}.${property}.${variant}.${extra}`, ref);
        }
      }
      // §10.3 appearance modes — a LIST of `{ mode, target?, overrides }`. Each field maps to the
      // property key (or a variant key when `target` scopes it); an extra field appends `<Extra>`.
      // The recipe scheme block re-reads exactly these paths.
      for (const entry of pm.modes ?? []) {
        const mode = entry.mode;
        if (mode === undefined) continue;
        const target = entry.target;
        const segments = target ? [property, target] : [property];
        const basePath = target ? `${subsystem}.${property}.${target}` : `${subsystem}.${property}`;
        for (const [field, ref] of Object.entries(entry.overrides ?? {})) {
          const value = formatValue(ref, `${subsystem}.${property}`, resolve);
          if (value === undefined) continue;
          const key = field === "base" ? themeKey(segments) : themeKey([...segments, field]);
          const path = field === "base" ? basePath : `${basePath}.${field}`;
          if (!modeNames.includes(mode)) modeNames.push(mode);
          (((modes[mode] ??= {})[subsystem] ??= {}))[key] = value;
          (modeOverridePaths[mode] ??= new Set()).add(path);
        }
      }
    }
  }

  // An alias takes its target's value in each mode where it has none of its own. Repeat so a chain of
  // aliases (a → b → target) settles.
  for (const mode of modeNames) {
    for (let changed = true, rounds = 0; changed && rounds <= aliases.length; rounds++) {
      changed = false;
      for (const alias of aliases) {
        const own = modes[mode]?.[alias.subsystem]?.[alias.key];
        if (own !== undefined) continue;
        const at = locations.get(alias.target);
        const value = at ? modes[mode]?.[at.subsystem]?.[at.key] : undefined;
        if (value === undefined) continue;
        ((modes[mode] ??= {})[alias.subsystem] ??= {})[alias.key] = value;
        (modeOverridePaths[mode] ??= new Set()).add(alias.path);
        changed = true;
      }
    }
  }

  // A gradient holds resolved colours, so in each mode where one of its stop colours changes, it is
  // composed again from that mode's colours (the rest keep their base value).
  for (const mode of modeNames) {
    for (const gradient of gradients) {
      const modeColor = (path: string): ThemeLiteral | undefined => {
        const at = locations.get(path);
        return at ? modes[mode]?.[at.subsystem]?.[at.key] : undefined;
      };
      const stops = gradient.layers.flatMap(layer => layer.stops.map(stop => stop.color));
      if (!stops.some(color => modeColor(color) !== undefined)) continue;
      const value = composeGradient(gradient.layers, color => String(modeColor(color) ?? resolve(color)));
      ((modes[mode] ??= {})[gradient.subsystem] ??= {})[gradient.key] = value;
      (modeOverridePaths[mode] ??= new Set()).add(gradient.path);
    }
  }

  return { tree, modes, modeNames, tokenPaths, modeOverridePaths };
};

/** A raw-theme alias Ref: a `ref` with no derivation chain and no external passthrough. */
const isAliasRef = (ref: Ref): ref is Ref & { ref: string } =>
  ref.ref !== undefined &&
  ref.fn === undefined &&
  (ref.modifiers === undefined || ref.modifiers.length === 0) &&
  ref.external === undefined;

// ---------------------------------------------------------------------------
// Serialization to object-literal source (emit)
// ---------------------------------------------------------------------------

const INDENT = "  ";

/** A theme literal → its JS source (`600` stays a number literal; a string is JSON-quoted). */
const literalSource = (value: ThemeLiteral): string =>
  typeof value === "number" ? String(value) : JSON.stringify(value);

const serializeLeafMap = (map: Record<string, ThemeLiteral>, depth: number): string => {
  const pad = INDENT.repeat(depth);
  const inner = INDENT.repeat(depth + 1);
  const entries = Object.entries(map).map(([k, v]) => `${inner}${k}: ${literalSource(v)},`);
  return `{\n${entries.join("\n")}\n${pad}}`;
};

const serializeTree = (tree: ThemeTree, depth: number): string[] =>
  Object.entries(tree).map(
    ([subsystem, map]) => `${INDENT.repeat(depth)}${subsystem}: ${serializeLeafMap(map, depth)},`,
  );

/**
 * Serialize the theme object literal body (the `{ … }`), including the subsystem trees, the optional
 * `modes` tree, and any trailing bare-identifier refs (`media`, `scheme`, helper fns) the caller wires.
 */
export const serializeThemeObject = (data: ThemeData, trailingRefs: string[]): string => {
  const lines: string[] = ["{"];
  lines.push(...serializeTree(data.tree, 1));

  if (data.modeNames.length) {
    lines.push(`${INDENT}modes: {`);
    for (const mode of data.modeNames) {
      lines.push(`${INDENT.repeat(2)}${mode}: {`);
      lines.push(...serializeTree(data.modes[mode], 3));
      lines.push(`${INDENT.repeat(2)}},`);
    }
    lines.push(`${INDENT}},`);
  }

  for (const ref of trailingRefs) lines.push(`${INDENT}${ref},`);
  lines.push("}");
  return lines.join("\n");
};

/**
 * Assemble the **live** runtime theme object: the token tree + `modes` + the wrapped `media` / `scheme`
 * tagged-template helpers + any opted-in color-math fns. This is what a consumer passes to
 * `<ThemeProvider>`; recipes read every value off it via styled-components context.
 */
export const buildRuntimeThemeObject = (
  data: ThemeData,
  attach: Record<string, unknown>,
): Record<string, unknown> => {
  const obj: Record<string, unknown> = {};
  for (const [subsystem, map] of Object.entries(data.tree)) obj[subsystem] = { ...map };
  if (data.modeNames.length) {
    const modes: Record<string, unknown> = {};
    for (const mode of data.modeNames) {
      const bySub: Record<string, unknown> = {};
      for (const [subsystem, map] of Object.entries(data.modes[mode])) bySub[subsystem] = { ...map };
      modes[mode] = bySub;
    }
    obj.modes = modes;
  }
  Object.assign(obj, attach);
  return obj;
};
