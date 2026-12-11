/**
 * Layout columns: one grid class on the parent, short child classes scoped under it (§27, design
 * `artifacts/columns-grid.html`). `.df-columns` sets up the grid, `:where(.df-columns > *)` gives every
 * child the full row, `span-N` / `offset-N` apply at every width, `<bp>-N` / `<bp>-offset-N` from each
 * breakpoint up.
 */
import { describe, expect, it } from "vitest";
import { createTheme, buildMediaDescriptor, mediaQueryString, resolveMediaConfig } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createJsonAdapter } from "@theme-registry/refract-json";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

const raw = (breakpoints: Record<string, number> = { xs: 0, md: 768, lg: 1024 }) => ({
  breakpoints,
  layout: {
    gutters: { base: "16px", compact: "12px" },
    spacing: { base: "8px", sm: "4px" },
    columns: { size: 12, gutter: "compact", inset: "sm" },
  },
});
const cssOf = (r = raw()) => (createTheme(r as never, { adapter: createCssAdapter({ prefix: "df" }) }) as any).css as string;

describe("layout columns", () => {
  it("writes the grid on the parent class, with the gutter and inset", () => {
    expect(cssOf()).toMatch(
      /\.df-columns \{\s*display: grid;\s*grid-template-columns: repeat\(12, minmax\(0, 1fr\)\);\s*column-gap: var\(--df-layout-columns-gutter\);\s*padding-inline: var\(--df-layout-columns-inset\);\s*\}/,
    );
  });

  it("gives every child the full row at zero specificity", () => {
    expect(cssOf()).toMatch(/:where\(\.df-columns > \*\) \{\s*grid-column-end: span 12;/);
  });

  it("writes base spans and offsets, then each breakpoint's, scoped under the grid", () => {
    const css = cssOf();
    expect(css).toMatch(/^\.df-columns > \.df-span-8 \{\s*grid-column-end: span 8;/m);
    expect(css).toMatch(/^\.df-columns > \.df-offset-0 \{\s*grid-column-start: auto;/m);
    expect(css).toMatch(/^\.df-columns > \.df-offset-2 \{\s*grid-column-start: 3;/m);
    expect(css).toMatch(/@media \(min-width: 768px\) \{\s*\.df-columns > \.df-md-8 \{\s*grid-column-end: span 8;/);
    expect(css).toMatch(/@media \(min-width: 1024px\) \{\s*\.df-columns > \.df-lg-offset-11 \{\s*grid-column-start: 12;/);
    expect(css).not.toContain("offset-12");
    // Later wins: base, then md, then lg (equal specificity, so source order decides).
    expect(css.indexOf(".df-span-12")).toBeLessThan(css.indexOf(".df-md-1 "));
    expect(css.indexOf(".df-md-offset-11")).toBeLessThan(css.indexOf(".df-lg-1 "));
  });

  it("adds no classes for a breakpoint at width 0, and no old classes", () => {
    const css = cssOf();
    expect(css).not.toMatch(/\.xs-\d/);
    expect(css).not.toContain("layout-columns-col");
  });

  it("exposes the classes to put in markup", () => {
    const classes = (createTheme(raw() as never, { adapter: createCssAdapter({ prefix: "df" }) }) as any).classes.layout.columns;
    expect(classes.grid).toBe("df-columns");
    expect(classes["md-8"]).toBe("df-md-8");
    expect(classes["span-6"]).toBe("df-span-6");
    expect(classes.all).toBeUndefined();
  });

  it("follows size, including in a child theme", () => {
    const parent = createTheme(raw() as never, { adapter: createCssAdapter({ prefix: "df" }) });
    const child = parent.override({ layout: { columns: { size: 16, gutter: "compact" } } } as never) as any;
    expect(child.css).toContain("grid-template-columns: repeat(16, minmax(0, 1fr));");
    expect(child.css).toMatch(/:where\(\.df-columns > \*\) \{\s*grid-column-end: span 16;/);
    expect(child.css).toContain(".df-columns > .df-lg-16 {");
  });

  it("rejects a breakpoint named span or offset", () => {
    expect(() => cssOf(raw({ span: 0, md: 768 }))).toThrow(/a breakpoint can't be named "span"/);
  });

  it("SCSS writes the same rules", () => {
    const scss = (createTheme(raw() as never, { adapter: createScssAdapter({ prefix: "df" }) }) as any).scss as string;
    expect(scss).toMatch(/\.df-columns \{\s*display: grid;/);
    expect(scss).toContain(":where(.df-columns > *) {");
    expect(scss).toContain(".df-columns > .df-span-8 {");
    expect(scss).toMatch(/\.df-columns > \.df-md-8 \{[\s\S]*?@media \(min-width: 768px\)/);
  });

  it("styled-components nests the children in the grid recipe", () => {
    const theme = createTheme(raw() as never, { adapter: createStyledComponentsAdapter() }) as any;
    const media = buildMediaDescriptor(theme.model.breakpoints, o => mediaQueryString(o, resolveMediaConfig(undefined)));
    const bound = createStyledComponentsAdapter().bind(theme.model, { media, containers: {}, resolve: theme.resolveToken } as any) as any;
    const src = bound.emit().files["theme.ts"] as string;
    expect(src).toContain(":where(& > *) {");
    expect(src).toContain("& > .dt-span-8 {");
    expect(src).toContain("& > .dt-md-8 {");
    expect(src).not.toMatch(/layoutColumnsMd8\b/);
    expect(Object.keys(theme.recipes.layout.columns)).toEqual(["grid"]);
  });

  it("JSON keeps the child relation", () => {
    const json = (createTheme(raw() as never, { adapter: createJsonAdapter() }) as any).json;
    expect(json.ruleSets["layout.columns.md-8"].child).toEqual({ of: "grid", class: "md-8" });
    expect(json.ruleSets["layout.columns.all"].child).toEqual({ of: "grid" });
  });

  describe("gap", () => {
    const withColumns = (columns: Record<string, unknown>) => {
      const r = raw() as any;
      r.layout.gutters = { base: "16px", compact: "12px", lg: "24px" };
      r.layout.columns = { size: 12, ...columns };
      return createTheme(r as never, { adapter: createCssAdapter({ prefix: "df" }) }) as any;
    };
    const grid = (t: any) => (t.css as string).match(/\.df-columns \{[^}]*\}/)![0];

    it("a string sets the column and row gap", () => {
      const t = withColumns({ gap: "compact" });
      expect(grid(t)).toContain("column-gap: var(--df-layout-columns-gap-x);");
      expect(grid(t)).toContain("row-gap: var(--df-layout-columns-gap-y);");
      expect(t.css).toContain("--df-layout-columns-gap-x: var(--df-layout-gutters-compact);");
      expect(t.css).toContain("--df-layout-columns-gap-y: var(--df-layout-gutters-compact);");
      expect(t.warnings).toEqual([]);
    });

    it("{ y } sets only the row gap, { x, y } each", () => {
      const rowOnly = grid(withColumns({ gap: { y: "compact" } }));
      expect(rowOnly).toContain("row-gap: var(--df-layout-columns-gap-y);");
      expect(rowOnly).not.toContain("column-gap");
      const both = withColumns({ gap: { x: "compact", y: "lg" } });
      expect(both.css).toContain("--df-layout-columns-gap-x: var(--df-layout-gutters-compact);");
      expect(both.css).toContain("--df-layout-columns-gap-y: var(--df-layout-gutters-lg);");
    });

    it("gutter still works with the same output, and warns", () => {
      const t = withColumns({ gutter: "compact" });
      expect(grid(t)).toContain("column-gap: var(--df-layout-columns-gutter);");
      expect(grid(t)).not.toContain("row-gap");
      expect(t.warnings).toEqual([
        expect.objectContaining({ code: "REFRACT_W_DEPRECATED", path: "layout.columns.gutter", message: expect.stringMatching(/gap: \{ x: "compact" \}/) }),
      ]);
    });

    it("rejects gap + gutter, a bad shape, and an unknown step", () => {
      expect(() => withColumns({ gap: "compact", gutter: "lg" })).toThrow(/set `gap` or the deprecated `gutter`, not both/);
      expect(() => withColumns({ gap: { z: "lg" } })).toThrow(/columns\.gap must be a gutters step/);
      expect(() => withColumns({ gap: { y: "huge" } })).toThrow(/layout\.gutters\.huge/);
    });
  });
});
