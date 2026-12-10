/**
 * General modes in the styled-components adapter (§27 build plan step 6). Recipe mode rules nest as
 * `&[data-<mode>="<value>"]` in ADR 0002 order. A token with a non-theme mode reads a CSS variable
 * (`var(--…, <base>)`), which `GlobalStyle` re-values per attribute so the nearest attribute wins; a
 * theme-moded token a toned value refers to becomes a variable too, its theme blocks following `scheme`.
 */
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emitTheme } from "@theme-registry/refract/build";
import { createStyledComponentsAdapter, type StyledComponentsAdapterOptions } from "../src";

const themeTs = async (raw: unknown, options?: StyledComponentsAdapterOptions): Promise<string> => {
  const outDir = mkdtempSync(join(tmpdir(), "sc-modes-"));
  await emitTheme({ raw: raw as never, adapter: createStyledComponentsAdapter(options), outDir });
  const file = join(outDir, "theme.ts");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
};
/** The `GlobalStyle` template body, or `undefined` when there is none. */
const globalStyle = (src: string): string | undefined => src.match(/createGlobalStyle`\n([\s\S]*?)\n`;/)?.[1];

const toned = {
  colors: {
    danger: { base: "#e03131", steps: [], modes: [{ mode: "dark", base: "#ff6b6b" }] },
    fill: { base: "#4c6ef5", steps: [], modes: [{ mode: "tone.danger", ref: "colors.danger" }] },
    alias: { ref: "colors.fill" },
  },
};

describe("tokens with a non-theme mode", () => {
  it("read a CSS variable with the base value as fallback, aliases included", async () => {
    const src = await themeTs(toned);
    expect(src).toContain('fill: "var(--dt-colors-fill, rgb(76, 110, 245))",');
    expect(src).toContain('alias: "var(--dt-colors-fill, rgb(76, 110, 245))",');
    expect(src).toContain('danger: "var(--dt-colors-danger, rgb(224, 49, 49))",');
  });

  it("get their values from GlobalStyle: the reset, the theme blocks of what they refer to, then the mode", async () => {
    const css = globalStyle(await themeTs(toned, { scheme: "both" }))!;
    const selectors = css.split("\n").filter(l => l.endsWith("{")).map(l => l.trim().replace(/ \{$/, ""));
    expect(selectors).toEqual([
      ':root[data-theme="light"], [data-theme="light"]',
      '[data-tone="default"]',
      "@media (prefers-color-scheme: dark)",
      ':root:not([data-theme="light"])',
      ':root[data-theme="dark"], [data-theme="dark"]',
      '[data-tone="danger"]',
    ]);
    expect(css).toContain('[data-tone="danger"] {\n  --dt-colors-fill: var(--dt-colors-danger, rgb(224, 49, 49));\n}');
    expect(css).toContain('[data-tone="default"] {\n  --dt-colors-fill: rgb(76, 110, 245);\n}');
  });

  it("follow the scheme option: media (the default) writes the OS block only", async () => {
    const css = globalStyle(await themeTs(toned))!;
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).not.toContain(':root[data-theme="dark"]');
    expect(css).not.toContain(':root[data-theme="light"]');
  });

  it("leave the theme object's modes branch for the tokens that stay literal", async () => {
    const src = await themeTs({ colors: { ...toned.colors, ink: { base: "#111111", steps: [], modes: [{ mode: "dark", base: "#eeeeee" }] } } });
    expect(src).toMatch(/modes: \{\n {4}dark: \{\n {6}colors: \{\n {8}ink: "rgb\(238, 238, 238\)",\n {6}\},/);
    const modesBranch = src.slice(src.indexOf("  modes: {"), src.indexOf("  media,"));
    expect(modesBranch).not.toContain("danger");
  });

  it("add nothing to a theme without them", async () => {
    expect(globalStyle(await themeTs({ colors: { ink: { base: "#111111", modes: [{ mode: "dark", base: "#eeeeee" }] } } }))).toBeUndefined();
  });
});

describe("recipe mode rules", () => {
  const step = {
    colors: { ink: { base: "#111111", steps: [], modes: [{ mode: "dark", base: "#eeeeee" }] } },
    components: {
      recipes: {
        step: {
          root: {
            css: { padding: "4px", color: { ref: "colors.ink" } },
            states: [
              { state: "hover", mode: "size.sm", css: { padding: "1px" } },
              { state: "hover", css: { padding: "3px" } },
              { mode: ["size.sm", "density.compact"], css: { padding: "5px" } },
              { mode: "size.sm", css: { padding: "2px" } },
            ],
          },
        },
      },
    },
  };

  it("nest in ADR 0002 order, the theme re-read block last", async () => {
    const src = await themeTs(step, { scheme: "attribute" });
    const recipe = src.slice(src.indexOf("export const componentsStepRoot"));
    const nested = recipe.split("\n").filter(l => /^\s+(&|\[|:root)/.test(l)).map(l => l.trim().replace(/ \{$/, ""));
    expect(nested).toEqual([
      '&[data-size="sm"]',
      '&[data-density="compact"][data-size="sm"]',
      "&:hover",
      '&[data-size="sm"]:hover',
      // the theme blocks, all at one specificity: light restore, dark, light inside dark
      ':root[data-theme="light"] &, :root [data-theme="light"] &',
      ':root[data-theme="dark"] &, :root [data-theme="dark"] &',
      '[data-theme="dark"] [data-theme="light"] &',
      // a third and a fourth level, one attribute more each
      '[data-theme="dark"] [data-theme="light"] [data-theme="dark"] &',
      '[data-theme="dark"] [data-theme="light"] [data-theme="dark"] [data-theme="light"] &',
    ]);
  });

  it("take the modePrefix, the theme attribute included", async () => {
    const src = await themeTs(step, { scheme: "attribute", modePrefix: "df" });
    expect(src).toContain('&[data-df-size="sm"]:hover {');
    expect(src).toContain('[data-df-theme="dark"] & {');
    expect(globalStyle(await themeTs(toned, { scheme: "both", modePrefix: "df" }))).toContain('[data-df-tone="danger"] {');
    expect(() => createStyledComponentsAdapter({ modePrefix: "-x" })).toThrow(/modePrefix "-x" must be lowercase/);
  });

  it("a component item that fixes modes carries those modes' variables, before its own css", async () => {
    const src = await themeTs({
      colors: { accent: { base: "#e64980" }, neutral: { base: "#868e96" }, tone: { base: { ref: "colors.accent" }, modes: [{ mode: "tone.neutral", ref: "colors.neutral" }] } },
      components: { recipes: { calendar: { header: { modes: { tone: "neutral" }, css: { display: "flex" } } } } },
    }, { prefix: "df", modePrefix: "df" });
    expect(src).toMatch(/componentsCalendarHeader = css`\s*--df-colors-tone: rgb\(134, 142, 150\);\s*display: flex;/);
    expect(globalStyle(src)).toContain('[data-df-tone="neutral"]');
  });
});
