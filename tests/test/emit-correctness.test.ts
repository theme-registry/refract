/**
 * Output that must be correct CSS / Sass, found on a full theme:
 * - an inline `components` file bakes a token's base value, never a mode's (dark, tone);
 * - a composite token (a shadow) bakes whole, not as its colour;
 * - a breakpoint that starts with a digit (`2xl`) still names a valid column class (`df-2xl-6`, prefixed since 0.1.61);
 * - SCSS defines shadow and transition tokens and writes `@keyframes`;
 * - a `components` file names its keyframe and carries the `@keyframes` (CSS and SCSS).
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme, ref } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import type { ThemeAdapter } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

const raw = {
  breakpoints: { md: 768, "2xl": 1536 },
  colors: {
    violet: "#703acb",
    accent: { base: { ref: "colors.violet" }, modes: [{ mode: "dark", base: "#b197fc" }] },
    link: { ref: "colors.accent" }, // an alias of an alias
    ink: "#111111",
    skeleton: "#e9ecef",
  },
  layout: { columns: { size: 12 } },
  effects: {
    shadow: { offsetY: 4, blur: 8, color: "colors.ink", variants: { sm: [{ offsetY: 1, blur: 2, color: "colors.ink" }, { offsetY: 1, blur: 3, color: "colors.ink" }] } },
    transitions: { property: "opacity", duration: 200, timingFunction: "ease" },
  },
  animation: {
    keyframes: {
      pulse: { "0%, 100%": { "background-color": { ref: "colors.skeleton" } }, "50%": { opacity: 0.5 } },
      spin: { to: { transform: "rotate(1turn)" } },
    },
  },
  components: {
    recipes: {
      link: { root: { css: { color: ref("colors.link"), boxShadow: ref("effects.shadow.sm"), transition: ref("effects.transitions") } } },
      skeleton: { root: { css: { animationName: ref("animation.keyframes.pulse") } } },
    },
  },
};

const emit = async (adapter: ThemeAdapter, emitPlan: Record<string, unknown>): Promise<Record<string, string>> => {
  const outDir = mkdtempSync(join(tmpdir(), "emit-"));
  try {
    const { files } = await emitTheme({ raw: raw as never, outDir, adapter, emit: emitPlan as never });
    return Object.fromEntries(files.map(f => [f.slice(outDir.length + 1), readFileSync(f, "utf8")]));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
};

describe("inline components files bake base values", () => {
  it("not the dark one, and follow an alias chain", async () => {
    const files = await emit(createCssAdapter({ prefix: "df" }), { type: "components", inline: true });
    expect(files["link-root.css"]).toContain("color: rgb(112, 58, 203);");
    expect(files["link-root.css"]).not.toContain("177, 151, 252");
  });

  it("the runtime inline CSS too", () => {
    const css = (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df", inline: true }) }) as unknown as { css: string }).css;
    expect(css).toMatch(/\.df-components-link-root \{[^}]*color: rgb\(112, 58, 203\);/);
  });
});

describe("a composite token (a shadow) keeps every part", () => {
  const shadow = "0px 1px 2px rgb(17, 17, 17), 0px 1px 3px rgb(17, 17, 17)";

  it("baked in an inline components file and the runtime inline CSS", async () => {
    const files = await emit(createCssAdapter({ prefix: "df" }), { type: "components", inline: true });
    expect(files["link-root.css"]).toContain(`box-shadow: ${shadow};`);
    const css = (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df", inline: true }) }) as unknown as { css: string }).css;
    expect(css).toContain(`box-shadow: ${shadow};`);
  });

  it("in the components variables file", async () => {
    const files = await emit(createCssAdapter({ prefix: "df" }), { type: "components", inline: false, variables: "variables.css" });
    expect(files["link-root.css"]).toContain("box-shadow: var(--df-effects-shadow-sm);");
    // Every part kept; the colour stays a reference (as in the single file), defined in the same file.
    expect(files["variables.css"]).toContain("--df-effects-shadow-sm: 0px 1px 2px var(--df-colors-ink), 0px 1px 3px var(--df-colors-ink);");
    expect(files["variables.css"]).toContain("--df-colors-ink: rgb(17, 17, 17);");
  });
});

describe("a column class starting with a digit", () => {
  it("is escaped in CSS, SCSS and styled-components selectors", () => {
    const css = (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as { css: string }).css;
    expect(css).toContain(".df-columns > .df-2xl-6 {");
    expect(css).toContain(".df-columns > .df-md-6 {");
    expect(css).not.toMatch(/> \.\d/);
    const scss = (createTheme(raw as never, { adapter: createScssAdapter({ prefix: "df" }) }) as unknown as { scss: string }).scss;
    expect(scss).toContain(".df-columns > .df-2xl-6 {");
    const sc = createTheme(raw as never, { adapter: createStyledComponentsAdapter({ prefix: "df" }) }) as any;
    const live = (rs: unknown): string =>
      (rs as unknown[])
        .flat(Infinity)
        .map(x => (typeof x === "function" ? (x as (p: unknown) => unknown)({ theme: sc.theme }) : x))
        .map(x => (Array.isArray(x) ? live(x) : x))
        .filter(x => typeof x === "string")
        .join("");
    expect(live(sc.recipes.layout.columns.grid)).toContain("& > .df-2xl-6 {");
  });

  it("keeps the plain name for the markup", () => {
    const theme = createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as any;
    expect(theme.classes.layout.columns["2xl-6"]).toBe("df-2xl-6");
  });
});

describe("SCSS composed tokens and keyframes", () => {
  const scss = (inline = false) =>
    (createTheme(raw as never, { adapter: createScssAdapter({ prefix: "df", inline }) }) as unknown as { scss: string }).scss;

  it("defines shadow and transition variables, as the CSS adapter writes them", () => {
    const out = scss();
    expect(out).toContain("$df-effects-shadow-sm: 0px 1px 2px $df-colors-ink, 0px 1px 3px $df-colors-ink;");
    expect(out).toContain("$df-effects-transitions: opacity 200ms ease;");
    expect(out.indexOf("$df-colors-ink:")).toBeLessThan(out.indexOf("$df-effects-shadow-sm:"));
    const css = (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as { css: string }).css;
    expect(css).toContain("--df-effects-shadow-sm: 0px 1px 2px var(--df-colors-ink), 0px 1px 3px var(--df-colors-ink);");
  });

  it("bakes them when inline", () => {
    expect(scss(true)).toContain("box-shadow: 0px 1px 2px rgb(17, 17, 17), 0px 1px 3px rgb(17, 17, 17);");
  });

  it("writes @keyframes and uses the keyframe's name", () => {
    const out = scss();
    expect(out).toContain("@keyframes df-pulse {\n  0%, 100% {\n    background-color: $df-colors-skeleton;\n  }\n  50% {\n    opacity: 0.5;\n  }\n}");
    expect(out).toContain("animation-name: df-pulse;");
    expect(out).not.toContain("$df-animation-keyframes");
  });
});

describe("components files carry their keyframes", () => {
  it("CSS: the name, the @keyframes, and its variables in the variables file", async () => {
    const files = await emit(createCssAdapter({ prefix: "df" }), { type: "components", inline: false, variables: "variables.css" });
    expect(files["skeleton-root.css"]).toContain("animation-name: df-pulse;");
    expect(files["skeleton-root.css"]).toContain("@keyframes df-pulse {");
    expect(files["skeleton-root.css"]).not.toContain("df-spin");
    expect(files["link-root.css"]).not.toContain("@keyframes");
    expect(files["variables.css"]).toContain("--df-colors-skeleton:");
  });

  it("CSS inline: the keyframe's values baked", async () => {
    const files = await emit(createCssAdapter({ prefix: "df" }), { type: "components", inline: true });
    expect(files["skeleton-root.css"]).toMatch(/@keyframes df-pulse \{[^]*background-color: rgb\(233, 236, 239\);/);
  });

  it("SCSS: the same, with the partial defining the colours a shadow reads", async () => {
    const files = await emit(createScssAdapter({ prefix: "df" }), { type: "components", inline: false, variables: "variables.scss" });
    expect(files["skeleton-root.scss"]).toContain("animation-name: df-pulse;");
    expect(files["skeleton-root.scss"]).toContain("@keyframes df-pulse {");
    const partial = files["_variables.scss"];
    expect(partial).toContain("$df-colors-skeleton:");
    expect(partial.indexOf("$df-colors-ink:")).toBeGreaterThanOrEqual(0);
    expect(partial.indexOf("$df-colors-ink:")).toBeLessThan(partial.indexOf("$df-effects-shadow-sm:"));
  });
});
