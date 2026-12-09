// Child themes: `extendTheme(parent, ...patches)` and `theme.override(patch)` merge one way — plain
// objects to any depth, values and arrays replace, `null` removes (and on a recipe variant also stops
// inheritance).
import { describe, it, expect } from "vitest";
import { createTheme, extendTheme, removedPaths, ref, RefractError } from "@theme-registry/refract";
import { createCssAdapter } from "../src";

const parent = {
  colors: {
    primary: { base: "#4dabf7", text: "#fff", variants: { dark: "#1c7ed6" } },
    accent: "#e64980",
    recipes: { solid: { primary: { background: "primary", color: "primary.text" } } },
  },
  borders: {
    width: { base: 1, variants: { thick: 3 } },
    recipes: { box: { thin: { width: "base" }, thick: { width: "thick" } } },
  },
  components: {
    recipes: {
      buttons: {
        primary: {
          colors: "solid.primary",
          borders: "box.thick",
          css: { cursor: "pointer", gap: "8px" },
          states: [{ state: "hover", css: { opacity: "0.9" } }],
          variants: { flat: { borders: "box.thin" }, sm: { css: { gap: "4px" } } },
        },
      },
    },
  },
} as const;

const build = (raw: unknown) => createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as never as {
  css: string;
  classes: { components: { buttons: Record<string, { classList: string[] }> } };
  resolveToken: (p: string) => unknown;
  override: (p: unknown) => ReturnType<typeof build>;
};

describe("extendTheme", () => {
  it("merges plain objects to any depth and keeps the rest of the parent", () => {
    const child = extendTheme(parent as never, { colors: { primary: { base: "#e8590c" } } } as never) as typeof parent;
    expect(child.colors.primary).toEqual({ base: "#e8590c", text: "#fff", variants: { dark: "#1c7ed6" } });
    expect(child.colors.accent).toBe("#e64980");
    // untouched branches are shared, and nothing is changed in place
    expect(child.borders).toBe(parent.borders);
    expect(parent.colors.primary.base).toBe("#4dabf7");
  });

  it("replaces values, arrays and value objects whole", () => {
    const child = extendTheme(parent as never, {
      colors: { accent: { base: "#000" } },
      components: {
        recipes: {
          buttons: {
            primary: { css: { gap: ref("layout.spacing.sm") }, states: [{ state: "focus", css: { outline: "none" } }] },
          },
        },
      },
    } as never) as never as { colors: { accent: unknown }; components: { recipes: { buttons: { primary: Record<string, unknown> } } } };
    expect(child.colors.accent).toEqual({ base: "#000" });
    const primary = child.components.recipes.buttons.primary;
    expect(primary.css).toEqual({ cursor: "pointer", gap: { ref: "layout.spacing.sm" } });
    expect(primary.states).toEqual([{ state: "focus", css: { outline: "none" } }]);
  });

  it("applies several patches in order", () => {
    const child = extendTheme(parent as never, { colors: { accent: "#111" } } as never, { colors: { accent: "#222" } } as never) as typeof parent;
    expect(child.colors.accent).toBe("#222");
  });

  it("removes with null and reports what it removed", () => {
    const patch = { colors: { accent: null, primary: { variants: { dark: null } } }, borders: { gone: null } } as never;
    const child = extendTheme(parent as never, patch) as never as { colors: Record<string, unknown> };
    expect("accent" in child.colors).toBe(false);
    expect(child.colors.primary).toEqual({ base: "#4dabf7", text: "#fff", variants: {} });
    // a key the parent doesn't have is not "removed"
    expect(removedPaths(parent as never, patch)).toEqual(["colors.accent", "colors.primary.variants.dark"]);
  });

  it("keeps null on a recipe variant field, where it means: don't inherit", () => {
    const child = extendTheme(parent as never, {
      components: { recipes: { buttons: { primary: { variants: { flat: { borders: null }, sm: null } } } } },
    } as never) as never as { components: { recipes: { buttons: { primary: { variants: Record<string, unknown> } } } } };
    expect(child.components.recipes.buttons.primary.variants).toEqual({ flat: { borders: null } });
  });
});

describe("override() is a deep child theme", () => {
  it("changes one token and keeps its variants and the rest of the theme", () => {
    const base = build(parent);
    const child = base.override({ colors: { primary: { base: "#e8590c" } } });
    expect(child.resolveToken("colors.primary")).toBe("rgb(232, 89, 12)");
    expect(child.resolveToken("colors.primary.dark")).toBe(base.resolveToken("colors.primary.dark"));
    expect(child.resolveToken("colors.primary.text")).toBe("rgb(255, 255, 255)");
    expect(base.resolveToken("colors.primary")).toBe("rgb(77, 171, 247)");
  });

  it("changes one css property of a recipe and keeps its composition, states and variants", () => {
    const child = build(parent).override({ components: { recipes: { buttons: { primary: { css: { gap: "12px" } } } } } });
    expect(child.css).toMatch(/\.df-components-buttons-primary \{[^}]*cursor: pointer;[^}]*gap: 12px;/);
    expect(child.css).toContain(".df-components-buttons-primary:hover");
    expect(child.classes.components.buttons.primary.classList).toContain("df-borders-box-thick");
    expect(child.classes.components.buttons["primary-sm"]).toBeDefined();
  });

  it("null on a variant field removes the parent's value and inherits nothing", () => {
    const child = build(parent).override({ components: { recipes: { buttons: { primary: { variants: { flat: { borders: null } } } } } } });
    const flat = child.classes.components.buttons["primary-flat"].classList;
    expect(flat.some(c => c.startsWith("df-borders-"))).toBe(false);
  });

  it("is the same theme extendTheme gives", () => {
    const patch = { colors: { accent: "#123456" }, components: { recipes: { buttons: { primary: { css: { gap: "2px" } } } } } };
    expect(build(parent).override(patch).css).toBe(build(extendTheme(parent as never, patch as never)).css);
  });

  it("fails when it removes something another part references, naming what it removed", () => {
    let error: unknown;
    try {
      build(parent).override({ borders: { recipes: { box: { thick: null } } } });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(RefractError);
    expect((error as Error).message).toMatch(/box\.thick/);
    expect((error as Error).message).toContain("(the child theme removed: borders.recipes.box.thick)");
  });

  it("fails when a removed token is still named by a recipe or reached by a reference", () => {
    const base = build(parent);
    const removedText = () => base.override({ colors: { primary: { text: null } } });
    expect(removedText).toThrow("colors.solid.primary: 'color' reads 'colors.primary.text', which doesn't exist");
    expect(removedText).toThrow("(the child theme removed: colors.primary.text)");
    const removedThick = () => base.override({ borders: { width: { variants: { thick: null } } } });
    expect(removedThick).toThrow("'border-width' reads 'borders.width.thick', which doesn't exist");
    expect(removedThick).toThrow("(the child theme removed: borders.width.variants.thick)");
    // removing the token and what uses it together is fine
    expect(() => base.override({ colors: { accent: null } })).not.toThrow();
    expect(() =>
      base.override({ colors: { primary: { text: null }, recipes: { solid: { primary: { color: "#fff" } } } } }),
    ).not.toThrow();
  });
});
