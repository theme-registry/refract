/**
 * A build config's `parent`: `raw` holds only the changes, merged over the parent with `extendTheme`.
 * The parent is a raw theme object, a relative module, or an installed package (ESM-only included).
 */
import { afterAll, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/build/config";
import { runBuild } from "../src/build/buildCommand";

const tmpDirs: string[] = [];
const makeTmp = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "refract-parent-"));
  tmpDirs.push(dir);
  return dir;
};
afterAll(() => tmpDirs.forEach(d => rmSync(d, { recursive: true, force: true })));

const STUB_ADAPTER =
  `export const stub = {\n` +
  `  name: "stub", version: 1,\n` +
  `  bind: () => ({\n` +
  `    recipeName: () => "", renderRecipe: () => "", renderVariables: () => "",\n` +
  `    join: (parts) => parts.join(""),\n` +
  `    emit: () => ({ files: { "theme.css": ":root{}\\n" } }),\n` +
  `  }),\n` +
  `};\n`;

const PARENT_RAW = {
  colors: {
    primary: { base: "#4dabf7", text: "#fff", variants: { dark: "#1c7ed6" } },
    accent: "#e64980",
    recipes: { solid: { accent: { background: "accent" } } },
  },
};

const writeConfig = (dir: string, parent: string, raw: unknown) => {
  writeFileSync(join(dir, "stub.mjs"), STUB_ADAPTER);
  writeFileSync(
    join(dir, "theme.config.mjs"),
    `import { stub } from "./stub.mjs";\n` +
      `export default { parent: ${parent}, raw: ${JSON.stringify(raw)}, targets: [{ adapter: stub, outDir: "out" }] };\n`,
  );
};

describe("config parent", () => {
  it("merges raw over a relative module's `raw` export, to any depth", async () => {
    const dir = makeTmp();
    writeFileSync(join(dir, "base.raw.mjs"), `export const raw = ${JSON.stringify(PARENT_RAW)};\n`);
    writeConfig(dir, `"./base.raw.mjs"`, { colors: { primary: { base: "#e8590c" } } });
    const { config, removed } = await loadConfig({ cwd: dir });
    expect(config.raw).toEqual({
      colors: { ...PARENT_RAW.colors, primary: { base: "#e8590c", text: "#fff", variants: { dark: "#1c7ed6" } } },
    });
    expect(removed).toEqual([]);
    expect("parent" in config).toBe(false);
  });

  it("reads an installed ESM-only package's default export", async () => {
    const dir = makeTmp();
    const pkg = join(dir, "node_modules", "@acme", "theme");
    mkdirSync(join(pkg, "dist"), { recursive: true });
    writeFileSync(
      join(pkg, "package.json"),
      JSON.stringify({ name: "@acme/theme", type: "module", exports: { ".": { import: "./dist/raw.js" } } }),
    );
    writeFileSync(join(pkg, "dist", "raw.js"), `export default ${JSON.stringify(PARENT_RAW)};\n`);
    writeConfig(dir, `"@acme/theme"`, { colors: { accent: "#111111" } });
    const { config } = await loadConfig({ cwd: dir });
    expect((config.raw as typeof PARENT_RAW).colors.accent).toBe("#111111");
    expect((config.raw as typeof PARENT_RAW).colors.primary.base).toBe("#4dabf7");
  });

  it("takes a raw theme object", async () => {
    const dir = makeTmp();
    writeConfig(dir, JSON.stringify(PARENT_RAW), { colors: { accent: null, recipes: null } });
    const { config, removed } = await loadConfig({ cwd: dir });
    expect(Object.keys((config.raw as typeof PARENT_RAW).colors)).toEqual(["primary"]);
    expect(removed).toEqual(["colors.accent", "colors.recipes"]);
  });

  it("fails the build when the child removes something still referenced, naming what it removed", async () => {
    const dir = makeTmp();
    writeConfig(dir, JSON.stringify(PARENT_RAW), { colors: { accent: null } });
    // a colours recipe name that is no longer a token would otherwise pass through as CSS (`background: accent`)
    await expect(runBuild({ cwd: dir })).rejects.toThrow(
      "colors solid.accent: background still references 'colors.accent', which the child theme removed",
    );
  });

  it("says when the package isn't installed", async () => {
    const dir = makeTmp();
    writeConfig(dir, `"@acme/missing"`, {});
    await expect(loadConfig({ cwd: dir })).rejects.toThrow(/parent "@acme\/missing" can't be found/);
  });
});
