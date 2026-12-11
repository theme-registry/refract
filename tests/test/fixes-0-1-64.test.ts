/**
 * §43 — 0.1.64:
 * - a token path written as a bare string where CSS is expected warns `REFRACT_W_LITERAL_PATH` (output unchanged);
 * - `refract create` accepts any colour input as its seed.
 */
import { describe, expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { scaffoldTheme } from "@theme-registry/refract/build";

const build = (raw: unknown) => createTheme(raw as never, { adapter: createCssAdapter() }) as unknown as { css: string; warnings: { code: string; path: string; message: string }[] };
const literal = (raw: unknown) => build(raw).warnings.filter(w => w.code === "REFRACT_W_LITERAL_PATH");

describe("REFRACT_W_LITERAL_PATH", () => {
  it("a component css value that reads like a token path", () => {
    const [w, ...rest] = literal({ colors: { ink: "#222" }, components: { recipes: { b: { x: { css: { color: "colors.ink" } } } } } });
    expect(rest).toEqual([]);
    expect(w.path).toBe("components.recipes.b.x.css.color");
    expect(w.message).toContain('ref("colors.ink")');
  });

  it("inside states, vars and join parts", () => {
    const ws = literal({
      colors: { ink: "#222" },
      components: { recipes: { b: { x: {
        css: { color: "red" },
        vars: { on: "colors.ink" },
        states: [{ state: "hover", css: { color: "colors.ink.dark" } }],
      } } } },
    });
    expect(ws.map(w => w.path)).toEqual(["components.recipes.b.x.vars.on", "components.recipes.b.x.states[0].css.color"]);
  });

  it("a globals element declaration, its states and variants", () => {
    const ws = literal({
      colors: { ink: "#222" },
      globals: { elements: { a: { color: "colors.ink", states: [{ state: "hover", color: "colors.ink" }], variants: { subtle: { color: "colors.ink" } } } } },
    });
    expect(ws.map(w => w.path)).toEqual([
      "globals.elements.a.color",
      "globals.elements.a.states[0].color",
      "globals.elements.a.variants.subtle.color",
    ]);
  });

  it("not for refs, real CSS, composition fields or names", () => {
    expect(literal({
      colors: { ink: "#222", recipes: { solid: { ink: { color: "ink" } } } },
      components: { recipes: { b: { x: {
        colors: "solid.ink",
        css: { color: { ref: "colors.ink" }, fontFamily: "Inter, sans-serif", transition: "opacity .2s", width: "calc(100% - 2px)" },
      } } } },
    })).toEqual([]);
  });

  it("leaves the output unchanged", () => {
    expect(build({ colors: { ink: "#222" }, components: { recipes: { b: { x: { css: { color: "colors.ink" } } } } } }).css).toContain("color: colors.ink;");
  });
});

describe("refract create — any colour input as the seed", () => {
  it("oklch(), hsl() and a keyword give the same palette shape as hex", () => {
    for (const seed of ["oklch(60% 0.15 150)", "hsl(210 80% 50%)", "rebeccapurple"]) {
      const { raw } = scaffoldTheme({ seed });
      expect(Object.keys((raw as { colors: object }).colors).length).toBeGreaterThan(1);
    }
  });
});
