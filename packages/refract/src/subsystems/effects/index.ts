/**
 * The effects subsystem — a "regular" subsystem with no property finalize hook (values
 * pass straight through the shared normalize). Iterates `raw.effects` (skipping the
 * reserved `recipes` key) and interprets recipes into token-path refs (incl. the `blur`
 * compound as a `{ ref, wrap: "blur" }` ref). It grows a hook, never the spine.
 */

import { synthesizeScale } from "../../core/scale";
import type { Subsystem, NormalizedProperties } from "../../core/subsystem";
import type { NormalizedPropertyValue, NormalizedRecipeVariant } from "../../core/normalize";
import {
  normalizePropertyValue,
  validateNormalizedResponsiveRefs,
} from "../../core/normalize";
import type { EffectsRecipeProps } from "./types";
import { interpretEffectsRecipeVariant } from "./recipes";
import { coerceGradientValue, coerceShadowValue, coerceTransitionValue, GRADIENT_LEAF_FIELDS, mergeGradientDelta } from "./utils";
import type { GradientInput, ShadowInput, TransitionInput } from "./utils";
import { RefractError } from "../../core/errors";

/** Sub-keys of `raw.effects` that are not properties. */
const RESERVED_KEYS: ReadonlySet<string> = new Set(["recipes"]);

/**
 * Stroke geometry moved out of effects into `borders` (§14). Effects accepts any property name, so an
 * author following an older example would get a plain unitless token (`--dt-effects-radius: 8`) with
 * no warning — reject these names with a pointer to where they live now.
 */
const RADIUS = "`borders.radius`";
const WIDTH = "`borders.width`";
const OUTLINE = 'a `borders` recipe with `as: "outline"`';
const MOVED_TO_BORDERS: Record<string, string> = {
  radius: RADIUS,
  radii: RADIUS,
  borderRadius: RADIUS,
  borderWidth: WIDTH,
  borderWidths: WIDTH,
  borderStyle: "`borders.style`",
  outline: OUTLINE,
  outlines: OUTLINE,
  outlineWidth: WIDTH,
  outlineOffset: "`borders.offset`",
};

/**
 * §15 object-leaf properties: the value-field set the core assembles into the base (vs `TExtra`
 * siblings), plus a per-property `coerceValue` that canonicalizes each leaf into the Model's
 * structured form (or passes a raw string through). Scalar properties (blur/opacity/zIndex) appear
 * here NOT at all → they take the plain primitive path (no `leafFields`, no coerce).
 */
const SHADOW_LEAF_FIELDS = ["offsetX", "offsetY", "blur", "spread", "color", "inset"] as const;
const TRANSITION_LEAF_FIELDS = ["property", "duration", "timingFunction", "delay"] as const;

const LEAF_FIELDS: Record<string, readonly string[]> = {
  shadow: SHADOW_LEAF_FIELDS,
  transitions: TRANSITION_LEAF_FIELDS,
  gradient: GRADIENT_LEAF_FIELDS,
};

/** Per-property value coercion (§15). A property absent here is a plain scalar (no coercion). */
const coerceFor = (name: string): ((value: unknown) => unknown) | undefined => {
  if (name === "shadow") return value => coerceShadowValue(value as ShadowInput, `effects.${name}`);
  if (name === "transitions") return value => coerceTransitionValue(value as TransitionInput, `effects.${name}`);
  if (name === "gradient") return value => coerceGradientValue(value as GradientInput, `effects.${name}`);
  return undefined;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const GRADIENT_LEAVES: ReadonlySet<string> = new Set(GRADIENT_LEAF_FIELDS);

/** Split an object into its gradient leaf fields and everything else (conditions, extras). */
const splitLeaves = (value: Record<string, unknown>): [Record<string, unknown>, Record<string, unknown>] => {
  const leaves: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) (GRADIENT_LEAVES.has(key) ? leaves : rest)[key] = field;
  return [leaves, rest];
};

/** A flat gradient delta: leaf fields only, no explicit `base`, alias or derivation. */
const isGradientDelta = (value: unknown): value is Record<string, unknown> =>
  isPlainObject(value) && !("base" in value) && !("ref" in value) && !("modifiers" in value);

/**
 * §27: a gradient variant / responsive entry / mode is a DELTA on its source — the property's own
 * gradient, or for a `target`ed entry that variant — so `vertical: { angle: 0 }` keeps the stops.
 * Shadows and transitions replace the whole value; gradients merge here, before the shared
 * normalize sees whole values. Arrays (layers), `"none"` and aliases pass through untouched.
 */
