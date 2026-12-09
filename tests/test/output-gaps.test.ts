/**
 * §29 — output-format gaps a consumer reported (0.1.36–0.1.37), fixed in 0.1.47:
 * - styled-components: `theme.media["2xl"]`, a digit-led column class escaped in template source, `.js`
 *   imports in a `js` emit, typed vendored helpers, `styled.d.ts` (a `theme.d.ts` beside `theme.ts` is
 *   skipped by TypeScript), and theme blocks a light toggle beats (OS guard, light restore, nesting);
 * - 0.1.48: every TS module references `styled.d.ts`, so `theme.ts` compiled on its own is typed;
 * - CSS `components` mode, `inline: false`: the variables file carries the used tokens' mode blocks and
 *   keeps references, pulling in what they read.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import ts from "typescript";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ref } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

const raw = {
  breakpoints: { xs: 0, md: 768, "2xl": 1536 },
  modes: { theme: ["dark", "light"], tone: ["danger"] },
  colors: {
    accent: { base: "#703acb", modes: [{ mode: "dark", base: "#a78bfa" }] },
    red: "#e03131",
    tone: { base: { ref: "colors.accent" }, modes: [{ mode: "tone.danger", ref: "colors.red" }] },
  },
  layout: { spacing: { base: 16, variants: { sm: 8 } }, gutters: { base: 16, variants: { compact: 8 } }, columns: { size: 12, gap: "compact" } },
  components: { recipes: { card: { root: { css: { color: ref("colors.tone"), borderColor: ref("colors.accent") } } } } },
};

const emit = async (adapter: Parameters<typeof emitTheme>[0]["adapter"], plan: Record<string, unknown>) => {
  const outDir = mkdtempSync(join(tmpdir(), "output-gaps-"));
  try {
    const { files } = await emitTheme({ raw: raw as never, outDir, adapter, emit: plan as never });
    return Object.fromEntries(files.map(f => [f.slice(outDir.length + 1), readFileSync(f, "utf8")]));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
};

const sc = (options: Record<string, unknown> = {}) =>
  emit(createStyledComponentsAdapter({ prefix: "df", modePrefix: "df", scheme: "both", ...options } as never), { type: "single" });

describe("styled-components output", () => {
  it("a breakpoint that isn't an identifier, and a digit-led column class, are valid source", async () => {
    const theme = (await sc())["theme.ts"];
    expect(theme).toContain('theme.media["2xl"].min`');
    expect(theme).not.toContain("theme.media.2xl");
    expect(theme).toContain("& > .\\\\32 xl-6 {"); // `.\\32 xl-6` in source → `.\32 xl-6` in CSS
  });

  it("a js emit imports its helpers with the extension; ts stays extensionless", async () => {
    expect((await sc({ language: "js" }))["theme.js"]).toContain('import { media } from "./media.js";');
    expect((await sc())["theme.ts"]).toContain('import { media } from "./media";');
  });

  it("ts: typed vendored helpers and a styled.d.ts that TypeScript loads", async () => {
    const files = await sc();
    expect(files["media.ts"]).toContain("const wrap = (query: string): MediaTemplate =>");
    expect(files["scheme.ts"]).toContain("const wrap = (query: string, guard: string): SchemeTemplate =>");
    expect(files["styled.d.ts"]).toContain("export interface DefaultTheme extends Readonly<typeof theme> {}");
    expect(files["theme.d.ts"]).toBeUndefined();
  });

  it("theme.ts compiled on its own, under strict, is typed through styled.d.ts", async () => {
    const files = await sc();
    expect(files["theme.ts"]).toMatch(/^(\/\*![\s\S]*?\*\/\n)?\/\/\/ <reference path="\.\/styled\.d\.ts" \/>\n/);
    expect((await sc({ language: "js" }))["theme.js"]).not.toContain("<reference");
    // Compile only theme.ts (the folder sits under this package, so styled-components resolves).
    const dir = mkdtempSync(join(import.meta.dirname, ".tmp-sc-"));
    try {
      for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
      const program = ts.createProgram([join(dir, "theme.ts")], {
        strict: true, noEmit: true, skipLibCheck: true,
        module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022,
      });
      const errors = ts.getPreEmitDiagnostics(program).map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
      expect(errors).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("theme blocks: the OS guarded, then light restore, dark, light inside dark", async () => {
    const files = await sc();
    expect(files["scheme.ts"]).toContain('"dark": wrap("@media (prefers-color-scheme: dark)", ":root:not([data-df-theme=\\"light\\"]) &"),');
    const recipe = files["theme.ts"].slice(files["theme.ts"].indexOf("export const componentsCardRoot"));
    const order = ["theme.scheme.dark`", ':root[data-df-theme="light"] &, :root [data-df-theme="light"] & {', ':root[data-df-theme="dark"] &, :root [data-df-theme="dark"] & {', '[data-df-theme="dark"] [data-df-theme="light"] & {'];
    const at = order.map(text => recipe.indexOf(text));
    expect(at.every(i => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe("CSS components mode, inline: false", () => {
  it("the variables file carries the mode blocks, keeps references, and defines what they read", async () => {
    const css = (await emit(createCssAdapter({ prefix: "df", modePrefix: "df" }), { type: "components", inline: false, filename: () => "card.css" }))["variables.css"];
    expect(css).toContain("--df-colors-tone: var(--df-colors-accent);\n  --df-colors-accent: rgb(112, 58, 203);");
    expect(css).toContain('@media (prefers-color-scheme: dark) {\n  :root:not([data-df-theme="light"]) {\n    --df-colors-accent: rgb(167, 139, 250);');
    expect(css).toContain(':root[data-df-theme="dark"], [data-df-theme="dark"] {');
    expect(css).toContain('[data-df-tone="danger"] {\n  --df-colors-tone: var(--df-colors-red);\n}');
    // Every var() the file reads, it defines.
    const defined = new Set([...css.matchAll(/^\s*(--[\w-]+):/gm)].map(m => m[1]));
    for (const [, name] of css.matchAll(/var\((--[\w-]+)\)/g)) expect(defined).toContain(name);
  });
});
