/**
 * Input that used to be dropped or misread without an error now throws a coded `RefractError`:
 * a typography recipe's `css` block or unknown key, a typography recipe value naming no variant,
 * an unknown `layout` key, stroke geometry under `effects`, and a bare modifier on a colour variant /
 * mode. Two misleading colour errors on aliased palettes are replaced by working builds. (Plain `{ ref }` aliases, rejected here at first, are now supported:
 * see aliases.test.ts.)
 * Each case pairs with a still-valid neighbour so the check stays narrow.
 */
import { describe, it, expect } from "vitest";
import { createTheme, createNoopAdapter, RefractError } from "@theme-registry/refract";

const build = (raw: unknown) => createTheme(raw as never, { adapter: createNoopAdapter() });
const failure = (raw: unknown): { code?: string; message: string } => {
  try {
    build(raw);
  } catch (e) {
    expect(e).toBeInstanceOf(RefractError);
    return { code: (e as RefractError).code, message: (e as Error).message };
  }
  throw new Error("expected createTheme to throw");
};

const typography = {
  fontFamily: { base: "Arial", variants: { heading: "Georgia" } },
  fontSize: { base: 16, variants: { lg: 20 } },
};

describe("typography recipes fail loud", () => {
  it("still lowers variant names and \"base\"", () => {
    const theme = build({ typography: { ...typography, recipes: { text: { body: { fontFamily: "heading", fontSize: "base" } } } } });
    expect(theme.model.subsystems.typography.ruleSets).toBeDefined();
  });

  it("rejects a css block", () => {
    const { code, message } = failure({ typography: { ...typography, recipes: { text: { body: { fontSize: "lg", css: { textWrap: "balance" } } } } } });
    expect(code).toBe("REFRACT_E_RECIPE_PROPERTY");
    expect(message).toContain('"css"');
    expect(message).toContain("typography.recipes.text.body");
  });

  it("rejects an unknown key", () => {
    expect(failure({ typography: { ...typography, recipes: { text: { body: { fontSzie: "lg" } } } } }).code).toBe("REFRACT_E_RECIPE_PROPERTY");
  });

  it("rejects a value naming no variant (was var(typography.fontFamily.Inter))", () => {
    const { code, message } = failure({ typography: { ...typography, recipes: { text: { body: { fontFamily: "Inter" } } } } });
    expect(code).toBe("REFRACT_E_VARIANT_REF");
    expect(message).toContain('"Inter"');
    expect(message).toContain("known: base, heading");
  });

  it("rejects a property the theme doesn't define", () => {
    expect(failure({ typography: { ...typography, recipes: { text: { body: { lineHeight: "tight" } } } } }).code).toBe("REFRACT_E_VARIANT_REF");
  });

  it("rejects a non-string value", () => {
    expect(failure({ typography: { ...typography, recipes: { text: { body: { fontSize: { ref: "typography.fontSize.lg" } } } } } }).code).toBe(
      "REFRACT_E_VARIANT_REF",
    );
  });

  it("checks responsive overrides too", () => {
    const raw = {
      breakpoints: { sm: 576 },
      typography: { ...typography, recipes: { text: { body: { fontSize: "base", responsive: [{ breakpoint: "sm", fontSize: "huge" }] } } } },
    };
    expect(failure(raw).code).toBe("REFRACT_E_VARIANT_REF");
  });
});

describe("layout is closed", () => {
  it("accepts its known keys", () => {
    expect(() => build({ layout: { spacing: { base: 4 }, gutters: { base: 16 } } })).not.toThrow();
  });

  it("rejects an unknown key (was dropped)", () => {
    const { code, message } = failure({ layout: { spacing: { base: 4 }, padding: { base: 8 } } });
    expect(code).toBe("REFRACT_E_LAYOUT");
    expect(message).toContain('"padding"');
  });
});

describe("stroke geometry under effects", () => {
  it("still accepts effects' own properties", () => {
    expect(() => build({ effects: { opacity: { base: 1 }, zIndex: { base: 1 } } })).not.toThrow();
  });

  it.each([
    ["radius", "`borders.radius`"],
    ["borderWidth", "`borders.width`"],
    ["outline", 'as: "outline"'],
  ])("rejects effects.%s (was a unitless token) and points at borders", (name, hint) => {
    const { code, message } = failure({ effects: { [name]: { base: 8, variants: { lg: 12 } } } });
    expect(code).toBe("REFRACT_E_PROPERTY");
    expect(message).toContain(`effects.${name}`);
    expect(message).toContain(hint);
  });
});

