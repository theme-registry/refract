/**
 * §32 — `shareVariantBase` (CSS and SCSS, opt-in): component variants that repeat their base write the shared
 * declarations once, under a selector list, and only the differences per variant.
 */
import { describe, expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";

const common = { display: "inline-flex", alignItems: "center", gap: "8px", cursor: "pointer" };
const raw = {
  colors: { accent: "#703acb", ink: "#111111" },
  components: {
    recipes: {
      button: {
        solid: { css: { ...common, background: "#703acb", color: "white" }, states: [{ state: "hover", css: { background: "#5a2fa8" } }] },
        soft: { css: { ...common, background: "#eeeeff", color: "#703acb" } },
        // `padding` here keeps `padding-inline` per variant (a shorthand and its longhand)
        ghost: { css: { ...common, paddingInline: "12px", padding: "4px", background: "transparent", color: "#703acb" } },
        icon: { css: { width: "16px", height: "16px" } },
      },
    },
  },
};

const css = (share: boolean): string =>
  (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df", shareVariantBase: share }) }) as unknown as { css: string }).css;

describe("shareVariantBase: CSS", () => {
  it("off by default: unchanged", () => {
    expect(css(false)).not.toContain(".df-components-button-solid, ");
  });

  it("the shared declarations once, then each variant's own, in place", () => {
    const out = css(true);
    const list = ".df-components-button-solid, .df-components-button-soft, .df-components-button-ghost {";
    expect(out).toContain(`${list}\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n  cursor: pointer;\n}`);
    expect(out).toContain(".df-components-button-solid {\n  background: #703acb;\n  color: white;\n}");
    expect(out.indexOf(list)).toBeLessThan(out.indexOf(".df-components-button-solid {"));
    // the part with nothing in common keeps its whole rule; states are untouched
    expect(out).toContain(".df-components-button-icon {\n  width: 16px;\n  height: 16px;\n}");
    expect(out).toContain(".df-components-button-solid:hover {");
  });

  it("a shorthand and its longhand stay together in their rule", () => {
    const out = css(true);
    const ghost = out.slice(out.indexOf("\n.df-components-button-ghost {"));
    expect(ghost.slice(0, ghost.indexOf("}"))).toMatch(/padding-inline: 12px;\s+padding: 4px;/);
  });

  it("each per-component file keeps its whole rule", () => {
    const theme = createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df", shareVariantBase: true }) }) as unknown as {
      recipes?: unknown;
    };
    const adapter = createCssAdapter({ prefix: "df", shareVariantBase: true }) as unknown as {
      bind: (m: unknown, c: unknown) => { renderRecipe(s: string, g: string, v: string): string };
    };
    expect(theme).toBeDefined();
    const bound = adapter.bind((theme as unknown as { model: unknown }).model, {});
    expect(bound.renderRecipe("components", "button", "soft")).toContain("display: inline-flex;");
  });
});

describe("shareVariantBase: SCSS", () => {
  const scss = (share: boolean): string =>
    (createTheme(raw as never, { adapter: createScssAdapter({ prefix: "df", shareVariantBase: share }) }) as unknown as { scss: string }).scss;

  it("the shared declarations once; a family a variant's state sets stays per variant", () => {
    const out = scss(true);
    expect(out).toContain(".df-components-button-solid, .df-components-button-soft, .df-components-button-ghost {\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n  cursor: pointer;\n}");
    // `background` is set by solid's hover, so it stays in each variant's block
    expect(out).toMatch(/\.df-components-button-soft \{\n {2}background: #eeeeff;/);
  });

  it("off by default: unchanged", () => {
    expect(scss(false)).not.toContain(".df-components-button-solid, ");
  });
});
