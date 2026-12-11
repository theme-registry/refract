/**
 * Layout's `normalizeProperty` hook — numeric scale synthesis (§10.6) + the forced `none` variant.
 *
 * `spacing` / `gutters` / `sizes` can synthesize their variant ramp from a base + a curve, the same
 * way colors generates tonal steps and typography the type scale:
 *  - **geometric** (`ratio`) — `base × ratio^n`, `steps` an ordered name array (index = exponent);
 *  - **linear** (`step`) — `step × n`, `steps` a name→multiplier map (the 4/8-pt grid).
 *
 * Each synthesized step is stored as a **derived** variant (`{ base, derive:{ ref, fn:"scaleStep",
 * arg } }`) so the Model carries it as a re-resolving `Ref` — `override()` of the base re-synthesizes
 * every step (mirror colors, NOT typography's frozen literals). A ramp entry inside a property's
 * `responsive` list (D6) regenerates the WHOLE named scale at that breakpoint, expanding into one
 * `target` override per step — the already-existing responsive channel, no new Model member.
 *
 * Synthesis is **opt-in + additive**: absent a `ratio`/`step`, behaviour is byte-identical to before
 * (spacing/gutters still get the forced `none`; sizes/aspectRatio pass through). Authored `variants`
 * always win over synthesized ones — the way sizes' semantic caps (`prose`) and pinned values
 * (`full: "100%"`, no magnitude → never synthesized) coexist with the ramp.
 */

import type { NormalizedPropertyValue } from "../../core/normalize";
import { synthesizeScale } from "../../core/scale";

export { scaleStep } from "../../core/scale";

/** Layout properties eligible for scale synthesis (`aspectRatio` is not a length ramp). */
const SCALE_PROPERTIES: ReadonlySet<string> = new Set(["spacing", "gutters", "sizes"]);

/** Properties that always expose a `none` variant (`base: 0`), synthesized or not. */
const FORCE_NONE_PROPERTIES: ReadonlySet<string> = new Set(["spacing", "gutters"]);

/**
 * @param propertyKey The layout property being normalized.
 * @param normalized  The property after the shared property normalize pass.
 */
export const finalizeLayoutNormalization = (
  propertyKey: string,
  normalized: NormalizedPropertyValue<unknown>,
): NormalizedPropertyValue<unknown> => {
  if (!SCALE_PROPERTIES.has(propertyKey)) return normalized;
  const forceNone = FORCE_NONE_PROPERTIES.has(propertyKey);
  const out = synthesizeScale("layout", "REFRACT_E_LAYOUT", propertyKey, normalized, forceNone);
  // Additive: no curve declared → the exact legacy behaviour (spacing / gutters still get the forced `none`).
  return out === normalized && forceNone ? forceNoneVariant(normalized) : out;
};

/** Force a `none` variant (`base: 0`) onto the property, overriding any author-declared `none`. */
const forceNoneVariant = (
  normalized: NormalizedPropertyValue<unknown>,
): NormalizedPropertyValue<unknown> => {
  const variants = normalized.variants ?? {};
  return {
    ...normalized,
    variants: {
      ...variants,
      none: { base: 0 },
    },
  } as unknown as NormalizedPropertyValue<unknown>;
};
