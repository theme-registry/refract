/**
 * Components' `interpretRecipe` hook — the composition interpreter.
 *
 * A component variant carries cross-subsystem references (`colors: "solid.primary"`) that are
 * NOT declarations (they're extracted separately as Model `references` pointers) plus an own
 * `css` delta. This interpreter emits ONLY the own-delta declarations, each a format-neutral
 * {@link Ref}. The delta is **literal-first**: a bare string / number value is a raw CSS literal
 * → `{ value }`; a `ref("…")` / `{ ref: "…" }` marker is a token path → `{ ref }` (the adapter lowers
 * it to `var(--…)` against the global token union). The
 * referenced recipes' own states ride along on their shared classes (via the `references`
 * pointers), so the component only emits its own delta + own states — which win at equal
 * specificity by later source order.
 */
import type { InterpretedRecipeVariant, InterpretedRecipeOverride, Ref } from "../../core/model";
import type { NormalizedRecipeVariant } from "../../core/normalize";
import type { RecipeInterpretContext } from "../../core/subsystem";
import { RefractError } from "../../core/errors";
import type { ComponentsRecipeProps, CssDeltaValue } from "./types";

/**
 * Interpret one component variant into base + state/responsive override declarations from its
 * `vars` / `css` delta. Cross-subsystem references are handled by `extractComponentReferences`, not here.
 */
export const interpretComponentsRecipeVariant = (
  variantName: string,
  variant: NormalizedRecipeVariant<ComponentsRecipeProps, string>,
  ctx: RecipeInterpretContext,
): InterpretedRecipeVariant<string> => {
  const where = `${ctx.groupPath}.${variantName}`;
  const group = `components.${ctx.groupPath.slice("components.recipes.".length)}`;
  const base = interpretDeltas(variant.base as ComponentsRecipeProps, group, where);

  const responsive: InterpretedRecipeOverride<string>[] = variant.responsive.map(entry => {
    const e = entry as ComponentsRecipeProps & {
      breakpoint?: string;
      query?: "min" | "max" | "exact";
      state?: string;
      orientation?: "landscape" | "portrait";
      container?: string;
      size?: string;
      target?: string;
      has?: string;
      within?: string;
      pseudo?: string;
      mode?: string | readonly string[];
      env?: "motion-reduce" | "motion-safe";
    };
    const override: InterpretedRecipeOverride<string> = {
      declarations: interpretDeltas(e, group, where),
    };
    if (e.breakpoint) {
      override.breakpoint = e.breakpoint;
      override.query = e.query ?? "exact";
    }
    if (e.container) {
      override.container = e.container;
      if (e.size) override.size = e.size;
      override.query = e.query ?? "min";
    }
    if (e.state) override.state = e.state;
    if (e.orientation) override.orientation = e.orientation;
    if (e.target) override.target = e.target; // dec.8 — scope onto the `<item>-<target>` sibling
    if (e.has) override.has = e.has; // what the element contains (`:has(<state>)`), validated in normalize
    if (e.within) override.within = e.within; // whose condition: a sibling recipe (its root), validated in normalize
    if (e.mode !== undefined) override.mode = e.mode; // a mode condition on the element (`[data-size="sm"]`)
    if (e.pseudo) override.pseudo = e.pseudo; // the pseudo-element it styles (a `pseudo` block), validated in normalize
    if (e.env) override.env = e.env; // §33 — `motion-reduce` / `motion-safe`: inside `@media (prefers-reduced-motion: …)`
    return override;
  });

  return { base, responsive };
};

/** Own `vars` (keyed by address, `components.<group>.<name>`) then own `css` → `declaration → Ref`. */
const interpretDeltas = ({ vars, css }: ComponentsRecipeProps, group: string, where: string): Record<string, Ref> => {
  const declarations: Record<string, Ref> = {};
  if (vars !== undefined && (vars === null || typeof vars !== "object" || Array.isArray(vars))) {
    fail(where, "`vars` takes { <name>: <value> }");
  }
  for (const [name, value] of Object.entries(vars ?? {})) {
    if (!/^[a-z][a-z0-9-]*$/.test(name)) fail(where, `vars '${name}': a name is lowercase letters, digits and hyphens`);
    declarations[`${group}.${name}`] = cssValueToRef(value, group, `${where}: vars '${name}'`);
  }
  for (const [property, value] of Object.entries(css ?? {})) {
    declarations[formatPropertyName(property)] = cssValueToRef(value, group, `${where}: css '${property}'`);
  }
  return declarations;
};

const fail = (where: string, message: string): never => {
  throw new RefractError("REFRACT_E_RECIPE_PROPERTY", `${where}: ${message}`);
};

/**
 * One `css` / `vars` value → a {@link Ref} (literal-first): a bare `string` or `number` is a raw literal;
 * `{ ref }` is a token path, `{ local }` a variable of this recipe group, `{ join }` a list of those.
 */
const cssValueToRef = (value: CssDeltaValue, group: string, where: string, part = false): Ref => {
  if (typeof value !== "object") return { value };
  const { ref, local, join } = (value ?? {}) as { ref?: unknown; local?: unknown; join?: unknown };
  if (typeof ref === "string") return { ref };
  if (typeof local === "string") return { local: `${group}.${local}` };
  if (!part && Array.isArray(join) && join.length) return { join: join.map(p => cssValueToRef(p, group, where, true)) };
  return fail(where, part ? "a join part is a literal, a ref() or a local()" : "takes a literal, ref(), local() or join()");
};

/** Format an authored CSS property name to its declaration name (`boxShadow` → `box-shadow`). */
const formatPropertyName = (property: string): string => {
  if (property.startsWith("--")) return property;
  return property
    .replace(/_/g, "-")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase();
};
