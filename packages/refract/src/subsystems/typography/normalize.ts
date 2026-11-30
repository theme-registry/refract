/**
 * Typography's `normalizeProperty` hook — modular font-size scale synthesis.
 *
 * When `fontSize` is authored with a `ratio`, this generates the scale steps
 * (`xs`…`4xl`, or the authored `steps` list) as variants — each `base * ratio^step` (or a custom `algorithm`),
 * rounded to `precision`. Author-declared steps are preserved and seed the chain.
 * Non-`fontSize` properties and ratio-less `fontSize` pass through untouched.
 */

import { RefractError } from "../../core/errors";
import type { NormalizedPropertyValue, NormalizedVariantValue } from "../../core/normalize";
import type { FontSizeExtras, TypographyRatioKey, TypographyScaleKey } from "./types";

const TYPOGRAPHY_RATIOS: Record<TypographyRatioKey, number> = {
  "minor-second": 1.067,
  "major-second": 1.125,
  "minor-third": 1.2,
  "major-third": 1.25,
  "perfect-fourth": 1.333,
  "augmented-fourth": 1.414,
  "perfect-fifth": 1.5,
  golden: 1.618,
};

const DEFAULT_SCALE_STEPS: Record<TypographyScaleKey, number> = {
  xs: -2,
  sm: -1,
  md: 0,
  lg: 1,
  xl: 2,
  "2xl": 3,
  "3xl": 4,
  "4xl": 5,
};

const DEFAULT_PRECISION = 4;

type FontSizeVariant = NormalizedVariantValue<number, FontSizeExtras>;

/**
 * The typography `normalizeProperty` hook. Synthesizes the modular scale for
 * `fontSize`; a pass-through for every other typography property.
 *
 * @param propertyKey The property being normalized (only `"fontSize"` is transformed).
 * @param normalized  The property after the shared property normalize pass.
 */
export const finalizeTypographyNormalization = (
  propertyKey: string,
  normalized: NormalizedPropertyValue<unknown>,
): NormalizedPropertyValue<unknown> => {
  const n = normalized as unknown as FontSizeExtras & { aliasOf?: string };
  rejectGeneratorsOnAlias(`typography.${propertyKey}`, n.aliasOf, { ratio: n.ratio, algorithm: n.algorithm });
  const scaled =
    propertyKey === "fontSize" && n.aliasOf === undefined
      ? (generateFontSizeScaleVariants(
          normalized as unknown as NormalizedPropertyValue<number, FontSizeExtras>,
        ) as unknown as NormalizedPropertyValue<unknown>)
      : normalized;
  return stripScaleSettings(scaled);
};


/** A2 — an aliased property is the same token as its target, so it generates nothing of its own. */
const rejectGeneratorsOnAlias = (path: string, aliasOf: string | undefined, settings: Record<string, unknown>): void => {
  if (aliasOf === undefined) return;
  const asked = Object.keys(settings).filter(key => settings[key] !== undefined && settings[key] !== false);
  if (!asked.length) return;
  throw new RefractError(
    "REFRACT_E_PROPERTY",
    `${path} is an alias of ${aliasOf} and can't generate its own ${asked.join(" / ")}; ` +
      `use ${aliasOf}'s variants (e.g. ${aliasOf}.lg) or give ${path} a literal base.`,
  );
};

/**
 * The modular-scale settings ({@link FontSizeExtras}) are consumed above, never tokens. Without this,
 * core reads the scalar ones (`ratio: "major-third"`, `unit: "rem"`) as extras and mints
 * `typography.fontSize.ratio` etc. as tokens.
 */
const SCALE_SETTINGS = ["ratio", "precision", "unit", "baseFontSize", "algorithm", "steps"] as const;

const stripScaleSettings = (normalized: NormalizedPropertyValue<unknown>): NormalizedPropertyValue<unknown> => {
  if (!SCALE_SETTINGS.some(key => key in normalized)) return normalized;
  const out = { ...normalized } as Record<string, unknown>;
  for (const key of SCALE_SETTINGS) delete out[key];
  return out as NormalizedPropertyValue<unknown>;
};

/** The step that sits at exponent 0 (the base size) in an authored `steps` list. */
const ANCHOR_STEP = "md";

/**
 * The step → exponent ladder: the default `xs`…`4xl` (−2…5), or an authored `steps` name list
 * anchored on `md` (`["xs","sm","md","lg",…,"6xl"]` → −2…7), so a theme can extend the scale both ways
 * and every step stays derived from `base` + `ratio`.
 */
const scaleLadder = (steps: unknown): Array<[string, number]> => {
  if (steps === undefined) return Object.entries(DEFAULT_SCALE_STEPS);
  const names = Array.isArray(steps) ? steps.map(String) : undefined;
  const anchor = names?.indexOf(ANCHOR_STEP) ?? -1;
  if (!names || anchor < 0 || new Set(names).size !== names.length) {
    throw new RefractError(
      "REFRACT_E_PROPERTY",
      `typography.fontSize.steps must be an ordered list of unique step names that includes "${ANCHOR_STEP}" ` +
        `(the base size), e.g. ["xs","sm","md","lg","xl","2xl","3xl","4xl","5xl","6xl"].`,
    );
  }
  return names.map((name, i) => [name, i - anchor]);
};

/**
 * Build the scale variants from `base`, `ratio`, `precision` and the step ladder ({@link scaleLadder}).
 * Returns the input unchanged when there is no `ratio`; an unknown ratio, or `steps` without one, throws.
 */
const generateFontSizeScaleVariants = (
  normalized: NormalizedPropertyValue<number, FontSizeExtras>,
): NormalizedPropertyValue<number, FontSizeExtras> => {
  const ratio = normalized.ratio;
  if (!ratio) {
    if (normalized.steps !== undefined) {
      throw new RefractError(
        "REFRACT_E_PROPERTY",
        `typography.fontSize.steps needs a "ratio" to derive the steps from (e.g. ratio: "major-third").`,
      );
    }
    return normalized;
  }

  const ratioValue = TYPOGRAPHY_RATIOS[ratio];
  if (!ratioValue) {
    throw new RefractError(
      "REFRACT_E_PROPERTY",
      `typography.fontSize: unknown ratio "${ratio}" — use one of ${Object.keys(TYPOGRAPHY_RATIOS).join(", ")}.`,
    );
  }

  const baseFontSize = normalized.baseFontSize ?? normalized.base;
  const precision = normalized.precision ?? DEFAULT_PRECISION;
  const algorithm = normalized.algorithm;
  const existingVariants = normalized.variants ?? {};
  const generated: Record<string, FontSizeVariant> = {};

  let previousValue: number | null = null;

  for (const [key, step] of scaleLadder(normalized.steps)) {
    if (existingVariants[key]) {
      previousValue = existingVariants[key].base ?? null;
      continue;
    }

    let value: number;
    if (algorithm) {
      value = algorithm(baseFontSize, key, step, previousValue);
    } else {
      value = baseFontSize * Math.pow(ratioValue, step);
    }

    const rounded = Number(value.toFixed(precision));
    previousValue = rounded;
    generated[key] = { base: rounded } as FontSizeVariant;
  }

  return {
    ...normalized,
    variants: {
      ...generated,
      ...existingVariants,
    },
  };
};
