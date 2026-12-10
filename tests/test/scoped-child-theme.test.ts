/**
 * §30 — scoped child theme (ADR 0005).
 *
 * `theme.override(partial, { scope })`, or a config's `scope` next to `parent`, writes the child under a
 * selector. A string writes a delta: the variables that differ from the parent, every variable that reads
 * them, and the changed rules. `{ selector, isolate: true }` writes the whole child. Mode blocks are
 * written in every nesting order; a block anchored at the root keeps its anchor in `:where()`.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme, ref, RefractError } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { createCssAdapter, scopeRuleSelector, scopeVariableSelector } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

const raw = {
  modes: { theme: ["dark", "light"], palette: ["standard", "pastel"] },
  colors: {
    accent: { base: "#8d5bed", modes: [{ mode: "palette.pastel", modifiers: [{ lighten: 20 }] }] },
    ink: "#111111",
    fill: { base: { ref: "colors.accent" }, modes: [{ mode: "dark", base: "#222222" }] },
  },
  effects: { shadow: { base: { offsetX: 0, offsetY: 0, blur: 0, spread: 0, color: "colors.ink" }, variants: { focus: { offsetX: 0, offsetY: 0, blur: 0, spread: 3, color: "colors.accent" } } } },
  globals: { elements: { body: { color: ref("colors.ink") } } },
  components: {
    recipes: {
      button: {
        solid: {
          css: { background: ref("colors.fill"), padding: "4px" },
          states: [{ state: "focus-visible", css: { boxShadow: ref("effects.shadow.focus") } }],
        },
        ghost: { css: { color: ref("colors.ink") } },
      },
    },
  },
};
const blue = { colors: { accent: { base: "#0086d4" } } };
const S = '[data-df-brand="blue"]';

type CssTheme = { css: string; override(partial: unknown, options?: unknown): CssTheme };
const cssTheme = (options: Record<string, unknown> = {}): CssTheme =>
  createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df", ...options }) }) as unknown as CssTheme;

/** The declarations of the block whose selector list is exactly `selector`. */
const block = (css: string, selector: string): string | undefined => {
  const at = css.indexOf(`${selector} {\n`);
  if (at < 0) return undefined;
  return css.slice(at + selector.length + 3, css.indexOf("}", at));
};

describe("selector mapping (ADR 0005)", () => {
  it("variables: :root → S; a mode around, inside and on the scope; a root anchor in :where()", () => {
    expect(scopeVariableSelector(":root", ".b")).toBe(".b");
    expect(scopeVariableSelector('[data-theme="dark"]', ".b")).toBe(':where([data-theme="dark"]) .b, .b [data-theme="dark"], .b[data-theme="dark"]');
    expect(scopeVariableSelector(':root:not([data-theme="light"])', ".b")).toBe(':where(:root:not([data-theme="light"])) .b');
    expect(scopeVariableSelector(':root[data-theme="dark"], [data-theme="dark"]', ".b"))
      .toBe(':where(:root[data-theme="dark"]) .b, :where([data-theme="dark"]) .b, .b [data-theme="dark"], .b[data-theme="dark"]');
    // A combination: both around, both inside, or the first around and the second on the scope.
    expect(scopeVariableSelector('[data-a="x"] [data-b="y"]', ".b"))
      .toBe(':where([data-a="x"] [data-b="y"]) .b, .b [data-a="x"] [data-b="y"], :where([data-a="x"]) .b[data-b="y"]');
  });

  it("rules: S first; a root anchor stays first", () => {
    expect(scopeRuleSelector(".df-x, .df-x:hover", ".b")).toBe(".b .df-x, .b .df-x:hover");
    expect(scopeRuleSelector(':root:not([data-theme="light"]) .df-x', ".b")).toBe(':root:not([data-theme="light"]) .b .df-x');
  });
});

