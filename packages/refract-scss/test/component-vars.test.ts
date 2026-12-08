// Component-local variables and composite values in SCSS. Sass doesn't evaluate a `$var` in a custom
// property, so it must be interpolated there.
import { describe, it, expect } from "vitest";
import { createTheme, join, local, ref } from "@theme-registry/refract";
import { createScssAdapter } from "../src";

const scss = (item: Record<string, unknown>) =>
  (createTheme({ colors: { accent: { base: "#e64980" } }, borders: { width: { base: "1px" } }, components: { recipes: { checkbox: { mark: item } } } } as never, {
    adapter: createScssAdapter({ prefix: "df" }),
  }) as unknown as { scss: string }).scss;

describe("scss adapter: component vars", () => {
  it("interpolates tokens in custom properties, authored or from vars", () => {
    const out = scss({ vars: { on: ref("colors.accent") }, css: { "--raw": ref("colors.accent"), color: local("on"), background: ref("colors.accent") } });
    expect(out).toContain("--df-components-checkbox-on: #{$df-colors-accent};");
    expect(out).toContain("--raw: #{$df-colors-accent};");
    expect(out).toContain("color: var(--df-components-checkbox-on);");
    expect(out).toContain("background: $df-colors-accent;");
  });

  it("interpolates tokens inside join()", () => {
    expect(scss({ css: { margin: join("calc(-1 * ", ref("borders.width"), ")") } })).toContain("margin: calc(-1 * #{$df-borders-width});");
    expect(scss({ vars: { gap: join("calc(-1 * ", ref("borders.width"), ")") } })).toContain("--df-components-checkbox-gap: calc(-1 * #{$df-borders-width});");
  });
});
