/**
 * §37 — the forms removed at 1.0 warn first (`REFRACT_W_DEPRECATED`), and build exactly as before:
 * - a recipe `states` map (`{ hover: { css } }`): the list is the one form;
 * - the `pressed` state: `aria-pressed` is the name;
 * - `toDTCG(theme, { includeRecipes })`: renamed `includeModel` (it stores the whole Model).
 */
import { describe, expect, it } from "vitest";
import { createTheme, ref } from "@theme-registry/refract";
import { toDTCG } from "@theme-registry/refract/dtcg";
import { createCssAdapter } from "@theme-registry/refract-css";

type Built = { css: string; warnings: readonly { code: string; path: string; message: string }[]; override(p: unknown, o?: unknown): Built };
const build = (raw: unknown): Built => createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as Built;
const deprecated = (t: Built) => t.warnings.filter(w => w.code === "REFRACT_W_DEPRECATED");

const colors = { accent: "#703acb", ink: "#111111", states: { base: "#5a2fa8", variants: { hover: "#4a2090" } } };
const mapForm = {
  colors,
  components: { recipes: { button: { solid: { css: { color: ref("colors.ink") }, states: { hover: { css: { color: ref("colors.accent") } }, pressed: { css: { color: "red" } } } } } } },
};
const listForm = {
  colors,
  components: {
    recipes: {
      button: {
        solid: {
          css: { color: ref("colors.ink") },
          states: [
            { state: "hover", css: { color: ref("colors.accent") } },
            { state: "aria-pressed", css: { color: "red" } },
          ],
        },
      },
    },
  },
};

describe("a recipe states map", () => {
  it("warns, naming the map and the list to write, and builds the same CSS as the list", () => {
    const t = build(mapForm);
    const [map, pressed] = deprecated(t);
    expect(map.path).toBe("components.recipes.button.solid.states");
    expect(map.message).toContain('states: [{ state: "hover", … }, { state: "pressed", … }]');
    expect(pressed.path).toBe("components.recipes.button.solid.states.pressed");
    expect(t.css).toBe(build(listForm).css);
  });

  it("the list form, and a colour group named `states`, don't warn", () => {
    expect(deprecated(build(listForm))).toEqual([]);
  });

  it("override() warns too", () => {
    expect(deprecated(build(listForm).override({ components: mapForm.components })).length).toBeGreaterThan(0);
  });

  it("in globals elements", () => {
    const t = build({ colors, globals: { elements: { a: { color: ref("colors.ink"), states: { hover: { color: ref("colors.accent") } } } } } });
    expect(deprecated(t).map(w => w.path)).toEqual(["globals.elements.a.states"]);
  });
});

describe("the pressed state", () => {
  it("warns in a states list, a `has` and a utilities states list", () => {
    const t = build({
      colors,
      components: {
        recipes: {
          button: {
            solid: {
              css: { color: ref("colors.ink") },
              states: [
                { state: "pressed", css: { color: "red" } },
                { state: "hover", has: "pressed", css: { color: "blue" } },
              ],
            },
          },
        },
      },
      utilities: { colors: { families: ["background"], include: ["accent"], states: ["hover", "pressed"] } },
    });
    expect(deprecated(t).map(w => w.path)).toEqual([
      "components.recipes.button.solid.states[0].state",
      "components.recipes.button.solid.states[1].has",
      "utilities.colors.states[1]",
    ]);
    expect(deprecated(t)[0].message).toContain('write "aria-pressed"');
  });
});

describe("toDTCG includeModel", () => {
  const theme = build(listForm) as never;
  it("includeModel adds the Model extension; includeRecipes, its old name, still does the same", () => {
    const doc = toDTCG(theme, { includeModel: true });
    expect(doc.$extensions).toBeDefined();
    expect(toDTCG(theme, { includeRecipes: true })).toEqual(doc);
    expect(toDTCG(theme, { includeModel: false })).toEqual(toDTCG(theme));
  });
});
