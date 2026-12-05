// effects.gradient in the SCSS adapter (§27): a `$variable` whose stops are the colour `$variables`;
// inline mode bakes the colour values in.
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createScssAdapter } from "../src";

const raw = {
  colors: { amber: { base: "#f59f00", steps: [100] }, blue: { base: "#1c7ed6", steps: [700] } },
  effects: {
    gradient: {
      angle: 90,
      stops: [{ color: "colors.amber.100" }, { color: "colors.blue.700", at: 100 }],
      variants: { glow: { type: "radial", shape: "circle", stops: [{ color: "colors.amber.100" }, { color: "transparent" }] } },
    },
    recipes: { bg: { hero: { backgroundImage: "glow" } } },
  },
};
const scss = (options: Record<string, unknown> = {}) =>
  (createTheme(raw as never, { adapter: createScssAdapter({ prefix: "t", ...options }) }) as unknown as { scss: string }).scss;

describe("effects.gradient in SCSS", () => {
  it("defines a $variable per gradient, after the colours it reads", () => {
    const out = scss();
    expect(out).toContain("$t-effects-gradient: linear-gradient(90deg, $t-colors-amber-100, $t-colors-blue-700 100%);");
    expect(out).toContain("$t-effects-gradient-glow: radial-gradient(circle, $t-colors-amber-100, transparent);");
    expect(out.indexOf("$t-colors-amber-100:")).toBeLessThan(out.indexOf("$t-effects-gradient:"));
    expect(out).toContain("background-image: $t-effects-gradient-glow;");
  });

  it("bakes the colours in when inline", () => {
    expect(scss({ inline: true })).toContain("background-image: radial-gradient(circle, rgb(255, 214, 166), transparent);");
  });
});