const GRADIENT_PROPERTY_KEYS: ReadonlySet<string> = new Set([...GRADIENT_LEAF_FIELDS, "base", "variants", "responsive", "modes"]);

/** Gradients have no extra fields: an unknown key would be kept as an extra and silently do nothing. */
const rejectUnknownGradientKeys = (value: Record<string, unknown>, allowed: ReadonlySet<string>, where: string): void => {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      throw new RefractError(
        "REFRACT_E_EFFECTS",
        `${where} has unknown gradient field "${key}" (allowed: ${GRADIENT_LEAF_FIELDS.join(", ")}).`,
      );
    }
  }
};

const mergeGradientDeltas = (value: unknown): unknown => {
  if (!isPlainObject(value)) return value;
  rejectUnknownGradientKeys(value, GRADIENT_PROPERTY_KEYS, "effects.gradient");
  const [own] = splitLeaves(value);
  const base = isGradientDelta(value.base) ? value.base : Object.keys(own).length ? own : undefined;
  const out: Record<string, unknown> = { ...value };
  const variants: Record<string, Record<string, unknown> | undefined> = {};
  if (isPlainObject(value.variants)) {
    out.variants = Object.fromEntries(
      Object.entries(value.variants).map(([name, variant]) => {
        if (!isGradientDelta(variant)) return [name, variant];
        rejectUnknownGradientKeys(variant, GRADIENT_LEAVES, `effects.gradient.variants.${name}`);
        const merged = mergeGradientDelta(base, variant);
        variants[name] = merged;
        return [name, merged];
      }),
    );
  }
  const mergeEntry = (entry: unknown): unknown => {
    if (!isGradientDelta(entry)) return entry;
    const [leaves, rest] = splitLeaves(entry);
    if (!Object.keys(leaves).length) return entry;
    const source = typeof rest.target === "string" ? variants[rest.target] : base;
    return { ...rest, ...mergeGradientDelta(source, leaves) };
  };
  if (Array.isArray(value.responsive)) out.responsive = value.responsive.map(mergeEntry);
  if (Array.isArray(value.modes)) out.modes = value.modes.map(mergeEntry);
  return out;
};

export const effectsSubsystem: Subsystem = {
  key: "effects",
  normalizeProperties(rawSlice, ctx): NormalizedProperties {
    const out: NormalizedProperties = {};
    if (!rawSlice) return out;

    for (const [name, value] of Object.entries(rawSlice)) {
      if (RESERVED_KEYS.has(name)) continue;
      const movedTo = MOVED_TO_BORDERS[name];
      if (movedTo) {
        throw new RefractError(
          "REFRACT_E_PROPERTY",
          `effects.${name}: stroke geometry lives in the \`borders\` subsystem — use ${movedTo}.`,
        );
      }

      const leafFields = LEAF_FIELDS[name];
      const coerceValue = coerceFor(name);
      const authored = name === "gradient" ? mergeGradientDeltas(value) : value;
      const normalized = normalizePropertyValue<unknown>(authored as never, {
        propertyPath: `effects.${name}`,
        allowedBreakpoints: ctx.allowedBreakpoints,
        ...(leafFields ? { leafFields } : {}),
        ...(coerceValue ? { coerceValue } : {}),
        // §15.2 (amended): no `base` key — a property with only variants/modes (no top-level leaves)
        // has an implicit `"none"` base (the coerce keyword), instead of failing base resolution.
        ...(leafFields ? { fallbackBase: "none" } : {}),
      });
      // §44 — a `ratio` / `step` declares a generated scale (xs…4xl by default), as on layout.
      const scaled = (leafFields ? normalized : synthesizeScale("effects", "REFRACT_E_PROPERTY", name, normalized as unknown as NormalizedPropertyValue<unknown>)) as NormalizedPropertyValue<unknown>;
      validateNormalizedResponsiveRefs(scaled, { propertyPath: `effects.${name}` });

      out[name] = scaled as NormalizedPropertyValue<unknown, Record<string, unknown>>;
    }

    return out;
  },
  interpretRecipe(variantName, variant, ctx) {
    return interpretEffectsRecipeVariant(
      variantName,
      variant as NormalizedRecipeVariant<EffectsRecipeProps, string>,
      ctx,
    );
  },
};

export type { EffectsRaw, EffectsPropertyValue } from "./types";
