/**
 * §33 — `colorScheme: "light-dark"` (CSS, SCSS) and a build target's `trimComponents`.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";

const palette = {
  colors: {
    violet: "#703acb",
    accent: { base: { ref: "colors.violet" }, modes: [{ mode: "dark", base: "#b197fc" }] },
    text: { base: { ref: "colors.accent" } },
    danger: { base: "#c92a2a", modes: [{ mode: "tone.danger", base: "#e03131" }] },
  },
  components: { recipes: { card: { root: { css: { color: { ref: "colors.text" }, background: { ref: "colors.accent" } } } } } },
};

describe('colorScheme: "light-dark"', () => {
  const css = createTheme(palette, { adapter: createCssAdapter({ prefix: "df", colorScheme: "light-dark" }) }).css;

  it("each themed colour once, as its light/dark pair; color-scheme on the root and the theme attribute", () => {
    expect(css).toContain("--df-colors-accent: light-dark(var(--df-colors-violet), rgb(177, 151, 252));");
    expect(css).toMatch(/:root \{\s+color-scheme: light dark;/);
    expect(css).toMatch(/\[data-theme="dark"\] \{\s+color-scheme: dark;\s+\}/);
    expect(css).toMatch(/\[data-theme="light"\] \{\s+color-scheme: light;\s+\}/);
  });

  it("no OS block and no dark copies; other modes stay attribute blocks", () => {
    expect(css).not.toContain("prefers-color-scheme");
    expect(css.match(/--df-colors-accent:/g)).toHaveLength(1);
    expect(css).toMatch(/\[data-tone="danger"\] \{\s+--df-colors-danger:/);
  });

  it("a theme value other than light and dark fails", () => {
    const raw = { modes: { theme: ["dark", "light", "dim"] }, colors: { accent: { base: "#703acb", modes: [{ mode: "dim", base: "#333333" }] } } };
    expect(() => createTheme(raw, { adapter: createCssAdapter({ colorScheme: "light-dark" }) }).css).toThrow(/light and dark; the theme mode also has "dim"/);
  });

  it("off by default", () => {
    expect(createTheme(palette, { adapter: createCssAdapter({ prefix: "df" }) }).css).not.toContain("light-dark(");
  });

  it("SCSS: a light-dark colour and every var that reads it stay custom properties", () => {
    const { scss } = createTheme(palette, { adapter: createScssAdapter({ prefix: "df", colorScheme: "light-dark" }) });
    expect(scss).toContain("$df-colors-accent: var(--df-colors-accent);");
    expect(scss).toContain("$df-colors-text: var(--df-colors-text);");
    expect(scss).toContain("--df-colors-accent: light-dark(var(--df-colors-violet), rgb(177, 151, 252));");
    expect(scss).toMatch(/:root \{\s+color-scheme: light dark;/);
  });
});

describe("trimComponents", () => {
  const raw = {
    colors: { accent: "#703acb" },
    components: {
      recipes: {
        button: { solid: { css: { color: "red" } }, ghost: { css: { color: "blue" } } },
        card: { root: { css: { padding: "8px" } } },
        rating: {
          root: { css: { display: "flex" } },
          star: { css: { color: "gold" }, states: [{ within: "components:card.root", state: "hover", css: { color: "orange" } }] },
        },
      },
    },
  };

  const build = async (trimComponents: boolean, page: string, adapter = createCssAdapter({ prefix: "df" })) => {
    const dir = mkdtempSync(join(tmpdir(), "refract-trim-"));
    try {
      writeFileSync(join(dir, "page.html"), page);
      const outDir = join(dir, "out");
      await emitTheme({ raw: raw as never, adapter, outDir, content: ["page.html"], contentRoot: dir, trimComponents });
      return readFileSync(join(outDir, adapter.name === "scss" ? "theme.scss" : "theme.css"), "utf8");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("off: every component, whatever the content", async () => {
    const css = await build(false, '<b class="df-components-button-solid"></b>');
    expect(css).toContain(".df-components-card-root");
  });

  it("on: a component used in the content is written whole; the rest go", async () => {
    const css = await build(true, '<b class="df-components-button-solid"></b>');
    expect(css).toContain(".df-components-button-solid");
    expect(css).toContain(".df-components-button-ghost"); // every variant of a used component
    expect(css).not.toContain(".df-components-card-root");
    expect(css).not.toContain(".df-components-rating");
  });

  it("a `within` rule naming a component that isn't used goes with it", async () => {
    const css = await build(true, '<b class="df-components-rating-root"></b>');
    expect(css).toContain(".df-components-rating-star {");
    expect(css).not.toContain(".df-components-card-root");
    const both = await build(true, '<b class="df-components-rating-root df-components-card-root"></b>');
    expect(both).toContain(".df-components-card-root:hover .df-components-rating-star");
  });

  it("SCSS too", async () => {
    const scss = await build(true, '<b class="df-components-card-root"></b>', createScssAdapter({ prefix: "df" }));
    expect(scss).toContain(".df-components-card-root");
    expect(scss).not.toContain(".df-components-button-solid");
  });
});