describe("colour modifiers need the modifiers list", () => {
  it("still derives a variant through modifiers", () => {
    const theme = build({ colors: { neutral: { base: "#868e96", variants: { hover: { modifiers: [{ adjust: { l: 45, c: 0.8 } }] } } } } });
    expect(theme.tokens["colors.neutral.hover"].value).not.toBe(theme.tokens["colors.neutral"].value);
  });

  it("rejects a bare adjust on a variant (was silently the base colour)", () => {
    const { code, message } = failure({ colors: { neutral: { base: "#868e96", variants: { hover: { adjust: { l: 45, c: 0.8 } } } } } });
    expect(code).toBe("REFRACT_E_VARIANT");
    expect(message).toContain("colors.neutral.variants.hover");
    expect(message).toContain("modifiers: [{ adjust");
  });

  it("rejects a bare modifier on a mode entry", () => {
    const { code, message } = failure({ colors: { bg: { base: "#ffffff", modes: [{ mode: "dark", darken: 80 }] } } });
    expect(code).toBe("REFRACT_E_VARIANT");
    expect(message).toContain("colors.bg.modes[0]");
  });

  it("an authored numeric step can be re-placed with adjust and re-derives from the seed", () => {
    const raw = { colors: { accent: { base: "#e64980", steps: [50, 500], variants: { "50": { modifiers: [{ adjust: { l: 95, c: 0.28 } }] } } } } };
    const theme = build(raw);
    const child = theme.override({ colors: { accent: { base: "#4c6ef5", steps: [50, 500], variants: { "50": { modifiers: [{ adjust: { l: 95, c: 0.28 } }] } } } } } as never);
    expect(child.tokens["colors.accent.50"].value).not.toBe(theme.tokens["colors.accent.50"].value);
  });
});

describe("derivations on aliased palettes", () => {
  const neutral = { base: "#868e96", steps: [50, 900] };

  it("derives a variant on an aliased palette from another palette's step (was REFRACT_E_STEPS 'base undefined')", () => {
    const theme = build({
      colors: {
        neutral,
        ink: { base: { ref: "colors.neutral.900" }, tones: false, variants: { "6": { ref: "colors.neutral.900", modifiers: [{ alpha: 6 }] } } },
      },
    });
    expect(String(theme.tokens["colors.ink.6"].value)).toMatch(/^rgba\(.*0\.06\)$/);
  });

  it("the derived ink follows an override of its source palette", () => {
    const raw = {
      colors: {
        neutral,
        ink: { base: { ref: "colors.neutral.900" }, tones: false, variants: { "6": { ref: "colors.neutral.900", modifiers: [{ alpha: 6 }] } } },
      },
    };
    const theme = build(raw);
    const child = theme.override({ colors: { neutral: { base: "#c92a2a", steps: [50, 900] } } } as never);
    expect(child.tokens["colors.ink.6"].value).not.toBe(theme.tokens["colors.ink.6"].value);
  });

  it("accepts the full path to the property's own step (was 'unknown source')", () => {
    const full = build({ colors: { neutral: { ...neutral, variants: { ink: { ref: "colors.neutral.900", modifiers: [{ alpha: 6 }] } } } } });
    const bare = build({ colors: { neutral: { ...neutral, variants: { ink: { ref: "900", modifiers: [{ alpha: 6 }] } } } } });
    expect(full.tokens["colors.neutral.ink"].value).toBe(bare.tokens["colors.neutral.ink"].value);
  });

  it("a same-property derivation on an alias names the real cause", () => {
    const { code, message } = failure({ colors: { neutral, ink: { base: { ref: "colors.neutral.900" }, tones: false, variants: { soft: { modifiers: [{ alpha: 6 }] } } } } });
    expect(code).toBe("REFRACT_E_PROPERTY");
    expect(message).toContain("is an alias of colors.neutral.900");
    expect(message).not.toContain("undefined");
  });

  it("a chain off the alias's own variant names the missing base, not 'undefined'", () => {
    const { code, message } = failure({
      colors: {
        neutral,
        ink: { base: { ref: "colors.neutral.900" }, tones: false, variants: { hover: { ref: "colors.neutral.50" }, soft: { ref: "hover", modifiers: [{ alpha: 6 }] } } },
      },
    });
    expect(code).toBe("REFRACT_E_STEPS");
    expect(message).toContain('colors.ink derives variant "soft" from its own base, but its base is missing');
    expect(message).not.toContain("undefined");
  });
});
