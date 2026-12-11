/**
 * §43 — a token path written as a bare string where CSS is expected. A component's `css` / `vars` and a
 * globals element's declarations are literal-first, so `color: "colors.ink"` is written out as
 * `color: colors.ink;` — invalid CSS, and almost always a missing `ref()`. Each such value warns
 * `REFRACT_W_LITERAL_PATH`, naming where it is. The output doesn't change.
 */
import type { RefractWarning } from "./modes";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** `<subsystem>.<name>…` — never valid CSS on its own, so a token path by intent. */
const PATH_LIKE = /^(colors|typography|effects|borders|animation|layout)(\.[A-Za-z0-9_-]+)+$/;

/** Keys whose string values are names (a state, a mode, a breakpoint), not declarations. */
const CONDITION_KEYS = new Set(["state", "has", "within", "mode", "target", "breakpoint", "query", "variant", "orientation", "container", "size"]);

const warning = (path: string, value: string): RefractWarning => ({
  code: "REFRACT_W_LITERAL_PATH",
  path,
  message:
    `${path}: "${value}" is written as literal CSS (\`${value}\`), which isn't valid there. ` +
    `To use the token, write ref("${value}") (JSON: { "ref": "${value}" }).`,
});

/** Every path-like string under `node` (declarations, `join` parts, nested states / responsive / variants). */
const walk = (node: unknown, path: string, out: RefractWarning[]): void => {
  if (typeof node === "string") {
    if (PATH_LIKE.test(node.trim())) out.push(warning(path, node.trim()));
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, i) => walk(item, `${path}[${i}]`, out));
    return;
  }
  if (!isObj(node) || typeof node.ref === "string" || typeof node.local === "string") return;
  for (const [key, value] of Object.entries(node)) {
    if (CONDITION_KEYS.has(key) && typeof value === "string") continue;
    walk(value, `${path}.${key}`, out);
  }
};

/** Components: only inside `css` / `vars` (a composition field such as `colors: "solid.brand"` is a reference). */
const walkComponent = (node: unknown, path: string, out: RefractWarning[]): void => {
  if (Array.isArray(node)) {
    node.forEach((item, i) => walkComponent(item, `${path}[${i}]`, out));
    return;
  }
  if (!isObj(node)) return;
  for (const [key, value] of Object.entries(node)) {
    if (key === "css" || key === "vars") walk(value, `${path}.${key}`, out);
    else if (isObj(value) || Array.isArray(value)) walkComponent(value, `${path}.${key}`, out);
  }
};

export function literalPathWarnings(raw: Obj): RefractWarning[] {
  const out: RefractWarning[] = [];
  const components = isObj(raw.components) ? raw.components.recipes : undefined;
  if (isObj(components)) walkComponent(components, "components.recipes", out);
  const globals = isObj(raw.globals) ? raw.globals.elements : undefined;
  if (isObj(globals)) walk(globals, "globals.elements", out);
  return out;
}
