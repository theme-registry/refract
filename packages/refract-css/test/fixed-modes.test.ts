// A component item can fix modes for its own subtree: `modes: { tone: "neutral", size: "sm" }`
// gives the item what `data-tone="neutral" data-size="sm"` would, without the attributes in markup.
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "../src";

const tokens = {
  breakpoints: { xs: 0, md: 768 },
  colors: { accent: { base: "#e64980" }, neutral: { base: "#868e96" }, tone: { base: { ref: "colors.accent" }, modes: [{ mode: "tone.neutral", ref: "colors.neutral" }] } },
  layout: { spacing: { base: "8px", modes: [{ mode: "size.sm", base: "4px" }] }, container: { base: "fluid", inset: "base" } },
};
const build = (recipes: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  createTheme({ ...tokens, ...extra, components: { recipes } } as never, { adapter: createCssAdapter({ prefix: "df", modePrefix: "df" }) }) as unknown as { css: string; model: any };

describe("component items fix modes", () => {
  it("joins the item's class to each mode's blocks, dependents included", () => {
    const { css } = build({ calendar: { root: { css: { display: "grid" } }, header: { modes: { tone: "neutral", size: "sm" }, css: { display: "flex" } } } });
    expect(css).toMatch(/\[data-df-tone="neutral"\], \.df-components-calendar-header \{\s*--df-colors-tone: var\(--df-colors-neutral\);/);
    const sm = css.slice(css.indexOf('[data-df-size="sm"], .df-components-calendar-header {'));
    expect(sm).toMatch(/^[^}]*--df-layout-spacing: 4px;/);
    expect(sm).toMatch(/^[^}]*--df-layout-container-inset: var\(--df-layout-spacing\);/);
    // The restore block stays as it is.
    expect(css).not.toMatch(/\[data-df-size="default"\], \./);
  });

  it("keeps the item's own css", () => {
    const theme = build({ calendar: { header: { modes: { size: "sm" }, css: { display: "flex" } } } });
    expect(theme.css).toMatch(/\.df-components-calendar-header \{\s*display: flex;/);
  });

  it("a variant sibling that only inherits the modes doesn't join again", () => {
    const { css } = build({ calendar: { header: { modes: { size: "sm" }, css: { display: "flex" }, variants: { wide: { css: { gap: "8px" } } } } } });
    expect(css).toContain('[data-df-size="sm"], .df-components-calendar-header {');
    expect(css).not.toContain("calendar-header-wide {\n  --df");
    expect(css).not.toMatch(/\[data-df-size="sm"\][^{]*header-wide/);
  });

  it("fails on the theme mode, a bad shape, an unknown value, and a value no token uses", () => {
    const failures = (modes: unknown, extra: Record<string, unknown> = {}): string[] => {
      try { build({ c: { h: { modes } } }, extra); return []; } catch (e: any) { return e.failures ?? [e.message]; }
    };
    expect(failures({ theme: "dark" })).toEqual([expect.stringMatching(/can't fix the theme mode/)]);
    expect(failures("size.sm")).toEqual([expect.stringMatching(/`modes` takes \{ <mode>: "<value>" \}/)]);
    expect(failures({ size: "xl" }, { modes: { size: ["sm", "xl"], tone: ["neutral"] } })).toEqual([expect.stringMatching(/no token reacts to 'size.xl'/)]);
    expect(failures({ size: "lg" }, { modes: { size: ["sm"], tone: ["neutral"] } })).toEqual([expect.stringMatching(/unknown value for mode 'size'/)]);
    expect(failures({ sizee: "sm" })).toEqual([expect.stringMatching(/no token reacts to 'sizee.sm'/)]);
  });
});
