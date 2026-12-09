// effects.gradient in the styled-components adapter (§27): the theme object holds the gradient as a
// string with its stop colours resolved, and again per mode when one of those colours changes.
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createStyledComponentsAdapter } from "../src";

const theme = createTheme(
  {
    colors: {
      amber: { base: "#f59f00", steps: [100] },
      blue: { base: "#1c7ed6", steps: [700] },
      surface: { base: "#ffffff", modes: [{ mode: "dark", base: "#111111" }] },
    },
    effects: {
      gradient: {
        angle: 90,
        stops: [{ color: "colors.surface" }, { color: "colors.blue.700", at: 100 }],
        variants: { glow: { type: "radial", stops: [{ color: "colors.amber.100" }, { color: "transparent" }] } },
      },
      recipes: { bg: { hero: { backgroundImage: "glow" }, page: { backgroundImage: "base" } } },
    },
  } as never,
  { adapter: createStyledComponentsAdapter() },
) as any;

const run = (recipe: unknown[]) => recipe.map(part => (typeof part === "function" ? part({ theme: theme.theme }) : part)).join("");

describe("effects.gradient in styled-components", () => {
  it("puts each gradient in the theme object with resolved colours", () => {
    expect(theme.theme.effects.gradient).toBe("linear-gradient(90deg, rgb(255, 255, 255), rgb(0, 46, 88) 100%)");
    expect(theme.theme.effects.gradientGlow).toBe("radial-gradient(rgb(255, 214, 166), transparent)");
  });

  it("composes it again in a mode where a stop colour changes, and only there", () => {
    expect(theme.theme.modes.dark.effects.gradient).toBe("linear-gradient(90deg, rgb(17, 17, 17), rgb(0, 46, 88) 100%)");
    expect(theme.theme.modes.dark.effects.gradientGlow).toBeUndefined();
  });

  it("is read by recipes, with the dark value under the scheme query", () => {
    expect(run(theme.recipes.effects.bg.hero)).toBe("background-image: radial-gradient(rgb(255, 214, 166), transparent);");
    const page = run(theme.recipes.effects.bg.page);
    expect(page).toContain("background-image: linear-gradient(90deg, rgb(255, 255, 255), rgb(0, 46, 88) 100%);");
    // The OS block sits under the root guard, so a light toggle on the root wins.
    expect(page).toMatch(/prefers-color-scheme: dark\) \{ :root:not\(\[data-theme="light"\]\) & \{ background-image: linear-gradient\(90deg, rgb\(17, 17, 17\)/);
  });
});
