/**
 * §33 — a recipe's `motion-reduce` state (its calmer form, inside `@media (prefers-reduced-motion: reduce)`)
 * and the CSS adapter's `minify`.
 */
import { describe, expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";
import { createJsonAdapter } from "@theme-registry/refract-json";

const raw = {
  colors: { accent: "#703acb" },
  components: {
    recipes: {
      spinner: {
        root: {
          css: { animationDuration: "0.8s", color: "red" },
          states: [
            { state: "motion-reduce", css: { animationDuration: "2s" } },
            { state: "hover", css: { color: "blue" } },
          ],
        },
      },
    },
  },
};

const REDUCE = "@media (prefers-reduced-motion: reduce)";

describe("a recipe's motion-reduce state", () => {
  it("CSS: inside the media query, after the element's states", () => {
    const { css } = createTheme(raw, { adapter: createCssAdapter({ prefix: "df" }) });
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s+\.df-components-spinner-root \{\s+animation-duration: 2s;/);
    expect(css.indexOf(".df-components-spinner-root:hover")).toBeLessThan(css.indexOf(REDUCE));
  });

  it("CSS: `!important` next to the blanket reducedMotion rule, so the calmer form wins", () => {
    const { css } = createTheme(raw, { adapter: createCssAdapter({ prefix: "df", reducedMotion: true }) });
    expect(css).toContain("animation-duration: 2s !important;");
    expect(css).toContain("animation-duration: 0.01ms !important;");
  });

  it("CSS components emit: the media query kept", () => {
    const adapter = createCssAdapter({ prefix: "df" });
    const theme = createTheme(raw, { adapter });
    const bound = adapter.bind(theme.model, { media: theme.media } as never);
    for (const inline of [true, false]) {
      const out = bound.emit!({ type: "components", inline, filename: () => "spinner.css", variables: "variables.css" } as never);
      expect(out.files["spinner.css"]).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s+\.df-components-spinner-root \{\s+animation-duration: 2s;/);
    }
  });

  it("SCSS and styled-components: a nested media query", () => {
    const { scss } = createTheme(raw, { adapter: createScssAdapter({ prefix: "df" }) });
    expect(scss).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s+animation-duration: 2s;/);
    const adapter = createStyledComponentsAdapter({ prefix: "df" });
    const theme = createTheme(raw, { adapter });
    const out = adapter.bind(theme.model, { media: theme.media } as never).emit!({ type: "single", file: "theme.ts" } as never);
    expect(Object.values(out.files).join("\n")).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s+animation-duration: 2s;/);
  });

  it("JSON: the condition on the override", () => {
    const { jsonString } = createTheme(raw, { adapter: createJsonAdapter() });
    expect(jsonString).toContain('"env": "motion-reduce"');
  });

  it("an unknown state still fails", () => {
    const bad = { ...raw, components: { recipes: { spinner: { root: { css: {}, states: [{ state: "motion-reduced", css: {} }] } } } } };
    expect(() => createTheme(bad, { adapter: createCssAdapter() })).toThrow(/unknown state "motion-reduced"/);
  });
});

describe("minify", () => {
  const theme = (minify: boolean) =>
    createTheme({ ...raw, utilities: { colors: { families: ["background"], states: ["hover"] } } }, {
      adapter: createCssAdapter({ prefix: "df", minify, layer: "df" }),
    });

  it("no whitespace or comments; values as written", () => {
    const css = theme(true).css;
    expect(css).not.toMatch(/\n/);
    expect(css).toContain(".df-components-spinner-root{animation-duration:0.8s;color:red}");
    expect(css).toContain("@media (prefers-reduced-motion:reduce){.df-components-spinner-root{animation-duration:2s}}");
    expect(css).toContain("@layer df.components, df.utilities;");
  });

  it("the same rules as the readable output", () => {
    const strip = (s: string) => s.replace(/\s+/g, "");
    expect(strip(theme(true).css)).toBe(strip(theme(false).css).replace(/;}/g, "}"));
  });

  it("every emitted CSS file", () => {
    const adapter = createCssAdapter({ prefix: "df", minify: true });
    const t = createTheme(raw, { adapter });
    const out = adapter.bind(t.model, { media: t.media } as never).emit!({ type: "split", file: "styles.css", variables: "variables.css" } as never);
    for (const text of Object.values(out.files)) expect(text).not.toMatch(/\n/);
  });
});
