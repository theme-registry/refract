/**
 * §30 — the opt-in `forcedColors` option (CSS, SCSS, styled-components): a `@media (forced-colors: active)`
 * block derived from the recipes, for Windows High Contrast, which drops backgrounds and box-shadows.
 * - `forcedColorsFix` (adapter kit) decides each rule's fix: a focus ring drawn with a box-shadow and no
 *   outline gets a transparent outline as wide as the ring; a rule without a pseudo-class that paints a
 *   background with no border or outline gets a transparent 1px outline inset by 1px;
 * - CSS: one block outside the layer, globals and utilities left alone, each per-component file its own;
 * - SCSS: the same selectors; styled-components: a block at the end of each recipe (and its `within` rules).
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme, ref } from "@theme-registry/refract";
import { forcedColorsFix } from "@theme-registry/refract/adapter-kit";
import { emitTheme } from "@theme-registry/refract/build";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

describe("forcedColorsFix", () => {
  const edge = [
    { property: "outline", value: "1px solid transparent" },
    { property: "outline-offset", value: "-1px" },
  ];

  it("a focus ring drawn with a box-shadow gets an outline as wide as the ring", () => {
    expect(forcedColorsFix(".b:focus-visible", [{ property: "box-shadow", value: "var(--ring)", resolved: "0 0 0 3px rgb(0, 0, 255)" }, { property: "outline", value: "none" }]))
      .toEqual([{ property: "outline", value: "3px solid transparent" }, { property: "outline-offset", value: "0" }]);
    // Width unknown (no literal): 2px.
    expect(forcedColorsFix(".b:focus", [{ property: "box-shadow", value: "var(--ring)" }])).toEqual([{ property: "outline", value: "2px solid transparent" }, { property: "outline-offset", value: "0" }]);
    expect(forcedColorsFix(".r:has(:focus-visible) .m", [{ property: "box-shadow", value: "0 0 0 2px blue" }])).toEqual([{ property: "outline", value: "2px solid transparent" }, { property: "outline-offset", value: "0" }]);
    // The rule's own offset is kept (it would otherwise inherit an edge's -1px).
    expect(forcedColorsFix(".b:focus-visible", [{ property: "box-shadow", value: "0 0 0 2px blue" }, { property: "outline-offset", value: "var(--o)", resolved: "2px" }]))
      .toEqual([{ property: "outline", value: "2px solid transparent" }, { property: "outline-offset", value: "2px" }]);
    // A ring with a gap: the widest layer.
    expect(forcedColorsFix(".b:focus-visible", [{ property: "box-shadow", value: "0px 0px 0px 2px var(--canvas), 0px 0px 0px 4px var(--ring)" }]))
      .toEqual([{ property: "outline", value: "4px solid transparent" }, { property: "outline-offset", value: "0" }]);
  });

  it("a focus rule that keeps an outline, or has no box-shadow, needs nothing", () => {
    expect(forcedColorsFix(".b:focus-visible", [{ property: "box-shadow", value: "0 0 0 2px blue" }, { property: "outline-style", value: "solid" }])).toEqual([]);
    expect(forcedColorsFix(".b:focus-visible", [{ property: "color", value: "red" }])).toEqual([]);
  });

  it("a background with no border or outline gets an edge; a border, a transparent background or a state doesn't", () => {
    expect(forcedColorsFix(".badge", [{ property: "background", value: "var(--accent)" }])).toEqual(edge);
    expect(forcedColorsFix(".tab[aria-selected=\"true\"]", [{ property: "background-color", value: "red" }])).toEqual(edge);
    expect(forcedColorsFix(".badge", [{ property: "background", value: "red" }, { property: "border", value: "none" }])).toEqual(edge);
    expect(forcedColorsFix(".card", [{ property: "background", value: "red" }, { property: "border", value: "1px solid transparent" }])).toEqual([]);
    expect(forcedColorsFix(".card", [{ property: "background", value: "red" }, { property: "border-top-width", value: "1px" }])).toEqual([]);
    expect(forcedColorsFix(".ghost", [{ property: "background", value: "transparent" }])).toEqual([]);
    expect(forcedColorsFix(".b:hover", [{ property: "background", value: "red" }])).toEqual([]);
  });
});

const raw = {
  colors: { accent: "#703acb", ring: "#1c7ed6" },
  effects: { shadow: { base: { offsetX: 0, offsetY: 0, blur: 0, spread: 0, color: "colors.ring" }, variants: { focus: { offsetX: 0, offsetY: 0, blur: 0, spread: 3, color: "colors.ring" } } } },
  globals: { elements: { body: { background: ref("colors.accent") } } },
  components: {
    recipes: {
      button: {
        solid: {
          css: { background: ref("colors.accent"), border: "1px solid transparent" },
          states: [
            { state: "focus-visible", css: { boxShadow: ref("effects.shadow.focus"), outline: "none" } },
            { state: "pressed", css: { background: ref("colors.ring") } },
          ],
        },
      },
      badge: { solid: { css: { background: ref("colors.accent") } }, dot: { css: { width: "6px" }, states: [{ state: "hover", within: "solid", css: { background: ref("colors.ring") } }] } },
      switch: { root: { css: { display: "inline-flex" } }, track: { css: { border: "1px solid" }, states: [{ has: "focus-visible", within: "root", css: { boxShadow: ref("effects.shadow.focus") } }] } },
    },
  },
  utilities: { colors: { families: ["background"], include: ["accent"] } },
};

const emit = async (adapter: Parameters<typeof emitTheme>[0]["adapter"], plan: Record<string, unknown>) => {
  const outDir = mkdtempSync(join(tmpdir(), "forced-colors-"));
  try {
    const { files } = await emitTheme({ raw: raw as never, outDir, adapter, emit: plan as never });
    return Object.fromEntries(files.map(f => [f.slice(outDir.length + 1), readFileSync(f, "utf8")]));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
};

// Edges first, focus rings last: a focused, pressed button matches both at one specificity.
const BLOCK = `@media (forced-colors: active) {
  .df-components-button-solid[aria-pressed="true"],
  .df-components-badge-solid {
    outline: 1px solid transparent;
    outline-offset: -1px;
  }

  .df-components-button-solid:focus-visible,
  .df-components-switch-root:has(:focus-visible) .df-components-switch-track {
    outline: 3px solid transparent;
    outline-offset: 0;
  }
}
`;

describe("CSS adapter", () => {
  const cssOf = (options: Record<string, unknown> = {}) =>
    String((createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df", ...options } as never) }) as unknown as { css: string }).css);

  it("off by default", () => {
    expect(cssOf()).not.toContain("forced-colors");
  });

  it("one block from the recipes, after the layer; globals and utilities left alone", () => {
    const css = cssOf({ forcedColors: true, layer: "diffract" });
    expect(css.endsWith(`}\n\n${BLOCK}`)).toBe(true);
    // The `within` hover rule paints a background, but it's a state: its element got its edge already.
    expect(css).not.toMatch(/forced-colors[\s\S]*(body|utilities|badge-dot)/);
  });

  it("each per-component file holds its own fixes", async () => {
    const files = await emit(createCssAdapter({ prefix: "df", forcedColors: true } as never), { type: "components", inline: false, filename: ({ group }: { group: string }) => `${group}.css` });
    expect(files["button.css"]).toContain(
      "@media (forced-colors: active) {\n  .df-components-button-solid[aria-pressed=\"true\"] {\n    outline: 1px solid transparent;\n    outline-offset: -1px;\n  }\n\n" +
        "  .df-components-button-solid:focus-visible {\n    outline: 3px solid transparent;\n    outline-offset: 0;\n  }\n}\n",
    );
    expect(files["badge.css"]).toContain("@media (forced-colors: active) {\n  .df-components-badge-solid {\n    outline: 1px solid transparent;");
    expect(files["variables.css"]).not.toContain("forced-colors");
  });
});

describe("SCSS adapter", () => {
  it("the same block, outside the layer", () => {
    const scss = String((createTheme(raw as never, { adapter: createScssAdapter({ prefix: "df", forcedColors: true, layer: "diffract" } as never) }) as unknown as { scss: string }).scss);
    expect(scss.endsWith(`}\n\n${BLOCK}`)).toBe(true);
  });
});

describe("styled-components adapter", () => {
  it("each recipe ends with its own block; a `within` rule's fix follows it", async () => {
    const theme = (await emit(createStyledComponentsAdapter({ prefix: "df", forcedColors: true } as never), { type: "single" }))["theme.ts"];
    expect(theme).toMatch(/export const componentsButtonSolid = css`[\s\S]*?  @media \(forced-colors: active\) \{\n    &\[aria-pressed="true"\] \{\n      outline: 1px solid transparent;\n      outline-offset: -1px;\n    \}\n    &:focus-visible \{\n      outline: 3px solid transparent;\n      outline-offset: 0;\n    \}\n  \}\n`;/);
    expect(theme).toMatch(/export const componentsBadgeSolid = css`[\s\S]*?  @media \(forced-colors: active\) \{\n    outline: 1px solid transparent;\n    outline-offset: -1px;\n  \}\n`;/);
    expect(theme).toMatch(/export const componentsSwitchTrack = css`[\s\S]*?  @media \(forced-colors: active\) \{\n    \.df-components-switch-root:has\(:focus-visible\) & \{\n      outline: 3px solid transparent;/);
    const off = (await emit(createStyledComponentsAdapter({ prefix: "df" } as never), { type: "single" }))["theme.ts"];
    expect(off).not.toContain("forced-colors");
  });
});
