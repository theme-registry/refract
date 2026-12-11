/**
 * §35 — three rows from Diffract's coverage page on 0.1.56:
 * - a scoped child theme no longer rewrites every `motion-reduce` rule under `reducedMotion`;
 * - a build removes the files its previous build wrote into `outDir` and this one didn't, and only those;
 * - `reducedMotion: "scoped"` reaches only elements carrying one of the theme's classes.
 */
import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme, ref } from "@theme-registry/refract";
import { emitTheme, runBuild, BUILD_LIST_FILE } from "@theme-registry/refract/build";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";

const REDUCE = "@media (prefers-reduced-motion: reduce)";

const raw = {
  colors: { accent: "#703acb", ink: "#111111" },
  animation: { duration: { base: "200ms" } },
  utilities: {
    colors: { families: ["background"], include: ["accent"], states: ["motion-reduce", "motion-safe"] },
    motion: { states: ["motion-reduce", "motion-safe"] },
  },
  components: {
    recipes: {
      spinner: {
        root: {
          css: { animationDuration: "0.8s", color: ref("colors.accent") },
          states: [{ state: "motion-reduce", css: { animationDuration: "2s" } }],
        },
      },
    },
  },
};
const blue = { colors: { accent: "#0086d4" } };

type CssTheme = { css: string; override(partial: unknown, options?: unknown): CssTheme };

