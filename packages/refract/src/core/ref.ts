import type { KnownTokenPath } from "./paths";
/**
 * `ref(path)` — author a token **reference** inside a `css` delta or a globals element rule.
 *
 * Inside a `css` block (and globals element declarations) a bare string is a **literal** CSS value —
 * `display: "flex"` emits `flex`. To emit a token reference instead, wrap the token path in `ref()`:
 * `color: ref("colors.brand.text")` → `var(--…)`. The JSON-safe equivalent is the plain object form
 * `{ ref: "colors.brand.text" }`; both produce the same Model reference, so a `theme.raw.json` needs no
 * function. (Top-level recipe composition fields — `colors: "solid.brand"` — are unaffected: a bare
 * string there is always a reference.)
 */
export function ref<const P extends string>(
  path: string extends P ? P : P extends KnownTokenPath ? P : KnownTokenPath,
): { ref: P } {
  // §42 — the literal path is kept in the type, so `defineTheme` can check it; when `refract build` has
  // written the project's paths (`RefractPaths`), only those are accepted here. A plain `string` always is.
  return { ref: path as P };
}

/**
 * `local(name)` — read a component-local variable inside a component's `css` / `vars`: a name some item of
 * the same recipe group sets in its `vars`. JSON form: `{ local: "on" }`.
 */
export const local = (name: string): { local: string } => ({ local: name });

/** One part of a composite value: literal text, or a token / component-local variable read. */
export type CssValuePart = string | number | { ref: string } | { local: string };

/**
 * `join(...parts)` — a composite CSS value in a component's `css` / `vars`, its parts written one after the
 * other: `join("calc(-1 * ", ref("borders.width.thin"), ")")`. JSON form: `{ join: [...parts] }`.
 */
export const join = (...parts: CssValuePart[]): { join: CssValuePart[] } => ({ join: parts });
