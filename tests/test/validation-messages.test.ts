/**
 * Build errors for two authoring slips that used to produce broken output or a bare crash:
 * - a subsystem recipe naming a token that doesn't exist (`width: "nope"`) wrote `var(borders.width.nope)`;
 * - `modes` / `responsive` written as an object crashed with a TypeError.
 */
import { describe, expect, it } from "vitest";
import { createTheme, RefractError } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";

const build = (raw: unknown) => createTheme(raw as never, { adapter: createCssAdapter() });
const fails = (raw: unknown): RefractError => {
  try {
    build(raw);
  } catch (e) {
    return e as RefractError;
  }
  throw new Error("did not throw");
};

describe("a subsystem recipe naming a token that doesn't exist", () => {
  it("fails the build, naming the recipe and the known variants", () => {
    const e = fails({
      colors: { ink: "#111" },
      borders: { width: { base: 1, variants: { thick: 2 } }, recipes: { box: { default: { width: "nope", color: "colors.ink" } } } },
    });
    expect(e.code).toBe("REFRACT_E_VALIDATION");
    expect(e.message).toContain(`borders.box.default: 'border-width' reads 'borders.width.nope', which doesn't exist (known: "thick")`);
  });

  it("collects every one, overrides included", () => {
    const e = fails({
      colors: { ink: "#111" },
      borders: {
        width: { base: 1 },
        recipes: { box: { default: { width: "nope", color: "colors.ink", states: [{ state: "hover", width: "gone" }] } } },
      },
    });
    expect(e.failures).toHaveLength(2);
    expect(e.message).toContain("borders.box.default (override): 'border-width' reads 'borders.width.gone'");
  });

  it("points a short colour name at the full path", () => {
    const e = fails({ colors: { ink: "#111" }, borders: { width: { base: 1 }, recipes: { box: { default: { width: "base", color: "ink" } } } } });
    expect(e.message).toContain(`borders.box.default: 'border-color' reads 'ink', which doesn't exist — a colour is written in full: "colors.ink"`);
  });

  it("names a missing keyframe with the known ones", () => {
    const e = fails({
      animation: { duration: { base: 300 }, keyframes: { fadeIn: { to: { opacity: 1 } } }, recipes: { boom: { default: { keyframes: "missing", duration: "base" } } } },
    });
    expect(e.message).toContain(`animation.boom.default: 'animation-name' names keyframe 'missing', which doesn't exist (known: "fadeIn")`);
  });

  it("leaves a valid recipe alone", () => {
    expect(() =>
      build({ colors: { ink: "#111" }, borders: { width: { base: 1, variants: { thick: 2 } }, recipes: { box: { default: { width: "thick", color: "colors.ink" } } } } }),
    ).not.toThrow();
  });
});

describe("modes and responsive written as an object", () => {
  it("modes: a clear error with the list form", () => {
    const e = fails({ colors: { accent: { base: "#703acb", modes: { dark: "#b197fc" } } } });
    expect(e.code).toBe("REFRACT_E_MODE");
    expect(e.message).toBe(`colors.accent: "modes" is a list of entries, not an object — write modes: [{ mode: "dark", base: … }].`);
  });

  it("responsive: a clear error with the list form", () => {
    const e = fails({ breakpoints: { md: 768 }, typography: { size: { base: 16, responsive: { md: 18 } } } });
    expect(e.code).toBe("REFRACT_E_RESPONSIVE");
    expect(e.message).toContain(`"responsive" is a list of entries, not an object`);
  });
});