describe("a scoped child under reducedMotion (0.1.55 regression)", () => {
  for (const reducedMotion of [true, "scoped"] as const) {
    it(`reducedMotion: ${JSON.stringify(reducedMotion)} — writes no motion-reduce rule that matches the parent's`, () => {
      const parent = createTheme(raw, { adapter: createCssAdapter({ prefix: "df", reducedMotion }) }) as unknown as CssTheme;
      expect(parent.css).toContain("animation-duration: 2s !important;");
      const child = parent.override(blue, { scope: '[data-df-brand="blue"]' });
      expect(child.css).toContain("--df-colors-accent: rgb(0, 134, 212);");
      expect(child.css).not.toContain(REDUCE);
      expect(child.css).not.toContain("!important");
    });
  }

  it("a motion-reduce rule the child changes is still written, still `!important`", () => {
    const parent = createTheme(raw, { adapter: createCssAdapter({ prefix: "df", reducedMotion: true }) }) as unknown as CssTheme;
    const calmer = { components: { recipes: { spinner: { root: { states: [{ state: "motion-reduce", css: { animationDuration: "3s" } }] } } } } };
    const child = parent.override(calmer, { scope: '[data-df-brand="blue"]' });
    expect(child.css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s+\[data-df-brand="blue"\] \.df-components-spinner-root \{\s+animation-duration: 3s !important;/);
    // The blanket block stays with the parent's stylesheet.
    expect(child.css).not.toContain("animation-duration: 0.01ms");
  });
});

describe('reducedMotion: "scoped"', () => {
  it("reaches only elements whose class starts with the class prefix, at zero specificity", () => {
    const { css } = createTheme(raw, { adapter: createCssAdapter({ prefix: "df", reducedMotion: "scoped" }) }) as unknown as CssTheme;
    const own = ':where([class^="df-"], [class*=" df-"])';
    expect(css).toContain(`${REDUCE} {\n  ${own}, ${own}::before, ${own}::after {\n    animation-duration: 0.01ms !important;`);
    expect(css).not.toContain("*, *::before, *::after");
    // A recipe's own calmer form is still marked, so it wins inside a layer and on specificity without one.
    expect(css).toContain("animation-duration: 2s !important;");
  });

  it("follows classPrefix when it differs from the variable prefix", () => {
    const { css } = createTheme(raw, { adapter: createCssAdapter({ prefix: "df", classPrefix: "ui", reducedMotion: "scoped" }) }) as unknown as CssTheme;
    expect(css).toContain(':where([class^="ui-"], [class*=" ui-"])');
  });

  it("true keeps the blanket rule; off writes no block", () => {
    const on = (createTheme(raw, { adapter: createCssAdapter({ prefix: "df", reducedMotion: true }) }) as unknown as CssTheme).css;
    expect(on).toContain(`${REDUCE} {\n  *, *::before, *::after {`);
    const off = (createTheme(raw, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as CssTheme).css;
    expect(off).not.toContain("animation-duration: 0.01ms");
  });
});

describe("removeStale: a build removes the files its previous build wrote and this one didn't", () => {
  const split = { type: "split", file: "components.css", variables: "variables.css", utilities: "utilities.css" } as const;
  const noUtilities = { ...raw, utilities: undefined };

  const withDir = async (fn: (dir: string) => Promise<void>): Promise<void> => {
    const root = mkdtempSync(join(tmpdir(), "refract-stale-"));
    try {
      await fn(join(root, "dist"));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  it("an emptied utilities part is removed and reported", () =>
    withDir(async dir => {
      const first = await emitTheme({ raw, adapter: createCssAdapter({ prefix: "df" }), outDir: dir, emit: split, removeStale: true });
      expect(first.removed).toEqual([]);
      expect(existsSync(join(dir, "utilities.css"))).toBe(true);

      const second = await emitTheme({ raw: noUtilities, adapter: createCssAdapter({ prefix: "df" }), outDir: dir, emit: split, removeStale: true });
      expect(second.files.some(f => f.endsWith("utilities.css"))).toBe(false);
      expect(second.removed).toEqual([join(dir, "utilities.css")]);
      expect(existsSync(join(dir, "utilities.css"))).toBe(false);
      expect(existsSync(join(dir, "components.css"))).toBe(true);
      const list = JSON.parse(readFileSync(join(dir, BUILD_LIST_FILE), "utf8"));
      expect(list.css).toEqual(["components.css", "variables.css"]);
    }));

  it("never touches a file it didn't write: the user's own, another adapter's, or one outside outDir", () =>
    withDir(async dir => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "README.md"), "mine");
      await emitTheme({ raw, adapter: createScssAdapter({ prefix: "df" }), outDir: dir, emit: { ...split, file: "components.scss", variables: "variables.scss", utilities: "utilities.scss" }, removeStale: true });
      await emitTheme({ raw, adapter: createCssAdapter({ prefix: "df" }), outDir: dir, emit: split, removeStale: true });
      // A list entry reaching outside outDir is ignored.
      const outside = join(dir, "..", "outside.css");
      writeFileSync(outside, "keep");
      const list = JSON.parse(readFileSync(join(dir, BUILD_LIST_FILE), "utf8"));
      writeFileSync(join(dir, BUILD_LIST_FILE), JSON.stringify({ ...list, css: [...list.css, "../outside.css"] }));

      const again = await emitTheme({ raw: noUtilities, adapter: createCssAdapter({ prefix: "df" }), outDir: dir, emit: split, removeStale: true });
      expect(again.removed).toEqual([join(dir, "utilities.css")]);
      expect(existsSync(join(dir, "README.md"))).toBe(true);
      expect(existsSync(join(dir, "utilities.scss"))).toBe(true);
      expect(existsSync(outside)).toBe(true);
    }));

  it("off by default in emitTheme: no list file, nothing removed", () =>
    withDir(async dir => {
      await emitTheme({ raw, adapter: createCssAdapter({ prefix: "df" }), outDir: dir, emit: split });
      const result = await emitTheme({ raw: noUtilities, adapter: createCssAdapter({ prefix: "df" }), outDir: dir, emit: split });
      expect(result.removed).toEqual([]);
      expect(existsSync(join(dir, "utilities.css"))).toBe(true);
      expect(existsSync(join(dir, BUILD_LIST_FILE))).toBe(false);
    }));

  it("refract build turns it on", () =>
    withDir(async dir => {
      mkdirSync(dir, { recursive: true });
      const config = (r: unknown) => `export default { raw: ${JSON.stringify(r)}, targets: [{ adapter: (await import(${JSON.stringify(import.meta.resolve("@theme-registry/refract-css"))})).createCssAdapter({ prefix: "df" }), outDir: ${JSON.stringify(dir)}, emit: ${JSON.stringify(split)} }] };`;
      const configPath = join(dir, "..", "refract.config.mjs");
      writeFileSync(configPath, config(raw));
      await runBuild({ configPath });
      expect(existsSync(join(dir, "utilities.css"))).toBe(true);
      writeFileSync(configPath, config(noUtilities));
      const result = await runBuild({ configPath });
      expect(result.targets[0].removed).toEqual([join(dir, "utilities.css")]);
      expect(existsSync(join(dir, "utilities.css"))).toBe(false);
    }));

  it("a first build with no list removes nothing", () =>
    withDir(async dir => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "utilities.css"), "/* from an older refract */");
      const result = await emitTheme({ raw: noUtilities, adapter: createCssAdapter({ prefix: "df" }), outDir: dir, emit: split, removeStale: true });
      expect(result.removed).toEqual([]);
      expect(existsSync(join(dir, "utilities.css"))).toBe(true);
    }));
});
