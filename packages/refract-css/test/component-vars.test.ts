// Component-local variables (`vars` + `local()`) and composite values (`join()`).
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as join_ } from "node:path";
import { describe, it, expect } from "vitest";
import { createTheme, join, local, ref } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { createCssAdapter } from "../src";

const tokens = {
  colors: { accent: { base: "#e64980" }, danger: { base: "#c92a2a" } },
  borders: { width: { base: "1px" } },
  effects: { blur: { base: "4px" } },
  animation: { keyframes: { spin: { from: { opacity: 0 }, to: { opacity: 1 } } } },
};
const raw = (recipes: Record<string, unknown>) => ({ ...tokens, components: { recipes } }) as never;
const build = (recipes: Record<string, unknown>) =>
  createTheme(raw(recipes), { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as { css: string };
const rule = (css: string, selector: string): string => {
  const at = css.indexOf(`\n${selector} {`);
  return at < 0 ? "" : css.slice(at + 1, css.indexOf("}", at));
};

const checkbox = {
  root: { css: { display: "flex" } },
  mark: {
    vars: { on: ref("colors.accent"), size: "16px" },
    css: { background: local("on"), width: local("size") },
    states: [{ has: "aria-invalid", within: "root", vars: { on: ref("colors.danger") } }],
    variants: { lg: { vars: { size: "20px" } } },
  },
  label: { css: { color: local("on") } },
};

describe("component-local variables", () => {
  it("names them like tokens, where they are set and where they are read", () => {
    const { css } = build({ checkbox });
    const mark = rule(css, ".df-components-checkbox-mark");
    expect(mark).toContain("--df-components-checkbox-on: var(--df-colors-accent);");
    expect(mark).toContain("background: var(--df-components-checkbox-on);");
    expect(rule(css, ".df-components-checkbox-label")).toContain("color: var(--df-components-checkbox-on);");
    expect(css).toMatch(/aria-invalid[^{]*\{\s*--df-components-checkbox-on: var\(--df-colors-danger\);/);
  });

  it("a variant changes one variable and keeps the others", () => {
    const lg = rule(build({ checkbox }).css, ".df-components-checkbox-mark-lg");
    expect(lg).toContain("--df-components-checkbox-size: 20px;");
    expect(lg).toContain("--df-components-checkbox-on: var(--df-colors-accent);");
  });

  it("the JSON forms build the same theme as the helpers", () => {
const json = {
      checkbox: {
        mark: { vars: { on: { ref: "colors.accent" } }, css: { color: { local: "on" }, margin: { join: ["calc(-1 * ", { ref: "borders.width" }, ")"] } } },
      },
    };
    const ts = {
      checkbox: { mark: { vars: { on: ref("colors.accent") }, css: { color: local("on"), margin: join("calc(-1 * ", ref("borders.width"), ")") } } },
    };
    expect(build(json).css).toBe(build(ts).css);
    expect(build(json).css).toContain("margin: calc(-1 * var(--df-borders-width));");
  });

  it("reports every unknown name, read or set, with the known ones", () => {
    expect(() =>
      build({ checkbox: { mark: { vars: { on: "red" }, css: { color: local("onn") }, states: [{ state: "hover", vars: { of: "blue" } }] } } }),
    ).toThrow(/2 validation error[\s\S]*reads local 'onn'[\s\S]*known: on[\s\S]*vars sets 'of'/);
  });

  it("another group can't read them", () => {
    expect(() => build({ a: { root: { vars: { x: "1px" } } }, b: { root: { css: { width: local("x") } } } })).toThrow(/reads local 'x'/);
  });

  it("rejects two groups meeting in one name, a bad name and a bad value", () => {
    expect(() => build({ a: { root: { vars: { "b-c": 1 } } }, "a-b": { root: { vars: { c: 1 } } } })).toThrow(/same name/);
    expect(() => build({ a: { root: { vars: { "--x": 1 } } } })).toThrow(/lowercase letters/);
    expect(() => build({ a: { root: { css: { color: { reff: "x" } } } } })).toThrow(/takes a literal, ref\(\), local\(\) or join\(\)/);
  });
});

describe("join()", () => {
  it("writes its parts one after the other", () => {
    const css = build({
      slider: {
        root: { vars: { from: "0%", to: "0%" } },
        fill: {
          css: {
            width: join("calc(", local("to"), " - ", local("from"), ")"),
            margin: join("calc(", -1, " * ", ref("borders.width"), ")"),
            animation: join(ref("animation.keyframes.spin"), " 1s"),
          },
        },
      },
    }).css;
    const fill = rule(css, ".df-components-slider-fill");
    expect(fill).toContain("width: calc(var(--df-components-slider-to) - var(--df-components-slider-from));");
    expect(fill).toContain("margin: calc(-1 * var(--df-borders-width));");
    expect(fill).toContain("animation: df-spin 1s;");
  });

  it("checks the tokens inside, and takes no nested join", () => {
    expect(() => build({ a: { root: { css: { margin: join("calc(-1 * ", ref("borders.widht"), ")") } } } })).toThrow(/unknown token 'borders\.widht'/);
    expect(() => build({ a: { root: { css: { margin: { join: [{ join: ["1px"] }] } } } } })).toThrow(/a join part is/);
  });

  it("the components files bake the tokens and keep the component's own variables", async () => {
    const recipes = { a: { root: { vars: { on: ref("colors.accent") }, css: { color: local("on"), margin: join("calc(-1 * ", ref("borders.width"), ")") } } } };
    const emit = async (inline: boolean) => {
      const outDir = mkdtempSync(join_(tmpdir(), "refract-vars-"));
      await emitTheme({ raw: raw(recipes), adapter: createCssAdapter({ prefix: "df" }), outDir, emit: { type: "components", inline } as never });
      const read = (f: string) => readFileSync(join_(outDir, f), "utf8");
      return { rules: read("a-root.css"), variables: inline ? "" : read("variables.css") };
    };
    const baked = (await emit(true)).rules;
    expect(baked).toContain("margin: calc(-1 * 1px);");
    expect(baked).toMatch(/--df-components-a-on: (#e64980|rgb\(230, 73, 128\));/);
    expect(baked).toContain("color: var(--df-components-a-on);");
    // Not inlined: the tokens inside a join are in the tree-shaken variables file.
    expect((await emit(false)).variables).toContain("--df-borders-width: 1px;");
  });
});
