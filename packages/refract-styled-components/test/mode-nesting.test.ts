/**
 * ADR 0006 — `<GlobalStyle />` reads `modes.nesting`: an outer mode's blocks first, and a mode listed before
 * the theme put back under a theme attribute set inside it (`:where([data-tone="danger"]) [data-theme="dark"]`).
 */
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emitTheme } from "@theme-registry/refract/build";
import { createStyledComponentsAdapter } from "../src";

const globalStyle = async (nesting?: string[]): Promise<string> => {
  const raw = {
    modes: { theme: ["dark", "light"], tone: ["danger"], ...(nesting ? { nesting } : {}) },
    colors: {
      red: { base: "#c92a2a", steps: [], modes: [{ mode: "dark", base: "#ffa8a8" }] },
      blue: { base: "#1971c2", steps: [], modes: [{ mode: "dark", base: "#a5d8ff" }] },
      fill: { base: { ref: "colors.blue" }, modes: [{ mode: "tone.danger", ref: "colors.red" }] },
    },
  };
  const outDir = mkdtempSync(join(tmpdir(), "sc-nesting-"));
  await emitTheme({ raw: raw as never, adapter: createStyledComponentsAdapter({ scheme: "both" }), outDir });
  return readFileSync(join(outDir, "theme.ts"), "utf8").match(/createGlobalStyle`\n([\s\S]*?)\n`;/)![1];
};

describe("GlobalStyle and modes.nesting", () => {
  it("no nesting, or the theme first: unchanged, the theme blocks before the tone", async () => {
    const none = await globalStyle();
    expect(await globalStyle(["theme", "tone"])).toBe(none);
    expect(none.indexOf('[data-theme="dark"] {')).toBeLessThan(none.indexOf('[data-tone="danger"] {'));
    expect(none).not.toContain(":where(");
  });

  it("the tone around the theme: the tone's block first, then put back under a theme set inside it", async () => {
    const css = await globalStyle(["tone", "theme"]);
    expect(css.indexOf('[data-tone="danger"] {')).toBeLessThan(css.indexOf(':root[data-theme="dark"], [data-theme="dark"] {'));
    for (const theme of ["dark", "light"]) {
      expect(css).toContain(
        `:where([data-tone="danger"]) [data-theme="${theme}"], [data-theme="${theme}"]:where([data-tone="danger"]) {\n  --dt-colors-fill: var(--dt-colors-red, rgb(201, 42, 42));\n}`,
      );
    }
  });
});
