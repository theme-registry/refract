/**
 * §37 — keys a theme sets that nothing reads. Today they build without a word; 1.0.0 fails on them
 * (`REFRACT_E_RAW_SHAPE`), so a key a later 1.x adds can't silently change a theme that already had
 * it. Until then each one is a `REFRACT_W_UNKNOWN_KEY` warning naming its path and the closest known key.
 *
 * Only levels whose keys are fixed are checked. Maps of names you choose (token names, colour extras,
 * variant / recipe / group / mode / container / keyframe names, a component's `css`) aren't, and neither
 * are levels that already fail on an unknown key (the `layout` block, colour / typography / layout
 * recipes, utilities, the mode registry).
 */
import { isKnownCssProperty } from "./cssProperties";
import { CSS_COLOR_KEYWORDS } from "../subsystems/colors/keywords";
import type { RefractWarning } from "./modes";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const set = (...keys: string[]): ReadonlySet<string> => new Set(keys);

const SUBSYSTEMS = ["colors", "typography", "effects", "borders", "animation", "layout", "components", "globals"];
const TOP = set("extends", "breakpoints", "containers", "modes", "utilities", ...SUBSYSTEMS);

const STATE_CONDITIONS = set("state", "has", "within", "mode", "target");
const RESPONSIVE_CONDITIONS = set(
  "breakpoint", "query", "state", "variant", "target", "orientation", "mode", "container", "size",
);
const ITEM_STRUCTURE = set("states", "responsive", "variants");

/** What each checked subsystem's recipe items may declare, beside the structure above. */
const RECIPE_PAYLOAD: Record<string, ReadonlySet<string>> = {
  components: set("css", "vars", "modes", "pseudo", "colors", "typography", "layout", "effects", "borders"),
  effects: set("boxShadow", "backgroundImage", "opacity", "blur", "transition", "zIndex"),
  animation: set("keyframes", "duration", "easing", "delay", "iterationCount", "direction", "fillMode", "playState"),
  borders: set("as", "side", "width", "style", "offset", "radius", "color"),
};
/** A component's override entries change only its own `css` / `vars`. */
const COMPONENT_OVERRIDE_PAYLOAD = set("css", "vars");

const CONTAINER = set("base", "inset", "gutter", "direction", "align", "justify", "maxWidth", "variants", "responsive");
const CONTAINER_RESPONSIVE = set("breakpoint", "query", "target", "direction", "align", "justify", "inset", "gutter");
const GRID_FIELDS = [
  "templateColumns", "templateRows", "autoRows", "autoColumns",
  "justifyItems", "alignItems", "justifyContent", "alignContent", "gap",
];
const STACK_FIELDS = ["direction", "align", "justify", "wrap", "inline"];

/** Levenshtein distance, for "did you mean". */
const distance = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = row[j]!;
      row[j] = next;
    }
  }
  return row[b.length]!;
};

const closest = (key: string, known: Iterable<string>): string | undefined => {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const candidate of known) {
    const d = distance(key.toLowerCase(), candidate.toLowerCase());
    if (d < bestDistance) [best, bestDistance] = [candidate, d];
  }
  return bestDistance <= Math.max(2, Math.floor(key.length / 3)) ? best : undefined;
};

