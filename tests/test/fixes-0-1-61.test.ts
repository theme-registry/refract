/**
 * §39 round 2 — fixes from the second outside review (of 0.1.60):
 * - a colour recipe value that names no palette and no CSS colour warns instead of passing as literal CSS;
 * - layout's structural classes drop the repeated group (`dt-layout-stack-row`, `dt-layout-container`);
 * - the column grid's children carry the prefix (`dt-span-6`, `dt-md-6`, `dt-offset-2`);
 * - no published package declares a `typescript` peer.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { shortNames } from "@theme-registry/refract/naming";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";

type Built = { css: string; warnings: readonly { code: string; path: string; message: string }[] };
const build = (raw: unknown, naming?: unknown): Built =>
  createTheme(raw as never, { adapter: createCssAdapter({ prefix: "dt", ...(naming ? { naming } : {}) }) as never }) as unknown as Built;

describe("colour recipe values that name nothing warn (0.1.61)", () => {
  const theme = (values: Record<string, unknown>) => ({ colors: { brand: "#4c6ef5", recipes: { solid: { x: values } } } });
  const warned = (values: Record<string, unknown>) => build(theme(values)).warnings.filter(w => w.code === "REFRACT_W_UNKNOWN_KEY");

  it("a typo'd palette, with the palette it probably meant", () => {
    const [w] = warned({ background: "brnad" });
    expect(w?.path).toBe("colors.recipes.solid.x.background");
    expect(w?.message).toContain('Did you mean "brand"?');
    expect(warned({ outlineColor: "brnad.dark" })[0]?.message).toContain('"brand.dark"');
    expect(warned({ states: [{ state: "hover", background: "brandd" }] }).map(w => w.path)).toEqual(["colors.recipes.solid.x.states[0].background"]);
  });

  it("not palettes, CSS colours, keywords or non-colour properties", () => {
    expect(warned({ background: "brand", color: "white", borderColor: "transparent", fill: "currentColor", outlineColor: "brand.dark", display: "block", backgroundColor: "#fff" })).toEqual([]);
  });

  it("output is unchanged", () => {
    expect(build(theme({ background: "brnad" })).css).toContain("background: brnad;");
  });
});

describe("layout class names (0.1.61)", () => {
  const raw = {
    colors: { brand: "#4c6ef5" },
    layout: { spacing: { base: 16 }, columns: 12, container: { base: "fixed", variants: { wide: { maxWidth: 1400 } } }, grids: { cards: { templateColumns: "repeat(3, 1fr)" } }, stacks: { row: { direction: "row" } } },
  };
  const classes = (css: string) => new Set(css.match(/\.[a-zA-Z][\w-]*/g));

  it("drop the repeated group", () => {
    const names = classes(build(raw).css);
    for (const name of [".dt-layout-stack-row", ".dt-layout-grid-cards", ".dt-layout-container", ".dt-layout-container-wide"]) expect(names).toContain(name);
    expect([...names].filter(n => /container-container|stacks-stack|grids-grid/.test(n))).toEqual([]);
  });

  it("with shortNames: dt-stack-row, dt-grid-cards, dt-container", () => {
    const names = classes(build(raw, shortNames()).css);
    for (const name of [".dt-stack-row", ".dt-grid-cards", ".dt-container", ".dt-container-wide"]) expect(names).toContain(name);
  });

  it("column children carry the prefix, in CSS and SCSS", () => {
    const css = build(raw).css;
    expect(css).toContain(".dt-columns > .dt-span-6 {");
    expect(css).toContain(".dt-columns > .dt-md-6 {");
    expect(css).toContain(".dt-columns > .dt-offset-2 {");
    expect(css).not.toMatch(/> \.span-6\b/);
    const scss = (createTheme(raw as never, { adapter: createScssAdapter({ prefix: "dt" }) }) as unknown as { scss: string }).scss;
    expect(scss).toContain(".dt-columns > .dt-span-6 {");
  });
});

describe("no typescript peer anywhere (0.1.61)", () => {
  const require = createRequire(import.meta.url);
  for (const name of ["@theme-registry/refract", "@theme-registry/refract-mcp"]) {
    it(name, () => {
      const pkg = JSON.parse(readFileSync(require.resolve(`${name}/package.json`), "utf8"));
      expect(pkg.peerDependencies?.typescript).toBeUndefined();
    });
  }
});
