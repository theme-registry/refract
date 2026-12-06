// A `:root` var built from another var is fixed at <html>. When a mode re-values the target on a
// subtree, the dependent var is written again under that mode's selector so it follows.
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "../src";

const css = (raw: Record<string, unknown>, modePrefix?: string): string =>
  (createTheme({ breakpoints: { xs: 0, md: 768 }, ...raw } as never, { adapter: createCssAdapter({ prefix: "df", ...(modePrefix ? { modePrefix } : {}) }) }) as { css: string }).css;
const block = (out: string, selector: string): string => {
  const at = out.indexOf(`\n${selector} {`);
  expect(at, `no block ${selector}`).toBeGreaterThanOrEqual(0);
  return out.slice(at, out.indexOf("}", at));
};

describe("dependent vars follow a mode on a subtree", () => {
  it("a mode on a gutters token reaches the columns gap", () => {
    const out = css({
      layout: { spacing: { base: "8px" }, gutters: { base: "16px", lg: "24px", modes: [{ mode: "rows.none", base: "0" }] }, columns: { size: 12, gap: { x: "lg", y: "base" } } },
    });
    const none = block(out, '[data-rows="none"]');
    expect(none).toContain("--df-layout-gutters: 0px;");
    expect(none).toContain("--df-layout-columns-gap-y: var(--df-layout-gutters);");
    expect(none).not.toContain("gap-x");
    expect(block(out, '[data-rows="default"]')).toContain("--df-layout-columns-gap-y: var(--df-layout-gutters);");
  });

  it("a mode on one gutters step switches only the row gap", () => {
    const out = css({
      layout: {
        spacing: { base: "8px" },
        gutters: { base: "16px", variants: { lg: "24px", rows: { base: "24px" } }, modes: [{ mode: "rows.none", target: "rows", base: "0" }, { mode: "rows.double", target: "rows", base: "48px" }] },
        columns: { size: 12, gap: { x: "lg", y: "rows" } },
      },
    });
    expect(block(out, '[data-rows="none"]')).toContain("--df-layout-columns-gap-y: var(--df-layout-gutters-rows);");
    expect(block(out, '[data-rows="double"]')).toContain("--df-layout-gutters-rows: 48px;");
    expect(out).not.toMatch(/\[data-rows="[a-z]+"\] \{[^}]*gap-x/);
  });

  it("follows a colour alias, with its breakpoint values", () => {
    const out = css({
      colors: {
        accent: { base: "#e64980", modes: [{ mode: "tone.alt", base: "#4c6ef5" }] },
        fill: { base: { ref: "colors.accent" }, responsive: [{ breakpoint: "md", base: "#222222" }] },
      },
    });
    const alt = block(out, '[data-tone="alt"]');
    expect(alt).toContain("--df-colors-fill: var(--df-colors-accent);");
    // The breakpoint value comes after the plain copy, under the same selector.
    const media = out.search(/@media \(min-width: 768px\) \{\s*\[data-tone="alt"\] \{\s*--df-colors-fill: rgb\(34, 34, 34\);/);
    expect(media).toBeGreaterThan(out.indexOf('\n[data-tone="alt"] {'));
  });

  it("a theme island keeps an outer mode's value (the Diffract island bug)", () => {
    const out = css({
      colors: {
        accent: { base: "#e64980", modes: [{ mode: "dark", base: "#f783ac" }] },
        danger: { base: "#c92a2a", modes: [{ mode: "dark", base: "#ffa8a8" }] },
        tone: { base: { ref: "colors.accent" }, modes: [{ mode: "tone.danger", ref: "colors.danger" }] },
      },
    }, "df");
    expect(block(out, ':root[data-df-theme="dark"], [data-df-theme="dark"]')).toContain("--df-colors-tone: var(--df-colors-accent);");
    expect(block(out, '[data-df-tone="danger"]:root[data-df-theme="dark"], [data-df-tone="danger"] [data-df-theme="dark"], [data-df-tone="danger"][data-df-theme="dark"]'))
      .toContain("--df-colors-tone: var(--df-colors-danger);");
    // No combined selector for the restore block.
    expect(out).not.toMatch(/\[data-df-tone="default"\] \[/);
  });

  it("leaves a theme with no dependent vars unchanged", () => {
    const out = css({ colors: { accent: { base: "#e64980", modes: [{ mode: "dark", base: "#f783ac" }] } } });
    expect(block(out, ':root[data-theme="dark"], [data-theme="dark"]')).not.toContain("var(");
  });
});
