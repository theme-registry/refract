/**
 * Utility classes in SCSS (§28, release 3):
 * - the `naming` option (the CSS adapter's `NamingOverrides`), so `shortNames()` works; collisions fail;
 * - with `layer`, the theme in `<layer>.components` and the utilities in `<layer>.utilities`;
 * - `split` and `components` emit take a `utilities` file; the build's `content` scan applies;
 * - a theme without utilities, and an adapter without `naming`, build as before.
 */
import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { shortNames } from "@theme-registry/refract/naming";
import { createScssAdapter } from "@theme-registry/refract-scss";

const raw = {
  breakpoints: { xs: 0, md: 768 },
  colors: { accent: "#703acb" },
  layout: { spacing: { base: 16, variants: { sm: 8 } } },
  components: { recipes: { card: { root: { css: { padding: "4px" } } } } },
  utilities: { spacing: { families: ["padding"], breakpoints: true }, colors: { families: ["background"], include: ["accent"] } },
};

type ScssOptions = Parameters<typeof createScssAdapter>[0];
const scssOf = (options: ScssOptions = {}, theme: Record<string, unknown> = raw): string =>
  (createTheme(theme as never, { adapter: createScssAdapter({ prefix: "df", ...options }) }) as unknown as { scss: string }).scss;

const emit = async (plan: Record<string, unknown>, options: ScssOptions = {}, extra: Record<string, unknown> = {}) => {
  const outDir = mkdtempSync(join(tmpdir(), "scss-utilities-"));
  try {
    const { files } = await emitTheme({ raw: raw as never, outDir, adapter: createScssAdapter({ prefix: "df", ...options }), emit: plan as never, ...extra });
    return Object.fromEntries(files.map(f => [f.slice(outDir.length + 1), readFileSync(f, "utf8")]));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
};

describe("SCSS naming", () => {
  it("shortNames() renames utilities and recipes", () => {
    const scss = scssOf({ naming: shortNames() });
    expect(scss).toContain(".df-p-sm {\n  padding: $df-layout-spacing-sm;\n}");
    expect(scss).toContain(".df-md-p-sm {\n  @media (min-width: 768px) {");
    expect(scss).toContain(".df-bg-accent {");
    expect(scss).toContain(".df-card-root {");
    expect(scss).not.toContain("df-utilities-");
  });

  it("a collision fails the build", () => {
    const naming = { className: (address: { kind: string }, defaults: { name: string }) => (address.kind === "utility" ? "df-same" : defaults.name) };
    expect(() => scssOf({ naming })).toThrow(/class name "df-same" is produced by both "utility:utilities.padding.base" and "utility:utilities.padding.sm"/);
  });

  it("without `naming`, the built-in names", () => {
    expect(scssOf()).toContain(".df-utilities-padding-sm {");
  });
});

describe("SCSS layers and files", () => {
  it("with a layer: two sublayers in order", () => {
    const scss = scssOf({ layer: "diffract" });
    // `$variables` first, outside the layers: Sass scopes a variable to its block.
    expect(scss.startsWith("$df-colors-accent: ")).toBe(true);
    expect(scss).toContain("\n\n@layer diffract.components, diffract.utilities;\n\n@layer diffract.components {\n");
    expect(scss).toContain("}\n\n@layer diffract.utilities {\n  .df-utilities-padding-base {");
  });

  it("a theme without utilities keeps one layer", () => {
    const { utilities: _, ...theme } = raw;
    expect(scssOf({ layer: "diffract" }, theme).startsWith("@layer diffract {\n")).toBe(true);
  });

  it("split: the utilities file @uses the variables partial", async () => {
    const files = await emit({ type: "split", file: "styles.scss", variables: "variables.scss", utilities: "utilities.scss" }, { layer: "diffract" });
    expect(files["utilities.scss"]).toMatch(/^@use "variables" as \*;\n\n@layer diffract\.components, diffract\.utilities;\n\n@layer diffract\.utilities \{/);
    expect(files["styles.scss"]).not.toContain("df-utilities");
  });

  it("components: the utilities file, baked or with its variables in the partial", async () => {
    const inline = await emit({ type: "components", utilities: "utilities.scss" });
    expect(inline["utilities.scss"]).toContain(".df-utilities-padding-sm {\n  padding: 8px;\n}");

    const vars = await emit({ type: "components", inline: false, utilities: "utilities.scss" });
    expect(vars["utilities.scss"]).toMatch(/^@use "variables" as \*;/);
    expect(vars["_variables.scss"]).toContain("$df-layout-spacing-sm: 8px;");
  });

  it("the content scan keeps only the classes the files use", async () => {
    const root = mkdtempSync(join(tmpdir(), "scss-content-"));
    try {
      mkdirSync(join(root, "src"));
      writeFileSync(join(root, "src", "a.html"), `<p class="df-p-sm df-md-p">`);
      const files = await emit({ type: "single" }, { naming: shortNames() }, { content: ["src/*.html"], contentRoot: root });
      const scss = files["theme.scss"];
      expect(scss.match(/\.df-(p|md-p|bg)[\w-]*/g)).toEqual([".df-p-sm", ".df-md-p"]);
      expect(scss).toContain(".df-card-root {");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("JSON", () => {
  it("lists the utility classes as rule-sets", async () => {
    const { createJsonAdapter } = await import("@theme-registry/refract-json");
    const json = (createTheme(raw as never, { adapter: createJsonAdapter() }) as unknown as { json: unknown }).json;
    const ruleSets = (json as { ruleSets: Record<string, { kind?: string; utility?: unknown }> }).ruleSets;
    expect(ruleSets["utilities.padding.sm"]).toMatchObject({ kind: "utility", utility: { family: "padding", token: "sm" } });
    expect(ruleSets["utilities.md-padding.sm"]).toMatchObject({ utility: { family: "padding", token: "sm", breakpoint: "md" } });
  });
});
