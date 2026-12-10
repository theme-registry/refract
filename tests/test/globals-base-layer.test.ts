/**
 * §30 — globals in their own sub-layer.
 *
 * With a `layer`, the globals (element rules, resets) go in `<layer>.base`, declared first, so an app can
 * beat or drop them without touching the components. The split emit takes `base: "<file>"` for their own
 * file. Without a layer, or without globals, the output is what it was.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme, ref } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import type { ThemeAdapter } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";

const base = {
  colors: { surface: "#ffffff", ink: "#111111" },
  layout: { spacing: { base: 16, variants: { sm: 8 } } },
  globals: {
    elements: {
      body: { background: ref("colors.surface"), color: ref("colors.ink") },
      "[hidden]": { display: "none !important" },
    },
  },
  components: { recipes: { card: { root: { css: { padding: "4px" } } } } },
};
const withUtilities = { ...base, utilities: { spacing: { families: ["padding"] } } };

const css = (raw: unknown, options: Record<string, unknown> = {}): string =>
  (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df", ...options }) }) as unknown as { css: string }).css;
const scss = (raw: unknown, options: Record<string, unknown> = {}): string =>
  (createTheme(raw as never, { adapter: createScssAdapter({ prefix: "df", ...options }) }) as unknown as { scss: string }).scss;

const emit = async (raw: unknown, adapter: ThemeAdapter, plan: Record<string, unknown>) => {
  const outDir = mkdtempSync(join(tmpdir(), "base-layer-"));
  try {
    const { files } = await emitTheme({ raw: raw as never, outDir, adapter, emit: plan as never });
    return Object.fromEntries(files.map(f => [f.slice(outDir.length + 1), readFileSync(f, "utf8")]));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
};

describe("CSS: globals in <layer>.base", () => {
  it("declared first, before the components (no utilities)", () => {
    const out = css(base, { layer: "diffract" });
    expect(out.startsWith("@layer diffract.base, diffract.components;\n\n@layer diffract.base {\n  body {")).toBe(true);
    const baseBlock = out.slice(0, out.indexOf("@layer diffract.components {"));
    expect(baseBlock).toContain("[hidden] {");
    expect(baseBlock).not.toContain("df-components-card-root");
    expect(out).toContain("@layer diffract.components {\n  :root {");
  });

  it("with utilities: base, components, utilities", () => {
    const out = css(withUtilities, { layer: "diffract" });
    expect(out.startsWith("@layer diffract.base, diffract.components, diffract.utilities;\n\n@layer diffract.base {\n")).toBe(true);
    expect(out.indexOf("@layer diffract.base {")).toBeLessThan(out.indexOf("@layer diffract.components {"));
    expect(out.indexOf("@layer diffract.components {")).toBeLessThan(out.indexOf("@layer diffract.utilities {"));
  });

  it("the layer order statement comes first", () => {
    const out = css(base, { layer: { name: "diffract", order: ["reset", "diffract", "app"] } });
    expect(out.startsWith("@layer reset, diffract, app;\n\n@layer diffract.base, diffract.components;\n\n")).toBe(true);
  });

  it("no layer: unchanged, globals first", () => {
    const out = css(base);
    expect(out).not.toContain("@layer");
    expect(out.indexOf("body {")).toBeLessThan(out.indexOf(".df-components-card-root"));
  });

  it("no globals: one layer, as before", () => {
    const { globals: _drop, ...rest } = base;
    const out = css(rest, { layer: "diffract" });
    expect(out.startsWith("@layer diffract {\n")).toBe(true);
  });

  it("split: `base` names the globals' own file; without it they open the styles file", async () => {
    const own = await emit(withUtilities, createCssAdapter({ prefix: "df", layer: "diffract" }), {
      type: "split", file: "components.css", variables: "variables.css", utilities: "utilities.css", base: "base.css",
    });
    expect(Object.keys(own).sort()).toEqual(["base.css", "components.css", "utilities.css", "variables.css"]);
    expect(own["base.css"]).toMatch(/^@layer diffract\.base, diffract\.components, diffract\.utilities;\n\n@layer diffract\.base \{\n  body \{/);
    expect(own["components.css"]).not.toContain("body {");
    expect(own["components.css"]).not.toContain("[hidden]");
    expect(own["components.css"]).toContain("@layer diffract.components {");

    const joined = await emit(base, createCssAdapter({ prefix: "df", layer: "diffract" }), { type: "split", file: "styles.css", variables: "variables.css" });
    expect(Object.keys(joined).sort()).toEqual(["styles.css", "variables.css"]);
    expect(joined["styles.css"]).toMatch(/^@layer diffract\.base, diffract\.components;\n\n@layer diffract\.base \{\n  body \{/);
    expect(joined["styles.css"].slice(joined["styles.css"].indexOf("@layer diffract.components {"))).toContain(".df-components-card-root");
  });

  it("split without a layer: base.css holds the globals, unlayered", async () => {
    const files = await emit(base, createCssAdapter({ prefix: "df" }), { type: "split", file: "styles.css", variables: "variables.css", base: "base.css" });
    expect(files["base.css"].startsWith("body {")).toBe(true);
    expect(files["styles.css"]).not.toContain("body {");
  });

  it("subsystem: globals.css sits in the base sub-layer", async () => {
    const files = await emit(base, createCssAdapter({ prefix: "df", layer: "diffract" }), { type: "subsystem" });
    expect(files["globals.css"]).toContain("@layer diffract.base {");
    expect(files["components.css"]).toContain("@layer diffract.components {");
  });
});

describe("components emit: `base` names the globals' own file", () => {
  it("CSS, not inline: var() globals, their variables in the tree-shaken file", async () => {
    const files = await emit(base, createCssAdapter({ prefix: "df", layer: "diffract" }), {
      type: "components", inline: false, variables: "variables.css", base: "base.css", filename: () => "components.css",
    });
    expect(files["base.css"]).toMatch(/^@layer diffract\.base, diffract\.components;\n\n@layer diffract\.base \{\n  body \{\n    background: var\(--df-colors-surface\);/);
    expect(files["base.css"]).toContain("[hidden] {");
    expect(files["variables.css"]).toContain("--df-colors-surface: rgb(255, 255, 255);");
    expect(files["components.css"]).not.toContain("body");
  });

  it("CSS, inline: baked", async () => {
    const files = await emit(base, createCssAdapter({ prefix: "df" }), { type: "components", base: "base.css" });
    expect(files["base.css"]).toContain("background: rgb(255, 255, 255);");
    expect(files["base.css"]).not.toContain("var(");
  });

  it("without `base`: no globals file, as before", async () => {
    const files = await emit(base, createCssAdapter({ prefix: "df" }), { type: "components" });
    expect(Object.values(files).some(f => f.includes("body {"))).toBe(false);
  });

  it("SCSS: baked, or @use-ing the partial", async () => {
    const baked = await emit(base, createScssAdapter({ prefix: "df" }), { type: "components", base: "base.scss" });
    expect(baked["base.scss"]).toContain("background: rgb(255, 255, 255);");
    const vars = await emit(base, createScssAdapter({ prefix: "df", layer: "diffract" }), { type: "components", inline: false, variables: "variables.scss", base: "base.scss" });
    expect(vars["base.scss"]).toMatch(/^@use "variables" as \*;/);
    expect(vars["base.scss"]).toContain("@layer diffract.base {");
    expect(vars["base.scss"]).toContain("background: $df-colors-surface;");
    expect(vars["_variables.scss"]).toContain("$df-colors-surface:");
  });
});

describe("SCSS: globals in <layer>.base", () => {
  it("declared first; $variables outside the layers", () => {
    const out = scss(base, { layer: "diffract" });
    const head = out.indexOf("@layer diffract.base, diffract.components;");
    expect(head).toBeGreaterThan(0);
    expect(out.slice(0, head)).toContain("$df-colors-surface");
    expect(out.indexOf("@layer diffract.base {")).toBeLessThan(out.indexOf("@layer diffract.components {"));
    const baseBlock = out.slice(out.indexOf("@layer diffract.base {"), out.indexOf("@layer diffract.components {"));
    expect(baseBlock).toContain("body {");
    expect(baseBlock).not.toContain("df-components-card-root");
  });

  it("no layer: unchanged", () => {
    expect(scss(base)).not.toContain("@layer");
  });

  it("split: `base` names the globals' own file", async () => {
    const files = await emit(withUtilities, createScssAdapter({ prefix: "df", layer: "diffract" }), {
      type: "split", file: "components.scss", variables: "variables.scss", utilities: "utilities.scss", base: "base.scss",
    });
    expect(files["base.scss"]).toContain("@layer diffract.base {");
    expect(files["base.scss"]).toContain("@use ");
    expect(files["components.scss"]).not.toContain("body {");
    expect(files["base.scss"]).toContain("background: $df-colors-surface");
  });
});
