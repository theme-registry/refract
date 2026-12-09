// Shadow, transition and keyframe refs in the styled-components adapter: composed theme values (with a
// dark value when a colour changes), and `@keyframes` in the GlobalStyle, named as the CSS adapter names them.
import { describe, it, expect } from "vitest";
import { createTheme, ref } from "@theme-registry/refract";
import { createStyledComponentsAdapter } from "../src";

const raw = {
  colors: {
    ink: { base: "#111111", modes: [{ mode: "dark", base: "#eeeeee" }] },
    ring: "#4dabf7",
    skeleton: { base: "#e9ecef", modes: [{ mode: "dark", base: "#343a40" }] },
  },
  effects: {
    shadow: { offsetY: 4, blur: 8, color: "colors.ink", variants: { focus: [{ spread: 2, color: "colors.ring" }] } },
    transitions: { property: "opacity", duration: 200, timingFunction: "ease", delay: 50 },
  },
  animation: { keyframes: { pulse: { "0%, 100%": { "background-color": { ref: "colors.skeleton" } }, "50%": { opacity: 0.5 } } } },
  components: {
    recipes: {
      card: { root: { css: { boxShadow: ref("effects.shadow"), transition: ref("effects.transitions") }, states: [{ state: "focus-visible", css: { boxShadow: ref("effects.shadow.focus") } }] } },
      skeleton: { root: { css: { animationName: ref("animation.keyframes.pulse") } } },
    },
  },
};

const build = () => createTheme(raw as never, { adapter: createStyledComponentsAdapter({ prefix: "t", scheme: "both" }) }) as any;

const renderLive = (rs: unknown, theme: unknown): string =>
  (rs as unknown[])
    .flat(Infinity)
    .map(x => (typeof x === "function" ? (x as (p: unknown) => unknown)({ theme }) : x))
    .map(x => (Array.isArray(x) ? renderLive(x, theme) : x))
    .filter(x => typeof x === "string")
    .join("");

const emitted = (): string => {
  const adapter = createStyledComponentsAdapter({ prefix: "t", scheme: "both" });
  const theme = createTheme(raw as never, { adapter }) as any;
  return adapter.bind(theme.model, { media: {} as never, resolve: theme.resolveToken }).emit({ type: "single" } as never).files["theme.ts"];
};

describe("styled-components shadows and transitions", () => {
  it("are composed strings on the theme object, the CSS adapter's text", () => {
    const { theme } = build();
    expect(theme.effects.shadow).toBe("0px 4px 8px rgb(17, 17, 17)");
    expect(theme.effects.shadowFocus).toBe("0px 0px 0px 2px rgb(77, 171, 247)");
    expect(theme.effects.transitions).toBe("opacity 200ms ease 50ms");
  });

  it("get a dark value when one of their colours changes", () => {
    const { theme } = build();
    expect(theme.modes.dark.effects.shadow).toBe("0px 4px 8px rgb(238, 238, 238)");
    expect(theme.modes.dark.effects.shadowFocus).toBeUndefined();
  });

  it("are written by recipes, states and dark blocks included", () => {
    const t = build();
    const out = renderLive(t.recipes.components.card.root, t.theme);
    expect(out).toContain("box-shadow: 0px 4px 8px rgb(17, 17, 17);");
    expect(out).toContain("transition: opacity 200ms ease 50ms;");
    expect(out).toMatch(/&:focus-visible \{\s*box-shadow: 0px 0px 0px 2px rgb\(77, 171, 247\);/);
    expect(out).toMatch(/\[data-theme="dark"\] & \{\s*box-shadow: 0px 4px 8px rgb\(238, 238, 238\);/);
  });
});

describe("styled-components keyframes", () => {
  it("a recipe writes the keyframe's name", () => {
    const t = build();
    expect(renderLive(t.recipes.components.skeleton.root, t.theme)).toContain("animation-name: t-pulse;");
  });

  it("the GlobalStyle holds the @keyframes, its moded colour read through a variable", () => {
    const out = emitted();
    expect(out).toContain('export const GlobalStyle = createGlobalStyle`');
    expect(out).toContain("@keyframes t-pulse {\n  0%, 100% {\n    background-color: var(--t-colors-skeleton, rgb(233, 236, 239));\n  }\n  50% {\n    opacity: 0.5;\n  }\n}");
    expect(out).toMatch(/:root\[data-theme="dark"\], \[data-theme="dark"\] \{\n  --t-colors-skeleton: rgb\(52, 58, 64\);/);
    expect(build().GlobalStyle).toBeDefined();
  });
});
