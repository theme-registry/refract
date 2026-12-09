/**
 * Child themes: a parent raw theme plus partial patches, merged into one raw theme.
 *
 * The one merge every child theme goes through — `extendTheme(parent, ...patches)`, `theme.override(patch)`
 * and a build config's `parent` — so a child means the same thing wherever it's written:
 *
 * - **plain objects merge key by key**, to any depth: a child changes one token, one variant, one recipe
 *   field or one `css` property and keeps the rest of the parent;
 * - **a value replaces**: a string, a number, an array (`states` as a list, `responsive`, `steps`) and a
 *   value object (`ref()`, `local()`, `join()`, `{ external }`) are taken whole from the child;
 * - **`null` removes** the parent's value. Directly on a recipe variant (or a variant's `pseudo` block)
 *   `null` stays in the result, where it also stops the variant inheriting from its recipe — the meaning
 *   it has there in any theme (`variants: { flat: { borders: null } }`).
 *
 * Removing something another part of the theme still references fails when the theme builds, like any
 * unknown reference; {@link removedPaths} names what a patch removed, for that message.
 */

import type { RawTheme } from "./rawTheme";

type Obj = Record<string, unknown>;

/** Keys that make an object one value (a reference or a composite), never merged into. */
const VALUE_KEYS = ["ref", "local", "join", "external"] as const;

const isPlainObject = (v: unknown): v is Obj => {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

const isMergeable = (v: unknown): v is Obj => isPlainObject(v) && !VALUE_KEYS.some(k => k in v);

/**
 * True where `null` is a value of its own rather than "remove": a field of a recipe variant
 * (`…recipes.<group>.<item>.variants.<name>.<field>`, `globals.elements.<el>.variants.<name>.<field>`) or
 * a pseudo block of one (`….variants.<name>.pseudo.<block>`).
 */
const keepsNull = (path: readonly string[]): boolean => {
  const at = path.lastIndexOf("variants");
  if (at < 0 || !path.slice(0, at).some(p => p === "recipes" || p === "elements")) return false;
  const rest = path.slice(at + 2); // after `variants.<name>`
  return rest.length === 1 || (rest.length === 2 && rest[0] === "pseudo");
};

const mergeInto = (parent: Obj, patch: Obj, path: readonly string[], removed: string[]): Obj => {
  const out: Obj = { ...parent };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const at = [...path, key];
    if (value === null) {
      if (keepsNull(at)) out[key] = null;
      else if (key in out) {
        delete out[key];
        removed.push(at.join("."));
      }
      continue;
    }
    const base = out[key];
    out[key] = isMergeable(base) && isMergeable(value) ? mergeInto(base, value, at, removed) : value;
  }
  return out;
};

/** Apply each patch in turn, collecting what they removed. */
const merge = (parent: Obj, patches: readonly Obj[]): { theme: Obj; removed: string[] } => {
  const removed: string[] = [];
  let theme = parent;
  for (const patch of patches) theme = mergeInto(theme, patch, [], removed);
  return { theme, removed };
};

/**
 * Merge partial raw themes over a parent raw theme, in order: objects merge to any depth, values and
 * arrays replace, `null` removes (see the module comment). Inputs are never changed; untouched branches
 * are shared with the parent.
 *
 * ```ts
 * const brand = extendTheme(base, { colors: { primary: { base: "#e8590c" } } });
 * ```
 */
export const extendTheme = (parent: RawTheme, ...patches: readonly RawTheme[]): RawTheme =>
  merge(parent as Obj, patches as readonly Obj[]).theme as RawTheme;

/** The dotted paths a set of patches removes from a parent (`colors.accent`), for error messages. */
export const removedPaths = (parent: RawTheme, ...patches: readonly RawTheme[]): string[] =>
  merge(parent as Obj, patches as readonly Obj[]).removed;

/**
 * The places a child theme broke by removing a token: a value in the parent's Model that referenced a
 * removed token (or one under a removed property), where the child still has that value but no longer
 * reaches the token — a colours recipe name that is now a CSS literal (`background: accent`), or a
 * reference to a token that doesn't exist. A value the child changed to something else is its own.
 */
export const removedReferenceErrors = (
  parentModel: unknown,
  childModel: unknown,
  childTokens: Readonly<Record<string, unknown>>,
  removed: readonly string[],
): string[] => {
  // raw paths → token paths: `colors.primary.variants.dark` → `colors.primary.dark`; recipes are
  // checked by the composition validation already.
  const gone = removed
    .filter(p => !/\.(recipes|elements)(\.|$)/.test(p))
    .map(p => p.replace(/^([^.]+\.[^.]+)\.variants(?=\.|$)/, "$1"));
  if (!gone.length) return [];
  const isGone = (ref: string) => gone.some(g => ref === g || ref.startsWith(`${g}.`));
  const errors: string[] = [];
  const walk = (parent: unknown, child: unknown, at: string[]): void => {
    if (!parent || typeof parent !== "object" || !child || typeof child !== "object") return;
    const p = parent as Record<string, unknown>;
    if (typeof p.ref === "string" && isGone(p.ref)) {
      const c = child as Record<string, unknown>;
      const local = p.ref.slice(p.ref.indexOf(".") + 1);
      const fellThrough = c.value === p.ref || c.value === local;
      const dangling = typeof c.ref === "string" && !(c.ref in childTokens);
      if (fellThrough || dangling) {
        errors.push(`${where(at)} still references '${p.ref}', which the child theme removed`);
      }
      return;
    }
    for (const [key, value] of Object.entries(p)) {
      if (key in (child as Record<string, unknown>)) walk(value, (child as Record<string, unknown>)[key], [...at, key]);
    }
  };
  walk(parentModel, childModel, []);
  return errors;
};

/** `subsystems.colors.ruleSets.solid.a.declarations.background` → `colors solid.a: background`. */
const where = (at: readonly string[]): string => {
  const [, sub, kind, ...rest] = at;
  if (kind === "ruleSets" && rest.length >= 2) {
    const [group, item, ...tail] = rest;
    const prop = tail[tail.length - 1];
    return `${sub} ${group}.${item}${tail.includes("overrides") ? " (override)" : ""}: ${prop}`;
  }
  return [sub, kind, ...rest].filter(Boolean).join(".");
};
