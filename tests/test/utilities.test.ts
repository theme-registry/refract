/**
 * Utility classes (§28): generated in core from the raw theme's `utilities` block.
 * - one class per family and token, named `<prefix>-utilities-[<state|breakpoint>-]<family>-<token>`;
 * - cascade order: base, then states, then breakpoints by ascending `min-width`; shorthand before side;
 * - `families` / `include` / `exclude` narrow, `states` / `breakpoints` add variants, errors collected;
 * - CSS: sublayers with a `layer`, a `utilities` file in `split` / `components`, one `@media` per breakpoint;
 * - SCSS and JSON carry them, styled-components skips them; a theme without the block is unchanged.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme, RefractError } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import type { ThemeAdapter } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createJsonAdapter } from "@theme-registry/refract-json";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

const base = {
  breakpoints: { xs: 0, md: 768, lg: 1024 },
  colors: { accent: { base: "#703acb", variants: { hover: "#5a2fa8" } }, ink: "#111111" },
  layout: { spacing: { base: 16, variants: { sm: 8, lg: 24 } } },
  effects: { zIndex: { base: 0, variants: { base: 0, modal: 1300 } } },
  components: { recipes: { card: { root: { css: { padding: "4px" } } } } },
};

const build = (utilities: unknown, extra: Record<string, unknown> = {}) =>
  createTheme({ ...base, utilities } as never, { adapter: createCssAdapter({ prefix: "df", ...extra }) }) as unknown as {
    css: string;
    model: { subsystems: Record<string, { ruleSets?: Record<string, Record<string, unknown>> }> };
    classes: Record<string, Record<string, Record<string, string>>>;
    override(partial: unknown): { css: string };
  };

const classNames = (css: string): string[] => (css.match(/\.df-utilities-[\w-]+/g) ?? []).map(name => name.slice(1));

const errorOf = (fn: () => unknown): RefractError => {
  try {
    fn();
  } catch (error) {
    return error as RefractError;
  }
  throw new Error("expected an error");
};

describe("utility classes from tokens", () => {
  it("one class per token, reading its variable", () => {
    const { css } = build({ spacing: { families: ["padding"] }, colors: { families: ["background"] } });
    expect(css).toContain(".df-utilities-padding-sm {\n  padding: var(--df-layout-spacing-sm);\n}");
    expect(css).toContain(".df-utilities-background-accent-hover {\n  background-color: var(--df-colors-accent-hover);\n}");
  });

  it("a scale's own base value is `base`; an explicit `base` step wins", () => {
    const { css } = build({ spacing: { families: ["padding"] }, effects: { families: ["z"] } });
    expect(css).toContain(".df-utilities-padding-base {\n  padding: var(--df-layout-spacing);\n}");
    expect(css).toContain(".df-utilities-z-base {\n  z-index: var(--df-effects-zindex-base);\n}");
    expect(classNames(css).filter(n => n === "df-utilities-z-base")).toHaveLength(1);
  });

  it("`true` is every family and token, with no variants", () => {
    const { css } = build({ spacing: true });
    const names = classNames(css);
    for (const family of ["padding", "padding-x", "padding-y", "padding-top", "padding-left", "padding-start", "padding-end", "margin", "margin-end", "gap", "gap-x", "gap-y"]) {
      expect(names).toContain(`df-utilities-${family}-sm`);
    }
    expect(css).toContain("padding-inline-start: var(--df-layout-spacing-sm);");
    const utilities = css.slice(css.indexOf(".df-utilities-"));
    expect(utilities).not.toContain("@media");
    expect(utilities).not.toContain(":hover");
  });

  it("`families`, `include` and `exclude` narrow", () => {
    const names = classNames(build({ colors: { families: ["text"], include: ["accent"], exclude: ["accent.hover"] } }).css);
    expect(names.filter(n => n.startsWith("df-utilities-text-"))).toEqual(
      ["df-utilities-text-accent", "df-utilities-text-accent-light", "df-utilities-text-accent-lighter", "df-utilities-text-accent-dark", "df-utilities-text-accent-darker"],
    );
    expect(names.some(n => n.startsWith("df-utilities-background-"))).toBe(false);
  });

  it("keywords: `layout` is keywords only; `sizing` adds them with `keywords: true`", () => {
    const { css } = build({ layout: { families: ["display", "items"] }, sizing: { families: ["w"], keywords: true } });
    expect(css).toContain(".df-utilities-display-hidden {\n  display: none;\n}");
    expect(css).toContain(".df-utilities-items-start {\n  align-items: flex-start;\n}");
    expect(css).toContain(".df-utilities-w-1-2 {\n  width: 50%;\n}");
    expect(css).toContain(".df-utilities-w-sm {\n  width: var(--df-layout-spacing-sm);\n}");
    expect(classNames(build({ sizing: { families: ["w"] } }).css)).not.toContain("df-utilities-w-full");
  });

  it("states and breakpoints: own classes, base first, then states, then breakpoints by width", () => {
    const { css } = build({
      spacing: { families: ["padding", "padding-x"], breakpoints: ["padding"] },
      colors: { families: ["background"], include: ["accent"], states: ["focus-visible", "hover"] },
    });
    expect(css).toContain(".df-utilities-hover-background-accent:hover {");
    expect(css).toContain(".df-utilities-focus-visible-background-accent:focus-visible {");
    expect(css).toContain("@media (min-width: 768px) {\n  .df-utilities-md-padding-base {");
    expect(css).not.toContain("xs-padding");
    expect(css).not.toContain("md-padding-x");

    const at = (name: string) => css.indexOf(`.${name} `) >= 0 ? css.indexOf(`.${name} `) : css.indexOf(`.${name}:`);
    const order = ["df-utilities-padding-sm", "df-utilities-padding-x-sm", "df-utilities-background-accent", "df-utilities-hover-background-accent", "df-utilities-focus-visible-background-accent", "df-utilities-md-padding-sm", "df-utilities-lg-padding-sm"].map(at);
    expect(order.every(i => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("one @media block per breakpoint", () => {
    const { css } = build({ spacing: { families: ["padding"], breakpoints: true } });
    const utilities = css.slice(css.indexOf(".df-utilities-"));
    expect(utilities.match(/@media/g)).toHaveLength(2);
  });

  it("categories follow the catalogue order, whatever order the theme wrote", () => {
    const css = build({ colors: { families: ["background"] }, spacing: { families: ["padding"] } }).css;
    expect(css.indexOf(".df-utilities-padding-")).toBeLessThan(css.indexOf(".df-utilities-background-"));
  });

  it("a child theme's new token gets its classes", () => {
    const child = build({ spacing: { families: ["padding"] } }).override({ layout: { spacing: { variants: { xl: 32 } } } });
    expect(child.css).toContain(".df-utilities-padding-xl {\n  padding: var(--df-layout-spacing-xl);\n}");
  });

  it("theme.classes lists them", () => {
    expect(build({ spacing: { families: ["padding"] } }).classes.utilities.padding.sm).toBe("df-utilities-padding-sm");
  });

  it("a theme without `utilities` is unchanged", () => {
    const without = createTheme(base as never, { adapter: createCssAdapter({ prefix: "df", layer: "diffract" }) }) as unknown as { css: string; model: { subsystems: Record<string, unknown> } };
    expect(without.model.subsystems.utilities).toBeUndefined();
    expect(without.css.startsWith("@layer diffract {")).toBe(true);
  });
});

describe("per-family lists, inset and keyword families", () => {
  it("`families` as a map: each family narrows its own tokens", () => {
    const { css } = build({ colors: { families: { background: true, text: { include: ["ink"] }, border: false } } });
    const names = classNames(css);
    expect(names).toEqual(expect.arrayContaining(["df-utilities-background-accent", "df-utilities-background-ink", "df-utilities-text-ink"]));
    expect(names).not.toContain("df-utilities-text-accent");
    expect(names.some(n => n.startsWith("df-utilities-border-"))).toBe(false);
  });

  it("a family's list narrows after the category's, and works on keywords", () => {
    const names = classNames(build({ colors: { exclude: ["accent.hover"], families: { background: { exclude: ["ink"] } } } }).css);
    expect(names).toContain("df-utilities-background-accent");
    expect(names).not.toContain("df-utilities-background-accent-hover"); // the category's exclude
    expect(names).not.toContain("df-utilities-background-ink"); // the family's exclude
    expect(classNames(build({ layout: { families: { display: { include: ["flex", "hidden"] } } } }).css)).toEqual([
      "df-utilities-display-flex",
      "df-utilities-display-hidden",
    ]);
  });

  it("inset families read spacing; `keywords: true` adds `auto` to margins and insets", () => {
    const { css } = build({ spacing: { families: ["inset-x", "top", "inset-start", "margin-x"], keywords: true } });
    expect(css).toContain(".df-utilities-inset-x-sm {\n  inset-inline: var(--df-layout-spacing-sm);\n}");
    expect(css).toContain(".df-utilities-top-lg {\n  top: var(--df-layout-spacing-lg);\n}");
    expect(css).toContain(".df-utilities-inset-start-sm {\n  inset-inline-start: var(--df-layout-spacing-sm);\n}");
    expect(css).toContain(".df-utilities-margin-x-auto {\n  margin-inline: auto;\n}");
    expect(css).toContain(".df-utilities-top-auto {\n  top: auto;\n}");
    expect(classNames(build({ spacing: { families: ["margin"] } }).css)).not.toContain("df-utilities-margin-auto");
  });

  it("typography keywords are opt-in; `interaction` is keywords only", () => {
    const { css } = build({ typography: { families: ["text-transform", "white-space"], keywords: true }, layout: { families: ["visibility", "object-fit"] }, interaction: true });
    expect(css).toContain(".df-utilities-text-transform-uppercase {\n  text-transform: uppercase;\n}");
    expect(css).toContain(".df-utilities-white-space-nowrap {\n  white-space: nowrap;\n}");
    expect(css).toContain(".df-utilities-visibility-invisible {\n  visibility: hidden;\n}");
    expect(css).toContain(".df-utilities-object-fit-cover {\n  object-fit: cover;\n}");
    expect(css).toContain(".df-utilities-cursor-pointer {\n  cursor: pointer;\n}");
    expect(css).toContain(".df-utilities-user-select-none {\n  user-select: none;\n}");
    expect(classNames(build({ typography: true }).css).some(n => n.includes("text-transform"))).toBe(false);
  });

  it("a family map's mistakes are listed", () => {
    const error = errorOf(() => build({ colors: { families: { text: { include: ["nope"], only: [] }, bg: true } }, layout: { families: { display: { include: ["flexx"] } } } }));
    expect(error.message).toContain("utilities.colors.families.text.only: unknown option (known: include, exclude, states, breakpoints, containers)");
    expect(error.message).toContain("utilities.colors.families.text: 'nope' isn't a token or keyword of this family");
    expect(error.message).toContain("utilities.colors.families: unknown family 'bg'");
    expect(error.message).toContain("utilities.layout.families.display: 'flexx' isn't a token or keyword of this family");
  });
});

describe("blur and motion", () => {
  const motion = {
    ...base,
    effects: { ...base.effects, blur: { base: 8, variants: { sm: 4 } }, transitions: { base: { property: "opacity", duration: 150, timingFunction: "ease" }, variants: { slow: { property: "all", duration: 400 } } } },
    animation: { duration: { base: 200, variants: { fast: 100 } }, easing: { base: "ease-out", variants: { in: "ease-in" } }, delay: { base: 0, variants: { short: 50 } } },
  };
  const themeOf = (utilities: unknown, adapter: ThemeAdapter = createCssAdapter({ prefix: "df" })) =>
    createTheme({ ...motion, utilities } as never, { adapter }) as unknown as { css: string; scss: string; json: { ruleSets: Record<string, unknown> } };

  it("blur and backdrop-blur wrap the token in blur()", () => {
    const { css } = themeOf({ effects: { families: ["blur", "backdrop-blur"] } });
    expect(css).toContain(".df-utilities-blur-sm {\n  filter: blur(var(--df-effects-blur-sm));\n}");
    expect(css).toContain(".df-utilities-backdrop-blur-base {\n  backdrop-filter: blur(var(--df-effects-blur));\n}");
    expect(themeOf({ effects: { families: ["blur"] } }, createScssAdapter({ prefix: "df" })).scss).toContain(".df-utilities-blur-sm {\n  filter: blur($df-effects-blur-sm);\n}");
  });

  it("motion: transition, duration, ease and delay; `none` with keywords", () => {
    const { css } = themeOf({ motion: true });
    expect(css).toContain(".df-utilities-transition-slow {\n  transition: var(--df-effects-transitions-slow);\n}");
    expect(css).toContain(".df-utilities-duration-fast {\n  transition-duration: var(--df-animation-duration-fast);\n}");
    expect(css).toContain(".df-utilities-ease-in {\n  transition-timing-function: var(--df-animation-easing-in);\n}");
    expect(css).toContain(".df-utilities-delay-short {\n  transition-delay: var(--df-animation-delay-short);\n}");
    expect(css).not.toContain("df-utilities-transition-none");
    expect(themeOf({ motion: { families: ["transition"], keywords: true } }).css).toContain(".df-utilities-transition-none {\n  transition: none;\n}");
  });

  it("reducedMotion still neutralises them", () => {
    const { css } = themeOf({ motion: { families: ["duration"] } }, createCssAdapter({ prefix: "df", reducedMotion: true }));
    expect(css.indexOf("@media (prefers-reduced-motion: reduce)")).toBeGreaterThan(css.indexOf(".df-utilities-duration-fast"));
  });
});

describe("the `utilities` block is checked", () => {
  it("lists every problem at once", () => {
    const error = errorOf(() =>
      build({
        spacingg: true,
        colors: { states: ["hovr"], include: ["acent"], famlies: [] },
        spacing: { families: ["padd"], breakpoints: ["gap"] },
      }),
    );
    expect(error.code).toBe("REFRACT_E_UTILITIES");
    expect(error.message).toContain("utilities.spacingg: unknown category (known: spacing, colors, typography, borders, effects, motion, sizing, aspect, layout, interaction)");
    expect(error.message).toContain("utilities.colors.famlies: unknown option");
    expect(error.message).toContain("utilities.colors.states: unknown state 'hovr'");
    expect(error.message).toContain("utilities.colors: 'acent' isn't a token under colors");
    expect(error.message).toContain("utilities.spacing.families: unknown family 'padd'");
    expect(error.message).toContain("utilities.spacing.breakpoints: 'gap' isn't a family of this category");
  });
});

const emit = async (adapter: ThemeAdapter, plan: Record<string, unknown>, utilities: unknown = { spacing: { families: ["padding"], breakpoints: ["padding"] } }) => {
  const outDir = mkdtempSync(join(tmpdir(), "utilities-"));
  try {
    const { files } = await emitTheme({ raw: { ...base, utilities } as never, outDir, adapter, emit: plan as never });
    return Object.fromEntries(files.map(f => [f.slice(outDir.length + 1), readFileSync(f, "utf8")]));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
};

describe("CSS files and layers", () => {
  it("with a layer: the theme in <layer>.components, utilities in <layer>.utilities", () => {
    const { css } = build({ spacing: { families: ["padding"] } }, { layer: "diffract" });
    expect(css.startsWith("@layer diffract.components, diffract.utilities;\n\n@layer diffract.components {\n")).toBe(true);
    expect(css).toContain("}\n\n@layer diffract.utilities {\n  .df-utilities-padding-base {");
  });

  it("split: `utilities` names their own file; without it they end the styles file", async () => {
    const own = await emit(createCssAdapter({ prefix: "df", layer: "diffract" }), { type: "split", file: "components.css", variables: "variables.css", utilities: "utilities.css" });
    expect(own["utilities.css"]).toMatch(/^@layer diffract\.components, diffract\.utilities;\n\n@layer diffract\.utilities \{\n  \.df-utilities-padding-base/);
    expect(own["components.css"]).toContain("@layer diffract.components {");
    expect(own["components.css"]).not.toContain("df-utilities");
    expect(own["variables.css"]).toContain("--df-layout-spacing-sm: 8px;");

    const joined = await emit(createCssAdapter({ prefix: "df" }), { type: "split", file: "styles.css", variables: "variables.css" });
    expect(Object.keys(joined).sort()).toEqual(["styles.css", "variables.css"]);
    expect(joined["styles.css"].indexOf("df-components-card-root")).toBeLessThan(joined["styles.css"].indexOf("df-utilities-padding-base"));
  });

  it("subsystem: a utilities.css of its own", async () => {
    const files = await emit(createCssAdapter({ prefix: "df", layer: "diffract" }), { type: "subsystem" });
    expect(files["utilities.css"]).toContain("@layer diffract.utilities {");
    expect(files["components.css"]).toContain("@layer diffract.components {");
  });

  it("components: the utilities file, baked inline or with its variables in the variables file", async () => {
    const inline = await emit(createCssAdapter({ prefix: "df" }), { type: "components", utilities: "utilities.css" });
    expect(inline["utilities.css"]).toContain(".df-utilities-padding-sm {\n  padding: 8px;\n}");
    expect(inline["utilities.css"]).toContain("@media (min-width: 768px) {");

    const vars = await emit(createCssAdapter({ prefix: "df" }), { type: "components", inline: false, utilities: "utilities.css" });
    expect(vars["utilities.css"]).toContain("padding: var(--df-layout-spacing-sm);");
    expect(vars["variables.css"]).toContain("--df-layout-spacing-sm: 8px;");

    const none = await emit(createCssAdapter({ prefix: "df" }), { type: "components" });
    expect(Object.keys(none).some(f => f.includes("utilities"))).toBe(false);
  });
});

describe("other formats", () => {
  const utilities = { spacing: { families: ["padding"], breakpoints: ["padding"] } };

  it("SCSS writes the classes", () => {
    const scss = (createTheme({ ...base, utilities } as never, { adapter: createScssAdapter({ prefix: "df" }) }) as unknown as { scss: string }).scss;
    expect(scss).toContain(".df-utilities-padding-sm {\n  padding: $df-layout-spacing-sm;\n}");
    expect(scss).toContain(".df-utilities-md-padding-sm {\n  @media (min-width: 768px) {");
  });

  it("JSON lists them as rule-sets", () => {
    const json = JSON.parse((createTheme({ ...base, utilities } as never, { adapter: createJsonAdapter() }) as unknown as { jsonString: string }).jsonString);
    expect(json.ruleSets["utilities.padding.sm"]).toMatchObject({ kind: "utility", declarations: { padding: { ref: "layout.spacing.sm" } } });
  });

  it("styled-components skips them", () => {
    const sc = createTheme({ ...base, utilities } as never, { adapter: createStyledComponentsAdapter() }) as unknown as { recipes: Record<string, unknown> };
    expect(sc.recipes.utilities).toBeUndefined();
  });
});
