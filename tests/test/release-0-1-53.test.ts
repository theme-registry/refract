/**
 * The fixes collected for one release (§30, 2026-12-10):
 * - OS dark × a non-theme mode: a moded subtree keeps the OS-dark value of a var it copies;
 * - a breakpoint entry's dotted `ref` links to that token's variable;
 * - a top-level `{ ref }` next to `variants` / `modes` fails instead of dropping them;
 * - a variant inherits the property's extras (`text`) as aliases; a palette `text` may be a `{ ref }`;
 * - SCSS: a moded token is a CSS custom property, its blocks next to the `$variables`.
 */
import { describe, expect, it } from "vitest";
import { createTheme, ref } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { createCssAdapter, scopeVariableSelector } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const css = (raw: unknown, options: Record<string, unknown> = {}): string =>
  (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df", ...options }) }) as unknown as { css: string }).css;

describe("OS dark × a non-theme mode", () => {
  const raw = {
    modes: { theme: ["dark", "light"], palette: ["standard", "pastel"] },
    colors: {
      accent: { base: "#8d5bed", modes: [{ mode: "palette.pastel", modifiers: [{ lighten: 20 }] }] },
      fill: { base: { ref: "colors.accent" }, modes: [{ mode: "dark", base: "#222222" }] },
    },
  };

  it("a pastel subtree keeps the OS-dark value of the var it re-declares, after the plain copy", () => {
    const out = css(raw);
    const os = `@media (prefers-color-scheme: dark) {\n  :where(:root:not([data-theme="light"])) [data-palette="pastel"] {\n    --df-colors-fill: rgb(34, 34, 34);`;
    expect(out).toContain(os);
    expect(out.indexOf(os)).toBeGreaterThan(out.indexOf('[data-palette="pastel"] {\n  --df-colors-accent'));
    // An explicit theme around the subtree still outranks it.
    expect(out).toContain('[data-theme="light"] [data-palette="pastel"], [data-theme="light"][data-palette="pastel"]');
  });

  it("a theme with no OS block is unchanged", () => {
    expect(css({ ...raw, colors: { ...raw.colors, fill: { base: { ref: "colors.accent" } } } })).not.toContain(":where(");
  });

  it("scoped: the mode around the scope, on the root, inside it, or on it", () => {
    expect(scopeVariableSelector(':where(:root:not([data-theme="light"])) [data-palette="pastel"]', ".b")).toBe(
      ':where(:root:not([data-theme="light"]) [data-palette="pastel"]) .b, ' +
        ':where(:root:not([data-theme="light"])[data-palette="pastel"]) .b, ' +
        ':where(:root:not([data-theme="light"])) .b [data-palette="pastel"], ' +
        ':where(:root:not([data-theme="light"])) .b[data-palette="pastel"]',
    );
  });
});

describe("a breakpoint entry's dotted ref", () => {
  it("links to that token's variable", () => {
    const out = css({ colors: { accent: "#703acb", other: "#00ff00", fill: { base: { ref: "colors.accent" }, responsive: [{ breakpoint: "md", ref: "colors.other" }] } } });
    expect(out).toContain("--df-colors-fill: var(--df-colors-other);");
    expect(out).not.toContain("fill-colors-other");
  });

  it("a bare name still swaps to the property's own variant", () => {
    const out = css({ colors: { fill: { base: "#703acb", variants: { soft: "#eeeeee" }, responsive: [{ breakpoint: "md", ref: "soft" }] } } });
    expect(out).toContain("--df-colors-fill: var(--df-colors-fill-soft);");
  });
});

describe("a top-level { ref } with siblings", () => {
  it("fails, naming the base: { ref } form", () => {
    expect(() => css({ colors: { accent: "#703acb", tone: { ref: "colors.accent", modes: [{ mode: "dark", base: "#000000" }] } } }))
      .toThrow(/colors\.tone: a top-level \{ ref \}.*"modes".*base: \{ ref: "colors\.accent" \}/s);
  });

  it("alone, and as base: { ref }, still alias", () => {
    expect(css({ colors: { accent: "#703acb", tone: { ref: "colors.accent" } } })).toContain("--df-colors-tone: var(--df-colors-accent);");
    const out = css({ colors: { accent: "#703acb", tone: { base: { ref: "colors.accent" }, modes: [{ mode: "dark", base: "#000000" }] } } });
    expect(out).toContain('[data-theme="dark"] {\n  --df-colors-tone: rgb(0, 0, 0);');
  });
});

describe("a variant inherits the property's extras", () => {
  const raw = {
    colors: {
      other: "#00ff00",
      accent: {
        base: "#703acb",
        text: "#ffffff",
        modes: [{ mode: "dark", text: "#eeeeee" }],
        variants: { onlyText: { text: "#000000" }, onlyBase: { base: "#1c7ed6" }, alias: { ref: "colors.other" } },
      },
    },
  };

  it("as an alias of the property's, so it follows modes", () => {
    const out = css(raw);
    expect(out).toContain("--df-colors-accent-onlybase-text: var(--df-colors-accent-text);");
    expect(out).toContain("--df-colors-accent-onlytext-text: rgb(0, 0, 0);");
    expect(out).not.toContain("--df-colors-accent-alias-text"); // an alias variant inherits nothing
    expect(out).not.toContain("--df-colors-accent-light-text"); // nor a generated step
    const theme = createTheme(raw as never, { adapter: createCssAdapter() });
    expect(theme.resolveToken("colors.accent.onlyBase.text")).toBe("rgb(255, 255, 255)");
  });

  it("a palette text may be a { ref }", () => {
    const out = css({ colors: { other: "#00ff00", accent: { base: "#703acb", text: { ref: "colors.other" } } } });
    expect(out).toContain("--df-colors-accent-text: var(--df-colors-other);");
  });

  it("a recipe can read an inherited text", () => {
    const out = css({ ...raw, components: { recipes: { b: { root: { css: { color: ref("colors.accent.onlyBase.text") } } } } } });
    expect(out).toContain("color: var(--df-colors-accent-onlybase-text);");
  });
});

describe("SCSS: moded tokens in the tree-shaken partial", () => {
  it("a moded token reads its var, and the blocks bring the vars it reads", async () => {
    const raw = {
      modes: { theme: ["dark", "light"], palette: ["standard", "pastel"] },
      colors: {
        ink: "#111111",
        accent: { base: "#8d5bed", modes: [{ mode: "palette.pastel", modifiers: [{ lighten: 20 }] }] },
        fill: { base: { ref: "colors.accent" }, modes: [{ mode: "dark", base: "#222222" }] },
      },
      components: { recipes: { button: { solid: { css: { background: ref("colors.fill"), color: ref("colors.ink") } } } } },
    };
    const outDir = mkdtempSync(join(tmpdir(), "scss-modes-"));
    try {
      const { files } = await emitTheme({ raw: raw as never, outDir, adapter: createScssAdapter({ prefix: "df" }), emit: { type: "components", inline: false, variables: "variables.scss" } as never });
      const partial = readFileSync(files.find(f => f.endsWith("_variables.scss"))!, "utf8");
      expect(partial).toContain("$df-colors-fill: var(--df-colors-fill);");
      expect(partial).toContain("$df-colors-ink: rgb(17, 17, 17);");
      expect(partial).toContain(":root {\n  --df-colors-accent: rgb(141, 91, 237);\n  --df-colors-fill: var(--df-colors-accent);\n}");
      expect(partial).toContain('[data-palette="pastel"] {\n  --df-colors-accent: rgb(195, 175, 255);');
      expect(partial).toContain(':root[data-theme="dark"], [data-theme="dark"] {\n  --df-colors-fill: rgb(34, 34, 34);');
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe("resolveToken follows the adapter's colorFormat", () => {
  const raw = { colors: { violet: { base: "#703acb", steps: [] } } };
  it("hex, oklch, rgb by default, and a { format } override", () => {
    const hex = createTheme(raw as never, { adapter: createCssAdapter({ colorFormat: "hex" }) });
    expect(hex.resolveToken("colors.violet")).toBe("#703acb");
    expect(hex.resolveToken("colors.violet", { format: "rgb" })).toBe("rgb(112, 58, 203)");
    expect(createTheme(raw as never, { adapter: createCssAdapter() }).resolveToken("colors.violet")).toBe("rgb(112, 58, 203)");
    expect(createTheme(raw as never, { adapter: createCssAdapter({ colorFormat: "oklch" }) }).resolveToken("colors.violet")).toMatch(/^oklch\(/);
    expect(createTheme(raw as never, { adapter: createScssAdapter() }).resolveToken("colors.violet", { format: "hex" })).toBe("#703acb");
  });

  it("matches the CSS the theme writes; a non-colour passes through", () => {
    const theme = createTheme({ ...raw, layout: { spacing: { base: 4 } } } as never, { adapter: createCssAdapter({ prefix: "df", colorFormat: "hex" }) });
    expect((theme as unknown as { css: string }).css).toContain(`--df-colors-violet: ${theme.resolveToken("colors.violet")};`);
    expect(typeof theme.resolveToken("layout.spacing")).toBe("number");
  });
});

describe("modes nesting order (`modes.nesting`)", () => {
  const raw = {
    modes: { nesting: ["theme", "palette", "tone"] },
    colors: {
      violet: "#8d5bed",
      gray: "#868e96",
      accent: { base: { ref: "colors.violet" }, modes: [{ mode: "palette.pastel", modifiers: [{ lighten: 20 }] }] },
      border: { base: { ref: "colors.gray" }, modes: [{ mode: "dark", ref: "colors.accent" }] },
      role: { base: { ref: "colors.accent" }, modes: [{ mode: "dark", base: "#222222" }] },
      fill: { base: { ref: "colors.role" }, modes: [{ mode: "tone.danger", base: "#e03131" }] },
    },
  };

  it("combines only outer around inner, at the inner mode's weight", () => {
    const out = css(raw);
    expect(out).toContain(':where([data-theme="dark"]) [data-palette="pastel"], [data-palette="pastel"]:where([data-theme="dark"]) {');
    expect(out).not.toMatch(/\[data-palette="pastel"\] \[data-theme=/); // never an inner mode around an outer one
    expect(out).not.toMatch(/\[data-tone="[a-z]+"\] \[data-palette/);
    expect(out).not.toMatch(/\] \[[^\]]+\] \[/); // never three deep
  });

  it("a var whose outer-mode value reaches the inner mode follows it (dark border → accent, moved by the palette)", () => {
    const out = css(raw);
    const block = out.slice(out.indexOf(':where([data-theme="dark"]) [data-palette="pastel"]'));
    expect(block.slice(0, block.indexOf("}"))).toContain("--df-colors-border: var(--df-colors-accent);");
  });

  it("an inner mode's block comes after the combinations, so it wins on a shared element", () => {
    const out = css(raw);
    expect(out.indexOf('[data-tone="danger"] {')).toBeGreaterThan(out.lastIndexOf(":where([data-theme="));
  });

  it("without `nesting`: every order, as before", () => {
    const { modes, ...plain } = raw;
    void modes;
    expect(css(plain)).toContain('[data-theme="dark"] [data-palette="pastel"], [data-theme="dark"][data-palette="pastel"]');
  });

  it("the Model carries it; the registry checks it", () => {
    const theme = createTheme(raw as never, { adapter: createCssAdapter() });
    expect(theme.model.modeNesting).toEqual(["theme", "palette", "tone"]);
    expect(() => css({ ...raw, modes: { tone: ["danger"], nesting: ["theme", "palette"] } })).toThrow(/`nesting` names 'palette', which isn't a mode here/);
    expect(() => css({ ...raw, modes: { nesting: ["tone", "tone"] } })).toThrow(/names a mode twice/);
  });

  it("a scoped child maps a combination to every place around, on and inside the scope", () => {
    expect(scopeVariableSelector(':where([data-theme="dark"]) [data-palette="pastel"], [data-palette="pastel"]:where([data-theme="dark"])', ".b")).toBe(
      ':where([data-theme="dark"] [data-palette="pastel"]) .b, :where([data-palette="pastel"]:where([data-theme="dark"])) .b, ' +
        ':where([data-theme="dark"]) .b[data-palette="pastel"], :where([data-theme="dark"]) .b [data-palette="pastel"], ' +
        '.b[data-palette="pastel"]:where([data-theme="dark"]), .b:where([data-theme="dark"]) [data-palette="pastel"], ' +
        '.b :where([data-theme="dark"]) [data-palette="pastel"], .b [data-palette="pastel"]:where([data-theme="dark"])',
    );
  });
});

describe("a mode's modifiers on an aliased colour", () => {
  it("derive from the alias's target instead of failing", () => {
    const out = css({ colors: { violet: "#8d5bed", accent: { base: { ref: "colors.violet" }, modes: [{ mode: "palette.pastel", modifiers: [{ lighten: 20 }] }] } } });
    expect(out).toContain("--df-colors-accent: var(--df-colors-violet);");
    expect(out).toContain('[data-palette="pastel"] {\n  --df-colors-accent: rgb(195, 175, 255);');
  });
});
