// effects.gradient in the CSS adapter (§27): each gradient is a `:root` variable whose stops are the
// colour variables, so it follows the palette and every mode the colours have.
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "../src";

const colors = {
  amber: { base: "#f59f00", steps: [100, 300] },
  blue: { base: "#1c7ed6", steps: [700] },
  surface: { base: "#ffffff", modes: [{ mode: "dark", base: "#111111" }] },
};
const ramp = [{ color: "colors.amber.100", at: 0 }, { color: "colors.blue.700", at: 100 }];
const css = (effects: Record<string, unknown>) =>
  createTheme({ breakpoints: { md: 768 }, colors, effects } as never, { adapter: createCssAdapter({ prefix: "t" }) }).css;

describe("effects.gradient in CSS", () => {
  it("writes each type with its geometry, stop colours as variables", () => {
    const out = css({
      gradient: {
        angle: 90,
        stops: ramp,
        variants: {
          glow: { type: "radial", shape: "circle", position: [30, 20] },
          soft: { type: "radial" },
          wheel: { type: "conic", angle: 45, stops: [{ color: "colors.amber.300" }, { color: "colors.blue.700" }, { color: "colors.amber.300" }] },
          spin: { type: "conic", position: [50, 0] },
        },
      },
    });
    expect(out).toContain("--t-effects-gradient: linear-gradient(90deg, var(--t-colors-amber-100) 0%, var(--t-colors-blue-700) 100%);");
    expect(out).toContain("--t-effects-gradient-glow: radial-gradient(circle at 30% 20%, var(--t-colors-amber-100) 0%, var(--t-colors-blue-700) 100%);");
    expect(out).toContain("--t-effects-gradient-soft: radial-gradient(var(--t-colors-amber-100) 0%, var(--t-colors-blue-700) 100%);");
    expect(out).toContain("--t-effects-gradient-wheel: conic-gradient(from 45deg, var(--t-colors-amber-300), var(--t-colors-blue-700), var(--t-colors-amber-300));");
    expect(out).toContain("--t-effects-gradient-spin: conic-gradient(at 50% 0%, var(--t-colors-amber-100) 0%, var(--t-colors-blue-700) 100%);");
  });

  it("keeps transparent, and writes layers comma-separated, first on top", () => {
    const out = css({
      gradient: {
        variants: {
          fade: { stops: [{ color: "colors.surface" }, { color: "transparent" }] },
          layered: [{ type: "radial", stops: [{ color: "colors.surface" }, { color: "transparent" }] }, { stops: ramp }],
        },
      },
    });
    expect(out).toContain("--t-effects-gradient: none;");
    expect(out).toContain("--t-effects-gradient-fade: linear-gradient(180deg, var(--t-colors-surface), transparent);");
    expect(out).toContain(
      "--t-effects-gradient-layered: radial-gradient(var(--t-colors-surface), transparent), linear-gradient(180deg, var(--t-colors-amber-100) 0%, var(--t-colors-blue-700) 100%);",
    );
  });

  it("writes a responsive entry as a breakpoint override of the variable", () => {
    const out = css({ gradient: { angle: 90, stops: ramp, responsive: [{ breakpoint: "md", angle: 135 }] } });
    expect(out).toMatch(/@media[^{]*768px[^{]*\{\s*:root \{\s*--t-effects-gradient: linear-gradient\(135deg,/);
  });

  it("is used from an effects recipe and from a component's css", () => {
    const out = createTheme(
      {
        colors,
        effects: { gradient: { stops: ramp, variants: { glow: { type: "radial" } } }, recipes: { bg: { hero: { backgroundImage: "glow" } } } },
        components: { recipes: { card: { root: { css: { backgroundImage: { ref: "effects.gradient" } } } } } },
      } as never,
      { adapter: createCssAdapter({ prefix: "t" }) },
    ).css;
    expect(out).toContain(".t-effects-bg-hero {\n  background-image: var(--t-effects-gradient-glow);");
    expect(out).toContain(".t-components-card-root {\n  background-image: var(--t-effects-gradient);");
  });

  it("follows dark mode through its colour variables: no dark value of its own, re-declared for islands", () => {
    const out = css({ gradient: { stops: [{ color: "colors.surface" }, { color: "colors.blue.700" }] } });
    expect(out).toContain("--t-colors-surface: rgb(17, 17, 17);");
    // One definition; the theme blocks repeat it unchanged so it recomputes inside a theme island.
    const values = new Set(out.match(/--t-effects-gradient: [^;]+;/g));
    expect(values.size).toBe(1);
    expect(out).toMatch(/\[data-theme="dark"\] \{[^}]*--t-effects-gradient: linear-gradient\(/);
  });
});
