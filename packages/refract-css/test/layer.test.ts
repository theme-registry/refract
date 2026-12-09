/**
 * §W9 — the `layer` option wraps all emitted CSS in a named cascade `@layer`, giving refract's rules
 * deterministic precedence below unlayered app CSS. Off by default (byte-identical), single-file only.
 */
import { describe, it, expect } from "vitest";
import { createTheme, buildMediaDescriptor, mediaQueryString, resolveMediaConfig } from "@theme-registry/refract";
import { resolveEmitPlan } from "@theme-registry/refract/build";
import { createCssAdapter } from "../src";

const RAW = { colors: { brand: "#4c6ef5", recipes: { solid: { b: { background: "brand" } } } } };
const build = (opts: Record<string, unknown>) =>
  createTheme(RAW as any, { adapter: createCssAdapter({ prefix: "app", ...opts }) }) as any;

describe("css @layer output", () => {
  it("emits no @layer by default (byte-identical)", () => {
    expect(build({}).css).not.toContain("@layer");
  });

  it("layer:true wraps everything in @layer refract { … }", () => {
    const css = build({ layer: true }).css as string;
    expect(css.startsWith("@layer refract {\n")).toBe(true);
    expect(css.trimEnd().endsWith("}")).toBe(true);
    // The whole document (vars + recipes) is inside the layer, indented.
    expect(css).toContain("  :root {");
    expect(css).toContain("  .app-colors-solid-b {");
  });

  it("accepts a custom (sub)layer name", () => {
    expect((build({ layer: "refract.recipes" }).css as string).startsWith("@layer refract.recipes {")).toBe(true);
  });

  it("the layered body equals the unlayered output (only the wrapper is added)", () => {
    const plain = build({}).css.trimEnd();
    const layered = build({ layer: true }).css as string;
    const inner = layered
      .replace(/^@layer refract \{\n/, "")
      .replace(/\n\}\n?$/, "")
      .split("\n")
      .map(l => l.replace(/^ {2}/, ""))
      .join("\n");
    expect(inner).toBe(plain);
  });

});

const RAW2 = {
  colors: { brand: "#4c6ef5", recipes: { solid: { b: { background: "brand" } } } },
  animation: { keyframes: { spin: { from: { opacity: 0 }, to: { opacity: 1 } } } },
  components: { recipes: { card: { root: { colors: "solid.b", css: { display: "flex" } } } } },
};
const emitWith = (opts: Record<string, unknown>, plan: Record<string, unknown>): Record<string, string> => {
  const adapter = createCssAdapter({ prefix: "app", ...opts });
  const built = createTheme(RAW2 as any, { adapter }) as any;
  const media = buildMediaDescriptor(built.model.breakpoints, o => mediaQueryString(o, resolveMediaConfig(undefined)));
  const bound = adapter.bind(built.model, { media, resolve: built.resolveToken } as any) as any;
  return bound.emit(resolveEmitPlan(plan as any)).files;
};
const SPLIT = { type: "split", file: "styles.css", variables: "variables.css" };

describe("css @layer in multi-file emit", () => {
  it("wraps both split files in the same layer, and the body is unchanged", () => {
    const plain = emitWith({}, SPLIT);
    const files = emitWith({ layer: "diffract" }, SPLIT);
    for (const name of ["styles.css", "variables.css"]) {
      expect(files[name].startsWith("@layer diffract {\n")).toBe(true);
      const inner = files[name].replace(/^@layer diffract \{\n/, "").replace(/\n\}\n$/, "").split("\n").map(l => l.replace(/^ {2}/, "")).join("\n");
      expect(inner).toBe(plain[name].trimEnd());
    }
  });

  it("wraps every subsystem file and every components file", () => {
    const sub = emitWith({ layer: true }, { type: "subsystem" });
    expect(Object.keys(sub).length).toBeGreaterThan(1);
    for (const css of Object.values(sub)) expect(css.startsWith("@layer refract {\n")).toBe(true);
    for (const inline of [true, false]) {
      const comp = emitWith({ layer: true }, { type: "components", inline, variables: "variables.css" });
      for (const css of Object.values(comp)) expect(css.startsWith("@layer refract {\n")).toBe(true);
    }
  });

  it("nests with a dotted name", () => {
    expect(emitWith({ layer: "vendor.diffract" }, SPLIT)["styles.css"].startsWith("@layer vendor.diffract {\n")).toBe(true);
  });

  it("writes the order statement first in every file only when asked", () => {
    expect(Object.values(emitWith({ layer: "diffract" }, SPLIT)).join("")).not.toMatch(/@layer [^{]*;/);
    const files = emitWith({ layer: { name: "diffract", order: ["reset", "diffract", "app"] } }, SPLIT);
    for (const css of Object.values(files)) expect(css.startsWith("@layer reset, diffract, app;\n\n@layer diffract {\n")).toBe(true);
    expect(build({ layer: { name: "theme", order: ["theme", "app"] } }).css.startsWith("@layer theme, app;\n\n@layer theme {")).toBe(true);
  });

  it("rejects a bad name and an order without the theme's layer", () => {
    expect(() => createCssAdapter({ layer: "my layer" })).toThrow(/layer name "my layer"/);
    expect(() => createCssAdapter({ layer: { name: "diffract", order: ["reset", "app"] } })).toThrow(/must include the theme's layer "diffract"/);
    expect(() => createCssAdapter({ layer: { name: "vendor.diffract", order: ["vendor", "app"] } })).not.toThrow();
  });
});

describe("css reducedMotion in multi-file emit", () => {
  it("goes in the styles file in split mode, outside the layer", () => {
    const files = emitWith({ layer: true, reducedMotion: true }, SPLIT);
    expect(files["variables.css"]).not.toContain("prefers-reduced-motion");
    const css = files["styles.css"];
    // the layer closes at column 0 ("\n}\n"); the reduce block comes after it
    expect(css.indexOf("@media (prefers-reduced-motion")).toBeGreaterThan(css.indexOf("\n}\n"));
  });

  it("goes in the animation styles file in subsystem mode", () => {
    const files = emitWith({ reducedMotion: true }, { type: "subsystem" });
    const withBlock = Object.entries(files).filter(([, css]) => css.includes("prefers-reduced-motion")).map(([n]) => n);
    expect(withBlock).toEqual(["animation.css"]);
    expect(files["animation.css"]).toContain("@keyframes");
  });

  it("fails clearly with the components mode", () => {
    expect(() => emitWith({ reducedMotion: true }, { type: "components", inline: true })).toThrow(/reducedMotion.*components emit mode/);
  });
});

describe("css prefers-reduced-motion output", () => {
  it("off by default; reducedMotion appends the reduce block", () => {
    expect(build({}).css).not.toContain("prefers-reduced-motion");
    const css = build({ reducedMotion: true }).css as string;
    expect(css).toContain("@media (prefers-reduced-motion: reduce) {");
    expect(css).toContain("transition-duration: 0.01ms !important;");
  });

  it("sits outside the @layer wrap when both are on", () => {
    const css = build({ layer: true, reducedMotion: true }).css as string;
    expect(css.startsWith("@layer refract {")).toBe(true);
    // the reduce block comes after the closing brace of the layer, not inside it.
    const reduceAt = css.indexOf("@media (prefers-reduced-motion");
    const layerClose = css.indexOf("\n}\n", css.indexOf("@layer refract {"));
    expect(reduceAt).toBeGreaterThan(layerClose);
  });
});
