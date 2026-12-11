/**
 * §37 — a key nothing reads warns `REFRACT_W_UNKNOWN_KEY` (1.0.0 fails on it), naming its path and the
 * closest known key; the output is unchanged. Maps of names you choose are never checked.
 */
import { describe, expect, it } from "vitest";
import { createTheme, ref } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { fixtures } from "@theme-registry/theme-fixtures";

type Built = { css: string; warnings: readonly { code: string; path: string; message: string }[] };
const build = (raw: unknown): Built => createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as Built;
const unknown = (raw: unknown) => build(raw).warnings.filter(w => w.code === "REFRACT_W_UNKNOWN_KEY");
const paths = (raw: unknown) => unknown(raw).map(w => w.path);

const colors = { accent: "#703acb", ink: "#111111" };
const item = (extra: Record<string, unknown>) => ({ colors, components: { recipes: { button: { solid: { css: { color: ref("colors.ink") }, ...extra } } } } });

describe("unknown keys warn (0.1.59)", () => {
  it("at the top level, with the closest known key", () => {
    const [w] = unknown({ colors, compounds: [] });
    expect(w?.path).toBe("compounds");
    expect(w?.message).toContain('Did you mean "components"?');
  });

  it("in the fixed blocks: extends, components, globals, containers", () => {
    expect(paths({ colors, extends: { prefx: "a" } })).toEqual(["extends.prefx"]);
    expect(paths({ colors, extends: [{ prefix: "a" }] })).toEqual(["extends"]);
    expect(paths({ colors, components: { recipe: {} } })).toEqual(["components.recipe"]);
    expect(paths({ colors, globals: { element: {} } })).toEqual(["globals.element"]);
    expect(paths({ colors, containers: { card: { sizes: { sm: 300 }, typ: "inline-size" } } })).toEqual(["containers.card.typ"]);
  });

  it("in layout's structural config", () => {
    const layout = (extra: Record<string, unknown>) => ({ colors, layout: { spacing: { base: 16 }, ...extra } });
    expect(paths(layout({ columns: { size: 12, gapp: 1 } }))).toEqual(["layout.columns.gapp"]);
    expect(paths(layout({ container: { base: "fixed", maxwidth: 1 } }))).toEqual(["layout.container.maxwidth"]);
    expect(paths(layout({ stacks: { row: { direction: "row", algin: "center" } } }))).toEqual(["layout.stacks.row.algin"]);
  });

  it("in a component's item, override entries, variant deltas and pseudo blocks", () => {
    expect(paths(item({ stats: [] }))).toEqual(["components.recipes.button.solid.stats"]);
    expect(paths(item({ states: [{ state: "hover", cs: {} }] }))).toEqual(["components.recipes.button.solid.states[0].cs"]);
    expect(paths(item({ variants: { big: { cssx: {} } } }))).toEqual(["components.recipes.button.solid.variants.big.cssx"]);
    expect(paths(item({ pseudo: { before: { content: "''", css: { content: "''" } } } }))).toEqual(["components.recipes.button.solid.pseudo.before.content"]);
  });

  it("in effects, animation and borders recipes, which drop an unknown key", () => {
    expect(paths({ colors, effects: { shadow: { base: { offsetX: 0, offsetY: 1, blur: 2, color: "colors.ink" } }, recipes: { card: { flat: { boxShadow: "base", opactiy: 0.5 } } } } }))
      .toEqual(["effects.recipes.card.flat.opactiy"]);
  });

  it("on a globals element: a key that isn't a CSS property", () => {
    expect(paths({ colors, globals: { elements: { a: { color: ref("colors.ink"), colr: "red", states: [{ state: "hover", colour: "blue" }] } } } }))
      .toEqual(["globals.elements.a.colr", "globals.elements.a.states[0].colour"]);
  });

  it("on a breakpoint that isn't a number", () => {
    expect(paths({ colors, breakpoints: { md: "768px" } })).toEqual(["breakpoints.md"]);
  });

  it("not in maps of names you choose: tokens, extras, variants, recipes, modes", () => {
    expect(unknown({
      colors: { accent: { base: "#703acb", text: "#ffffff", subtle: "#eeeeee", variants: { hover: "#5a2fa8" } }, ink: "#111111" },
      modes: { theme: ["dark", "light"], density: ["compact"] },
      components: { recipes: { button: { solid: { css: { color: ref("colors.ink"), "my-thing": "1" }, vars: { pad: "4px" }, variants: { big: { css: { padding: "8px" } } } } } } },
    })).toEqual([]);
  });

  it("the shared fixture themes are clean", () => {
    for (const { rawTheme } of Object.values(fixtures as Record<string, { rawTheme: unknown }>)) expect(unknown(rawTheme)).toEqual([]);
  });

  it("leaves the output unchanged", () => {
    expect(build(item({ stats: [] })).css).toBe(build(item({})).css);
  });
});