export function unknownKeyWarnings(raw: Obj): RefractWarning[] {
  const warnings: RefractWarning[] = [];
  const unknown = (path: string, key: string, known: Iterable<string>, hint?: string): void => {
    const near = closest(key, known);
    warnings.push({
      code: "REFRACT_W_UNKNOWN_KEY",
      path: path ? `${path}.${key}` : key,
      message:
        `unknown key "${key}" at ${path || "the top level"}: nothing reads it, and from 1.0 it fails.` +
        (near ? ` Did you mean "${near}"?` : hint ? ` ${hint}` : ""),
    });
  };
  const check = (node: unknown, path: string, known: ReadonlySet<string>): node is Obj => {
    if (!isObj(node)) return false;
    for (const key of Object.keys(node)) if (!known.has(key)) unknown(path, key, known);
    return true;
  };
  const entries = (list: unknown, path: string, visit: (entry: unknown, at: string) => void): void => {
    if (Array.isArray(list)) list.forEach((entry, i) => visit(entry, `${path}[${i}]`));
  };

  // ── Top level and its fixed blocks ────────────────────────────────────────────────────────────────
  for (const key of Object.keys(raw)) if (!TOP.has(key)) unknown("", key, TOP);
  check(raw.extends, "extends", set("prefix"));
  if (Array.isArray(raw.extends)) {
    warnings.push({
      code: "REFRACT_W_UNKNOWN_KEY",
      path: "extends",
      message: "extends takes one { prefix } object; a list builds but nothing reads it, and from 1.0 it fails.",
    });
  }
  if (isObj(raw.breakpoints)) {
    for (const [name, value] of Object.entries(raw.breakpoints)) {
      if (typeof value === "number" && Number.isFinite(value)) continue;
      warnings.push({
        code: "REFRACT_W_UNKNOWN_KEY",
        path: `breakpoints.${name}`,
        message: `breakpoint "${name}" is ${JSON.stringify(value)}: a breakpoint is a number of pixels (${name}: 768), and from 1.0 anything else fails.`,
      });
    }
  }
  if (isObj(raw.containers)) {
    for (const [name, entry] of Object.entries(raw.containers)) check(entry, `containers.${name}`, set("type", "sizes"));
  }
  check(raw.components, "components", set("recipes"));
  check(raw.globals, "globals", set("preset", "elements"));

  // ── Layout structural config (the block itself already fails on an unknown key) ────────────────────
  const layout = isObj(raw.layout) ? raw.layout : {};
  if (isObj(layout.columns)) check(layout.columns, "layout.columns", set("size", "gap", "gutter", "inset"));
  if (check(layout.container, "layout.container", CONTAINER)) {
    const container = layout.container as Obj;
    entries(container.responsive, "layout.container.responsive", (e, at) => check(e, at, CONTAINER_RESPONSIVE));
    if (isObj(container.variants)) {
      for (const [name, variant] of Object.entries(container.variants)) {
        const at = `layout.container.variants.${name}`;
        if (check(variant, at, CONTAINER)) {
          entries((variant as Obj).responsive, `${at}.responsive`, (e, a) => check(e, a, CONTAINER_RESPONSIVE));
        }
      }
    }
  }
  const named = (block: unknown, path: string, fields: string[], responsive: string[]): void => {
    if (!isObj(block)) return;
    for (const [name, def] of Object.entries(block)) {
      if (check(def, `${path}.${name}`, set(...fields, "responsive"))) {
        entries((def as Obj).responsive, `${path}.${name}.responsive`, (e, at) =>
          check(e, at, set("breakpoint", "query", ...responsive)));
      }
    }
  };
  named(layout.grids, "layout.grids", GRID_FIELDS, GRID_FIELDS);
  named(layout.stacks, "layout.stacks", [...STACK_FIELDS, "gap"], STACK_FIELDS);

  // ── Recipe items: components, effects, animation, borders ─────────────────────────────────────────
  for (const [subsystem, payload] of Object.entries(RECIPE_PAYLOAD)) {
    const recipes = isObj(raw[subsystem]) ? (raw[subsystem] as Obj).recipes : undefined;
    if (!isObj(recipes)) continue;
    const isComponents = subsystem === "components";
    const overridePayload = isComponents ? COMPONENT_OVERRIDE_PAYLOAD : payload;
    const stateKeys = set(...(isComponents ? STATE_CONDITIONS : set("state", "mode", "target")), ...overridePayload);
    const responsiveKeys = set(...RESPONSIVE_CONDITIONS, ...overridePayload);
    const overrides = (item: Obj, at: string): void => {
      if (!Array.isArray(item.states) && isObj(item.states)) {
        // A states map (deprecated): each value is the delta for that state.
        for (const [state, delta] of Object.entries(item.states)) check(delta, `${at}.states.${state}`, stateKeys);
      } else {
        entries(item.states, `${at}.states`, (e, a) => check(e, a, stateKeys));
      }
      entries(item.responsive, `${at}.responsive`, (e, a) => check(e, a, responsiveKeys));
    };
    const pseudoBlocks = (item: Obj, at: string): void => {
      if (!isComponents || !isObj(item.pseudo)) return;
      for (const [name, block] of Object.entries(item.pseudo)) {
        if (check(block, `${at}.pseudo.${name}`, set("css", "vars", "states", "responsive"))) {
          overrides(block as Obj, `${at}.pseudo.${name}`);
        }
      }
    };
    for (const [group, items] of Object.entries(recipes)) {
      if (!isObj(items)) continue;
      for (const [name, item] of Object.entries(items)) {
        const at = `${subsystem}.recipes.${group}.${name}`;
        if (!check(item, at, set(...ITEM_STRUCTURE, ...payload))) continue;
        overrides(item as Obj, at);
        pseudoBlocks(item as Obj, at);
        const variants = (item as Obj).variants;
        if (!isObj(variants)) continue;
        for (const [variant, delta] of Object.entries(variants)) {
          const vat = `${at}.variants.${variant}`;
          if (!check(delta, vat, set("states", "responsive", ...payload))) continue;
          overrides(delta as Obj, vat);
          pseudoBlocks(delta as Obj, vat);
        }
      }
    }
  }

  // ── Globals elements: their declarations are CSS properties, beside the structure ──────────────────
  const elements = isObj(raw.globals) ? (raw.globals as Obj).elements : undefined;
  if (isObj(elements)) {
    const ELEMENT = set("variants", "states", "responsive", "pseudo");
    const declarations = (node: Obj, at: string, structure: ReadonlySet<string>): void => {
      for (const key of Object.keys(node)) {
        if (structure.has(key) || isKnownCssProperty(key)) continue;
        unknown(at, key, structure, "It isn't a CSS property or one of " + [...structure].join(", ") + ".");
      }
    };
    const stateKeys = STATE_CONDITIONS;
    const elementOverrides = (node: Obj, at: string): void => {
      if (!Array.isArray(node.states) && isObj(node.states)) {
        for (const [state, delta] of Object.entries(node.states)) {
          if (isObj(delta)) declarations(delta, `${at}.states.${state}`, stateKeys);
        }
      } else {
        entries(node.states, `${at}.states`, (e, a) => isObj(e) && declarations(e, a, stateKeys));
      }
      entries(node.responsive, `${at}.responsive`, (e, a) => isObj(e) && declarations(e, a, RESPONSIVE_CONDITIONS));
    };
    const element = (node: unknown, at: string, structure: ReadonlySet<string>): void => {
      if (!isObj(node)) return;
      declarations(node, at, structure);
      elementOverrides(node, at);
      if (isObj(node.pseudo)) {
        for (const [name, block] of Object.entries(node.pseudo)) {
          if (!isObj(block)) continue;
          declarations(block, `${at}.pseudo.${name}`, set("states", "responsive"));
          elementOverrides(block, `${at}.pseudo.${name}`);
        }
      }
    };
    for (const [selector, node] of Object.entries(elements)) {
      element(node, `globals.elements.${selector}`, ELEMENT);
      const variants = isObj(node) ? node.variants : undefined;
      if (isObj(variants)) {
        for (const [variant, delta] of Object.entries(variants)) {
          element(delta, `globals.elements.${selector}.variants.${variant}`, set("states", "responsive", "pseudo"));
        }
      }
    }
  }
  return warnings;
}