describe("CSS delta", () => {
  const parent = cssTheme();
  const child = parent.override(blue, { scope: S });

  it("the changed variables and every variable that reads them, under the scope", () => {
    const base = block(child.css, S)!;
    expect(base).toContain("--df-colors-accent: rgb(0, 134, 212);");
    expect(base).toContain("--df-colors-fill: var(--df-colors-accent);"); // a dependent, declared again
    expect(base).not.toContain("--df-colors-ink:"); // unchanged and reads nothing that changed
    expect(child.css).not.toMatch(/(^|\n)\s*:root \{/);
  });

  it("a mode's derived value re-derives from the child's seed, in every nesting order", () => {
    const pastel = block(child.css, `:where([data-palette="pastel"]) ${S}, ${S} [data-palette="pastel"], ${S}[data-palette="pastel"]`);
    expect(pastel).toContain("--df-colors-accent: rgb(128, 197, 255);");
  });

  it("OS dark keeps its root anchor in :where(), so an explicit light mode still wins", () => {
    expect(child.css).toContain(`@media (prefers-color-scheme: dark) {\n  :where(:root:not([data-theme="light"])) ${S} {`);
    expect(child.css).toContain(`:where([data-theme="light"]) ${S}, ${S} [data-theme="light"], ${S}[data-theme="light"]`);
    // The OS block comes right after the base block, before any explicit mode around the scope.
    expect(child.css.indexOf("prefers-color-scheme")).toBeLessThan(child.css.indexOf(`:where([data-theme="light"])`));
  });

  it("only the rules that differ are written, under the scope", () => {
    const changed = parent.override({ ...blue, components: { recipes: { button: { solid: { css: { padding: "6px" } } } } } }, { scope: S });
    expect(changed.css).toContain(`${S} .df-components-button-solid {\n  background: var(--df-colors-fill);\n  padding: 6px;\n}`);
    expect(changed.css).not.toContain("df-components-button-ghost");
    expect(child.css).not.toContain("df-components-button"); // a token change alone needs no rule
  });

  it("globals stay with the parent", () => {
    expect(child.css).not.toContain("body");
    expect(parent.override({ globals: { elements: { body: { color: ref("colors.accent") } } } }, { scope: S }).css).not.toContain("body");
  });

  it("a child that changes nothing writes nothing", () => {
    expect(parent.override({}, { scope: S }).css).toBe("");
  });

  it("same layer statement as the parent", () => {
    const layered = cssTheme({ layer: "diffract" });
    const out = layered.override(blue, { scope: S }).css;
    expect(out.startsWith("@layer diffract.base, diffract.components;\n\n@layer diffract.components {\n")).toBe(true);
    expect(out).not.toContain("@layer diffract.base {");
  });

  it("forced colors: the changed rules' fixes, scoped", () => {
    const forced = cssTheme({ forcedColors: true }).override(
      { components: { recipes: { button: { solid: { css: { padding: "6px" } } } } } },
      { scope: S },
    );
    expect(forced.css).toContain(`@media (forced-colors: active) {\n  ${S} .df-components-button-solid {`);
  });

  it("an override of a scoped child isn't scoped unless asked", () => {
    expect(child.override({ colors: { ink: "#000000" } }).css).toContain(":root {");
  });
});

describe("CSS isolate", () => {
  it("the whole child under the selector, globals left out", () => {
    const out = cssTheme().override(blue, { scope: { selector: ".mfe-a", isolate: true } }).css;
    const base = block(out, ".mfe-a")!;
    expect(base).toContain("--df-colors-accent: rgb(0, 134, 212);");
    expect(base).toContain("--df-colors-ink: rgb(17, 17, 17);");
    expect(out).toContain(".mfe-a .df-components-button-ghost {");
    expect(out).not.toContain("body");
  });
});

describe("validation", () => {
  const parent = cssTheme();
  const codeOf = (fn: () => unknown): string | undefined => {
    try {
      fn();
    } catch (error) {
      return error instanceof RefractError ? error.code : (error as Error).message;
    }
    return undefined;
  };

  it("one compound selector, not :where()", () => {
    for (const bad of [".a .b", ".a, .b", ".a > .b", ":where(.a)", ""]) {
      expect(codeOf(() => parent.override(blue, { scope: bad }))).toBe("REFRACT_E_VALIDATION");
    }
  });

  it("a scoped child can't set modes", () => {
    expect(() => parent.override({ ...blue, modes: { theme: ["dark", "light"] } }, { scope: S })).toThrow(/follows its parent's modes/);
  });

  it("not with inline, and only single / split", async () => {
    expect(() => cssTheme({ inline: true }).override(blue, { scope: S }).css).toThrow(/inline/);
    const outDir = mkdtempSync(join(tmpdir(), "scope-"));
    try {
      await expect(
        emitTheme({ raw: raw as never, scope: S, scopeParent: raw as never, outDir, adapter: createCssAdapter({ prefix: "df" }), emit: { type: "components" } as never }),
      ).rejects.toThrow(/single or split/);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe("build: emitTheme with scope", () => {
  it("split: scoped variables and scoped rules", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "scope-"));
    try {
      const child = { ...raw, colors: { ...raw.colors, accent: { ...raw.colors.accent, base: "#0086d4" } } };
      const { files } = await emitTheme({
        raw: child as never, scope: S, scopeParent: raw as never, outDir,
        adapter: createCssAdapter({ prefix: "df" }), emit: { type: "split", file: "brand.css", variables: "brand.variables.css" },
      });
      const read = (name: string) => readFileSync(files.find(f => f.endsWith(name))!, "utf8");
      expect(read("brand.variables.css")).toContain(`${S} {\n  --df-colors-accent: rgb(0, 134, 212);`);
      expect(read("brand.css")).toBe("");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe("SCSS", () => {
  type ScssTheme = { scss: string; override(partial: unknown, options?: unknown): ScssTheme };
  const parent = createTheme(raw as never, { adapter: createScssAdapter({ prefix: "df" }) }) as unknown as ScssTheme;

  it("delta: every rule whose baked values changed, nested under the scope", () => {
    const out = parent.override(blue, { scope: ".brand-x" }).scss;
    expect(out.startsWith(".brand-x {\n  .df-components-button-solid {\n    background: rgb(0, 134, 212);")).toBe(true);
    expect(out).not.toContain("df-components-button-ghost");
    expect(out).not.toContain("$df-");
  });

  it("isolate: every rule, baked", () => {
    const out = parent.override(blue, { scope: { selector: ".mfe-a", isolate: true } }).scss;
    expect(out).toContain(".df-components-button-ghost {\n    color: rgb(17, 17, 17);");
    expect(out).not.toContain("body");
  });

  it("one file only", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "scope-scss-"));
    try {
      await expect(
        emitTheme({ raw: raw as never, scope: ".b", scopeParent: raw as never, outDir, adapter: createScssAdapter({ prefix: "df" }), emit: { type: "split" } as never }),
      ).rejects.toThrow(/single/);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe("styled-components", () => {
  it("writes the full child (scope with a nested ThemeProvider)", () => {
    const parent = createTheme(raw as never, { adapter: createStyledComponentsAdapter() }) as unknown as { override(p: unknown, o?: unknown): { model: unknown } };
    expect(() => parent.override(blue, { scope: S })).not.toThrow();
  });
});
