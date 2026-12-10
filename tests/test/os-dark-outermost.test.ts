/**
 * §32 — with a nesting order, the theme on the root (the OS preference, or `data-theme` on `<html>`) is still
 * around every mode: a palette ordered outside the theme, set on a wrapper, gets the dark values on a dark OS.
 */
import { describe, expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";

const css = (raw: unknown): string =>
  (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as { css: string }).css;

const raw = {
  modes: { theme: ["dark", "light"], palette: ["standard", "pastel"], nesting: ["palette", "theme"] },
  colors: {
    step: { base: "#8d5bed", modes: [{ mode: "palette.pastel", base: "#c9b2ff" }] },
    deep: { base: "#270055", modes: [{ mode: "palette.pastel", base: "#2b0051" }] },
    raised: { base: { ref: "colors.step" }, modes: [{ mode: "dark", base: { ref: "colors.deep" } }] },
  },
};

describe("the theme on the root is the outermost mode (`modes.nesting`)", () => {
  const out = css(raw);
  const pastel = '[data-palette="pastel"] {\n  --df-colors-step';

  it("a palette subtree takes the OS-dark value, after its own block", () => {
    const os = '@media (prefers-color-scheme: dark) {\n  :where(:root:not([data-theme="light"])) [data-palette="pastel"]:not(:where([data-theme])) {\n    --df-colors-raised: var(--df-colors-deep);';
    expect(out).toContain(os);
    expect(out.indexOf(os)).toBeGreaterThan(out.indexOf(pastel));
  });

  it("and the dark value of `data-theme` on <html>", () => {
    expect(out).toContain(':where(:root[data-theme="dark"]) [data-palette="pastel"]:not(:where([data-theme])) {\n  --df-colors-raised: var(--df-colors-deep);');
  });

  it("an element that sets the theme itself is left to its own block (same specificity as the palette)", () => {
    expect(out).not.toMatch(/\[data-palette="pastel"\]:not\(\[data-theme\]\)/);
    // the theme's own attribute blocks come after the palette's combinations, so they win on a shared element
    const dark = ':root[data-theme="dark"], [data-theme="dark"] {';
    expect(out.indexOf(dark)).toBeGreaterThan(out.lastIndexOf(":not(:where([data-theme]))"));
  });

  it("a mode nested inside the theme is unchanged", () => {
    const inner = css({ ...raw, modes: { ...raw.modes, nesting: ["theme", "palette"] } });
    expect(inner).not.toContain(":not(:where([data-theme]))");
    expect(inner).toContain(':where(:root:not([data-theme="light"])) [data-palette="pastel"]');
  });

  it("without `nesting`: as before", () => {
    const { nesting: _, ...modes } = raw.modes;
    expect(css({ ...raw, modes })).not.toContain(":not(:where([data-theme]))");
  });
});
