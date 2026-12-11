/**
 * §40 — RTL and logical output (0.1.62):
 * - layout's generated pairs are logical shorthands (container, paddingX/Y, marginX/Y);
 * - a recipe or utility state `rtl` / `ltr` matches `:dir()`;
 * - borders `side` takes `start` / `end` / `inline` / `block`;
 * - the `text-align` utilities gain `start` / `end`.
 * §41 — also in 0.1.62:
 * - font sizes default to rem; `typography.fontSize.unit` chooses px or rem (it was ignored before);
 * - a globals element variant is a prefixed class (`a.dt-subtle`).
 */
import { describe, expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";

const css = (raw: unknown): string => (createTheme(raw as never, { adapter: createCssAdapter() }) as unknown as { css: string }).css;
const scss = (raw: unknown): string => (createTheme(raw as never, { adapter: createScssAdapter() }) as unknown as { scss: string }).scss;

describe("layout writes logical pairs", () => {
  const raw = {
    layout: {
      spacing: { base: 16, variants: { lg: 24 } },
      container: { base: "fluid", inset: "lg" },
      recipes: { box: { card: { paddingX: "lg", paddingY: "base", marginX: "base", marginY: "lg" } } },
    },
  };
  const out = css(raw);
  it("the container centres and insets on the inline axis", () => {
    expect(out).toMatch(/\.dt-layout-container \{[^}]*margin-inline: auto;[^}]*padding-inline: var\(--dt-layout-container-inset\);/);
    expect(out).not.toMatch(/margin-left|margin-right|padding-left|padding-right/);
  });
  it("the X / Y verbs are inline / block shorthands", () => {
    for (const d of ["padding-inline: var(--dt-layout-spacing-lg)", "padding-block: var(--dt-layout-spacing)", "margin-inline: var(--dt-layout-spacing)", "margin-block: var(--dt-layout-spacing-lg)"]) expect(out).toContain(d);
    expect(out).not.toMatch(/padding-top|margin-bottom/);
  });
});

describe("rtl / ltr states", () => {
  const raw = {
    colors: { brand: "#4c6ef5" },
    components: { recipes: { icons: { next: { css: { display: "inline-block" }, states: [{ state: "rtl", css: { transform: "scaleX(-1)" } }, { state: "hover", css: { opacity: "0.8" } }] } } } },
  };
  it("a recipe state matches :dir(), before interaction states", () => {
    const out = css(raw);
    expect(out).toContain(".dt-components-icons-next:dir(rtl) {");
    expect(out.indexOf(":dir(rtl)")).toBeLessThan(out.indexOf(":hover"));
  });
  it("SCSS nests it", () => {
    expect(scss(raw)).toContain("&:dir(rtl) {");
  });
  it("a utility state writes rtl- classes (dt-utilities-rtl-…)", () => {
    const out = css({ layout: { spacing: { base: 8, variants: { lg: 24 } } }, utilities: { spacing: { families: ["margin-start"], states: ["rtl", "ltr"] } } });
    expect(out).toMatch(/\.dt-utilities-rtl-margin-start-lg:dir\(rtl\) \{\s*margin-inline-start: var\(--dt-layout-spacing-lg\);/);
    expect(out).toContain(":dir(ltr)");
  });
});

describe("borders sides", () => {
  const raw = (side: string) => ({
    colors: { ink: "#222" },
    borders: { width: { base: "1px", variants: { thick: "3px" } }, style: "solid", recipes: { edge: { x: { side, width: "thick", style: "base", color: "colors.ink" } } } },
  });
  it.each([["start", "border-inline-start"], ["end", "border-inline-end"], ["inline", "border-inline"], ["block", "border-block"], ["left", "border-left"]])("%s → %s-*", (side, prop) => {
    const out = css(raw(side));
    expect(out).toContain(`${prop}-width: var(--dt-borders-width-thick);`);
    expect(out).toContain(`${prop}-style: var(--dt-borders-style);`);
    expect(out).toContain(`${prop}-color: var(--dt-colors-ink);`);
  });
});

describe("text-align utilities", () => {
  it("start and end, next to left / center / right / justify", () => {
    const out = css({ utilities: { layout: { families: ["text-align"] } } });
    expect(out).toMatch(/\.dt-utilities-text-align-start \{\s*text-align: start;/);
    expect(out).toMatch(/\.dt-utilities-text-align-end \{\s*text-align: end;/);
    expect(out).toContain("text-align: left;");
  });
});

describe("font sizes: rem by default, fontSize.unit honoured", () => {
  const scale = { base: 16, ratio: "major-third" };
  it("font sizes are rem by default", () => {
    const out = css({ typography: { fontSize: scale } });
    expect(out).toContain("--dt-typography-fontsize: 1rem;");
    expect(out).toContain("--dt-typography-fontsize-lg: 1.25rem;");
  });
  it("fontSize.unit: px keeps px", () => {
    const out = css({ typography: { fontSize: { ...scale, unit: "px" } } });
    expect(out).toContain("--dt-typography-fontsize: 16px;");
    expect(out).toContain("--dt-typography-fontsize-lg: 20px;");
  });
  it("fontSize.unit: rem writes rem", () => {
    expect(css({ typography: { fontSize: { ...scale, unit: "rem" } } })).toContain("--dt-typography-fontsize-lg: 1.25rem;");
  });
  it("the units build option wins over fontSize.unit", () => {
    const out = (createTheme({ typography: { fontSize: { ...scale, unit: "rem" } } } as never, {
      adapter: createCssAdapter(),
      units: { "typography.fontSize": "px" },
    } as never) as unknown as { css: string }).css;
    expect(out).toContain("--dt-typography-fontsize-lg: 20px;");
  });
  it("other lengths stay px", () => {
    expect(css({ layout: { spacing: { base: 16 } } })).toContain("--dt-layout-spacing: 16px;");
  });
});

describe("globals element variants are prefixed classes", () => {
  const raw = {
    colors: { ink: "#222", muted: "#777" },
    globals: { elements: { a: { color: "colors.ink", variants: { subtle: { color: "colors.muted" } } } } },
  };
  it("CSS writes a.dt-subtle", () => {
    const out = css(raw);
    expect(out).toContain("a.dt-subtle {");
    expect(out).not.toMatch(/a\.subtle\b/);
  });
  it("SCSS nests &.dt-subtle", () => {
    expect(scss(raw)).toContain("&.dt-subtle {");
  });
  it("the prefix follows the adapter's", () => {
    const out = (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "ui" }) }) as unknown as { css: string }).css;
    expect(out).toContain("a.ui-subtle {");
  });
});
