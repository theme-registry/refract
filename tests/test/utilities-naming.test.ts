/**
 * Utility classes, release 2 (§28):
 * - `naming.className` gets `kind: "utility"` with the class's family, token, state and breakpoint;
 * - `shortNames()` (`@theme-registry/refract/naming`): `df-p-md`, `df-md-p-lg`, `df-hover-bg-accent`,
 *   `df-rounded`, `df-flex`, recipes `df-card-root`; `rename`, `recipes: false`; collisions fail;
 * - the build's `content` scan keeps only the utility classes an app's files use, plus `keep`.
 */
import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme } from "@theme-registry/refract";
import { emitTheme, runBuild, utilityFilter } from "@theme-registry/refract/build";
import { shortNames } from "@theme-registry/refract/naming";
import type { NamingOverrides } from "@theme-registry/refract/adapter-kit";
import { createCssAdapter } from "@theme-registry/refract-css";

const raw = {
  breakpoints: { xs: 0, md: 768 },
  colors: { accent: { base: "#703acb", variants: { hover: "#5a2fa8" } } },
  layout: { spacing: { base: 16, variants: { sm: 8, lg: 24 } } },
  borders: { radius: { base: 8, variants: { sm: 4 } } },
  components: { recipes: { card: { root: { css: { padding: "4px" } } } } },
  utilities: {
    spacing: { families: ["padding", "padding-x"], breakpoints: ["padding"] },
    colors: { families: ["background"], states: ["hover"] },
    borders: { families: ["rounded"] },
    layout: { families: ["display"] },
  },
};

const cssOf = (naming?: NamingOverrides, theme: Record<string, unknown> = raw): string =>
  (createTheme(theme as never, { adapter: createCssAdapter({ prefix: "df", naming }) }) as unknown as { css: string }).css;

describe("naming.className for utilities", () => {
  it("gets kind \"utility\" with family, token, state and breakpoint", () => {
    const seen: unknown[] = [];
    cssOf({
      className(address, defaults) {
        if (address.kind === "utility") seen.push(address.utility);
        return defaults.name;
      },
    });
    expect(seen).toContainEqual({ family: "padding", token: "sm" });
    expect(seen).toContainEqual({ family: "background", token: "accent", state: "hover" });
    expect(seen).toContainEqual({ family: "padding", token: "lg", breakpoint: "md" });
  });
});

describe("shortNames()", () => {
  it("shortens utilities and recipes; variables keep their full names", () => {
    const css = cssOf(shortNames());
    expect(css).toContain(".df-p-sm {\n  padding: var(--df-layout-spacing-sm);\n}");
    expect(css).toContain(".df-px-lg {\n  padding-inline: var(--df-layout-spacing-lg);\n}");
    expect(css).toContain(".df-p {\n  padding: var(--df-layout-spacing);\n}");
    expect(css).toContain(".df-bg-accent-hover {");
    expect(css).toContain(".df-hover-bg-accent:hover {");
    expect(css).toContain("  .df-md-p-lg {\n    padding: var(--df-layout-spacing-lg);\n  }");
    expect(css).toContain(".df-rounded {\n  border-radius: var(--df-borders-radius);\n}");
    expect(css).toContain(".df-rounded-sm {");
    expect(css).toContain(".df-flex {\n  display: flex;\n}");
    expect(css).toContain(".df-hidden {\n  display: none;\n}");
    expect(css).toContain(".df-card-root {");
    expect(css).not.toContain("df-utilities-");
  });

  it("`rename` and `recipes: false`", () => {
    const css = cssOf(shortNames({ recipes: false, rename: { "padding-x": "pi" } }));
    expect(css).toContain(".df-pi-lg {");
    expect(css).toContain(".df-components-card-root {");
  });

  it("two classes with the same short name fail the build", () => {
    expect(() => cssOf(shortNames({ rename: { "padding-x": "p" } }))).toThrow(/class name "df-p" is produced by both "utility:utilities.padding.base" and "utility:utilities.padding-x.base"/);
  });
});

describe("the content scan", () => {
  const plan = { type: "split", file: "styles.css", variables: "variables.css", utilities: "utilities.css" };

  const build = async (options: Record<string, unknown>, files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), "content-"));
    try {
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(join(root, name, ".."), { recursive: true });
        writeFileSync(join(root, name), text);
      }
      const outDir = join(root, "dist");
      await emitTheme({ raw: raw as never, outDir, adapter: createCssAdapter({ prefix: "df", naming: shortNames() }), emit: plan as never, contentRoot: root, ...options });
      return { utilities: readFileSync(join(outDir, "utilities.css"), "utf8"), styles: readFileSync(join(outDir, "styles.css"), "utf8") };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  it("keeps only the utility classes the files use, by exact name", async () => {
    const { utilities, styles } = await build(
      { content: ["src/**/*.{html,tsx}"] },
      {
        "src/app/Card.tsx": `export const Card = () => <div className="df-p-sm df-md-p-lg df-hover-bg-accent df-card-root" />;`,
        "src/index.html": `<main class="df-flex">df-p</main>`,
        "notes.md": "df-rounded",
      },
    );
    expect(utilities.match(/\.df-[\w-]+/g)).toEqual([".df-p", ".df-p-sm", ".df-flex", ".df-hover-bg-accent", ".df-md-p-lg"]);
    expect(styles).toContain(".df-card-root {");
  });

  it("`keep` adds classes built at run time", async () => {
    const { utilities } = await build({ content: ["src/**/*.tsx"], keep: ["df-rounded-sm"] }, { "src/a.tsx": "df-px-sm" });
    expect(utilities.match(/\.df-[\w-]+/g)).toEqual([".df-px-sm", ".df-rounded-sm"]);
  });

  it("without content or keep, every class", () => {
    expect(utilityFilter(undefined, undefined)).toBeUndefined();
  });
});

describe("content in theme.config and --content", () => {
  /** A stub adapter that writes which of two class names the build keeps. */
  const STUB = `export const stub = {
  name: "stub", version: 1,
  bind: (model, ctx) => ({
    recipeName: () => "", renderRecipe: () => "", renderVariables: () => "", join: (p) => p.join(""),
    emit: () => ({ files: { "kept.txt": ["df-p-sm", "df-p-lg"].filter(n => !ctx.keepClass || ctx.keepClass(n)).join(" ") } }),
  }),
};
`;

  const project = (target: string) => {
    const dir = mkdtempSync(join(tmpdir(), "content-config-"));
    mkdirSync(join(dir, "theme"));
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "theme", "stub.mjs"), STUB);
    writeFileSync(join(dir, "theme", "theme.config.mjs"), `import { stub } from "./stub.mjs";\nexport default { raw: {}, targets: [{ adapter: stub, outDir: "dist"${target} }] };\n`);
    writeFileSync(join(dir, "src", "a.html"), `<p class="df-p-sm">`);
    return dir;
  };

  it("target globs are read from the config file's folder", async () => {
    const dir = project(`, content: ["../src/*.html"]`);
    try {
      await runBuild({ cwd: join(dir, "theme") });
      expect(readFileSync(join(dir, "theme", "dist", "kept.txt"), "utf8")).toBe("df-p-sm");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("--content globs are read from the working directory", async () => {
    const dir = project("");
    try {
      await runBuild({ cwd: dir, configPath: join(dir, "theme", "theme.config.mjs"), content: ["src/*.html"] });
      expect(readFileSync(join(dir, "theme", "dist", "kept.txt"), "utf8")).toBe("df-p-sm");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