/** CSS-wide and colour keywords a colour property may take besides the named colours. */
const COLOR_WORDS = new Set(["transparent", "currentcolor", "inherit", "initial", "unset", "revert", "revert-layer", "none"]);
/** The declarations in a colour recipe whose value is a colour (not `display: "block"`). */
const isColorProperty = (property: string): boolean =>
  /color$/i.test(property) || /^(background|fill|stroke)$/i.test(property);

/**
 * §39 — a colour recipe reads a bare string as a palette (`"brand"`, `"brand.dark"`) or, when no palette
 * has that name, as literal CSS. A typo (`"brnad"`) used to pass through as `background: brnad;`. A
 * colour property whose value looks like a token name but matches no palette and no CSS colour keyword
 * warns `REFRACT_W_UNKNOWN_KEY`; from 1.0 it fails.
 */
export function unknownColorWarnings(raw: Obj): RefractWarning[] {
  const colors = isObj(raw.colors) ? raw.colors : undefined;
  const recipes = colors && isObj(colors.recipes) ? colors.recipes : undefined;
  if (!colors || !recipes) return [];
  const palettes = Object.keys(colors).filter(k => k !== "recipes" && k !== "lightness");
  const warnings: RefractWarning[] = [];
  const checkDeclarations = (node: unknown, at: string): void => {
    if (!isObj(node)) return;
    for (const [property, value] of Object.entries(node)) {
      if (typeof value !== "string" || !isColorProperty(property)) continue;
      const word = value.trim();
      if (!/^[a-zA-Z][\w-]*(\.[\w-]+)*$/.test(word)) continue; // hex, rgb(), var(), gradients, …
      const [name] = word.split(".");
      if (palettes.includes(name!) || (!word.includes(".") && (CSS_COLOR_KEYWORDS[word.toLowerCase()] || COLOR_WORDS.has(word.toLowerCase())))) continue;
      const near = closest(name!, palettes);
      warnings.push({
        code: "REFRACT_W_UNKNOWN_KEY",
        path: `${at}.${property}`,
        message:
          `"${word}" at ${at}.${property} names no colour in this theme and isn't a CSS colour, so it's written as literal CSS; from 1.0 it fails.` +
          (near ? ` Did you mean "${word.replace(name!, near)}"?` : ` Palettes: ${palettes.slice(0, 8).join(", ")}${palettes.length > 8 ? ", …" : ""}.`),
      });
    }
  };
  const item = (node: unknown, at: string): void => {
    if (!isObj(node)) return;
    checkDeclarations(node, at);
    const states = node.states;
    if (Array.isArray(states)) states.forEach((s, i) => checkDeclarations(s, `${at}.states[${i}]`));
    else if (isObj(states)) for (const [s, d] of Object.entries(states)) checkDeclarations(d, `${at}.states.${s}`);
    if (Array.isArray(node.responsive)) node.responsive.forEach((r, i) => checkDeclarations(r, `${at}.responsive[${i}]`));
    if (isObj(node.variants)) for (const [v, d] of Object.entries(node.variants)) item(d, `${at}.variants.${v}`);
  };
  for (const [group, items] of Object.entries(recipes)) {
    if (!isObj(items)) continue;
    for (const [name, node] of Object.entries(items)) item(node, `colors.recipes.${group}.${name}`);
  }
  return warnings;
}
