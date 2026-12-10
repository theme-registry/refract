/**
 * §33 — `createTheme` is typed by its adapter: `theme.json` for JSON, `theme.css` for CSS, `theme.scss` for
 * SCSS, with no casts (this file type-checks under strict).
 */
import { describe, expect, expectTypeOf, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createJsonAdapter, type JsonDoc } from "@theme-registry/refract-json";

const raw = { colors: { accent: "#703acb" } };

describe("createTheme is typed by its adapter", () => {
  it("JSON: theme.json", () => {
    const theme = createTheme(raw, { adapter: createJsonAdapter() });
    expectTypeOf(theme.json).toEqualTypeOf<JsonDoc>();
    expectTypeOf(theme.jsonString).toEqualTypeOf<string>();
    expect(theme.jsonString).toContain("accent");
    // a child theme keeps it
    expect(theme.override({ colors: { accent: "#000000" } }).json).toBeDefined();
  });

  it("CSS: theme.css, getClass, varName", () => {
    const theme = createTheme(raw, { adapter: createCssAdapter({ prefix: "df" }) });
    expectTypeOf(theme.css).toEqualTypeOf<string>();
    expect(theme.css).toContain("--df-colors-accent");
    expect(theme.varName("colors.accent")).toBe("--df-colors-accent");
  });

  it("SCSS: theme.scss", () => {
    const theme = createTheme(raw, { adapter: createScssAdapter({ prefix: "df" }) });
    expectTypeOf(theme.scss).toEqualTypeOf<string>();
    expect(theme.scss).toContain("$df-colors-accent");
  });
});
