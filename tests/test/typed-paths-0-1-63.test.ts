/**
 * §42 — typed token paths (0.1.63):
 * - `TokenPaths<T>` never rejects a path the build has: every built path of each fixture theme type-checks;
 * - `refract build` with `types` writes the theme's paths, and `ref()` then accepts only those.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { createNoopAdapter, createTheme } from "@theme-registry/refract";
import { runBuild, runCreate, tokenPathsOf } from "@theme-registry/refract/build";
import { reactSc, layout, responsiveComponents, statesTheme } from "@theme-registry/theme-fixtures";

const require = createRequire(import.meta.url);
const refractDir = dirname(require.resolve("@theme-registry/refract/package.json"));
const dts = join(refractDir, "dist", "index.d.ts");

/** Type-check `files` (name → source) against the built `@theme-registry/refract` types; the diagnostics' text. */
const typecheck = (files: Record<string, string>): string[] => {
  const dir = mkdtempSync(join(tmpdir(), "refract-paths-"));
  for (const [name, source] of Object.entries(files)) writeFileSync(join(dir, name), source);
  const program = ts.createProgram(Object.keys(files).map(name => join(dir, name)), {
    strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    paths: { "@theme-registry/refract": [dts] },
  });
  return ts.getPreEmitDiagnostics(program).map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
};

const plain = (raw: unknown): unknown => JSON.parse(JSON.stringify(raw));

describe("TokenPaths covers every path the build has", () => {
  const themes: Record<string, unknown> = {
    reactSc: plain(reactSc.rawTheme),
    layout: plain(layout.rawTheme),
    responsiveComponents: plain(responsiveComponents.rawTheme),
    states: plain(statesTheme.rawTheme),
    generators: {
      colors: {
        brand: { base: "#3366ff", text: "#ffffff", variants: { soft: { base: "#e6ecff", text: "#112233" } } },
        neutral: { base: "#888888", steps: [100, 500, 900] },
        hue: { base: "#ff6600", harmony: "tetradic" },
        pair: { base: "#00aa88", harmony: { analogous: ["mint", "sea"] } },
      },
      typography: { fontSize: { base: 16, ratio: "major-third", steps: ["sm", "md", "lg", "5xl"] } },
      layout: { spacing: { base: 16, ratio: 1.5, steps: ["sm", "md", "lg"] }, gutters: { base: 16, step: 4, steps: { sm: 2, lg: 6 } } },
      animation: { keyframes: { spin: { from: { opacity: 0 }, to: { opacity: 1 } } } },
    },
  };
  for (const [name, raw] of Object.entries(themes)) {
    it(name, () => {
      const paths = tokenPathsOf(createTheme(raw as never, { adapter: createNoopAdapter() }));
      expect(paths.length).toBeGreaterThan(0);
      const errors = typecheck({
        "theme.ts": [
          'import { defineTheme, type TokenPaths } from "@theme-registry/refract";',
          `export const raw = defineTheme(${JSON.stringify(raw)});`,
          `export const all: TokenPaths<typeof raw>[] = ${JSON.stringify(paths)};`,
        ].join("\n"),
      });
      expect(errors).toEqual([]);
    });
  }
});

describe("refract build — types", () => {
  const build = async (raw: unknown) => {
    const dir = mkdtempSync(join(tmpdir(), "refract-types-"));
    const refract = pathToFileURL(join(refractDir, "dist", "index.esm.js")).href;
    writeFileSync(join(dir, "theme.config.mjs"), [
      `import { createNoopAdapter } from ${JSON.stringify(refract)};`,
      `export default { raw: ${JSON.stringify(raw)}, types: "src/theme-paths.d.ts", targets: [{ adapter: createNoopAdapter(), outDir: "dist" }] };`,
    ].join("\n"));
    const result = await runBuild({ cwd: dir });
    return { result, text: readFileSync(join(dir, "src", "theme-paths.d.ts"), "utf8") };
  };

  it("writes every token path and keyframe into RefractPaths", async () => {
    const { result, text } = await build({ colors: { brand: "#3366ff" }, animation: { keyframes: { spin: { from: { opacity: 0 }, to: { opacity: 1 } } } } });
    expect(result.types).toMatch(/theme-paths\.d\.ts$/);
    expect(text).toContain('declare module "@theme-registry/refract"');
    expect(text).toContain('"colors.brand": true;');
    expect(text).toContain('"colors.brand.darker": true;');
    expect(text).toContain('"animation.keyframes.spin": true;');
  });

  it("ref() then accepts the theme's paths and rejects the rest", async () => {
    const { text } = await build({ colors: { brand: "#3366ff" } });
    const errors = typecheck({
      "theme-paths.d.ts": text,
      "use.ts": [
        'import { ref } from "@theme-registry/refract";',
        'export const ok = ref("colors.brand.light");',
        'export const bad = ref("colors.brnd");',
        'const computed: string = "colors" + ".brand";',
        "export const dynamic = ref(computed);",
      ].join("\n"),
    });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"colors.brnd"');
  });

  it("without types, nothing is written", async () => {
    const dir = mkdtempSync(join(tmpdir(), "refract-types-"));
    const refract = pathToFileURL(join(refractDir, "dist", "index.esm.js")).href;
    writeFileSync(join(dir, "theme.config.mjs"), `import { createNoopAdapter } from ${JSON.stringify(refract)};\nexport default { raw: { colors: { brand: "#3366ff" } }, targets: [{ adapter: createNoopAdapter(), outDir: "dist" }] };`);
    expect((await runBuild({ cwd: dir })).types).toBeUndefined();
  });
});

describe("refract create writes a theme defineTheme accepts (§43)", () => {
  const answers = [
    { seed: "#3366ff" },
    { seed: "#e64980", brandCount: 5, mode: "auto" as const, semantics: true, neutral: true, shadows: true },
    { seed: "oklch(60% 0.15 150)", brandCount: 1, semantics: false, neutral: false, shadows: false, contrast: "none" as const },
  ];
  for (const a of answers) {
    it(`seed ${a.seed}`, () => {
      const dir = mkdtempSync(join(tmpdir(), "refract-create-"));
      const result = runCreate({ ...a, cwd: dir, format: "ts", packageName: "@theme-registry/refract" });
      const source = readFileSync(result.path, "utf8");
      expect(source).toContain("export const raw = defineTheme(");
      expect(typecheck({ "theme.raw.ts": source })).toEqual([]);
    });
  }
});
