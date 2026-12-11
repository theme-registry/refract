/**
 * §34 — silent drops turned into output or errors: a `{ ref }` extra on `:root`, a derivation variant's own
 * `text`, `{ ref, base }` rejected, a dangling ref rejected by every adapter.
 */
import { describe, expect, it } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createJsonAdapter } from "@theme-registry/refract-json";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

const css = (raw: unknown) => createTheme(raw as never, { adapter: createCssAdapter({ prefix: "dt" }) }).css;
const scTheme = (raw: unknown) =>
  (createTheme(raw as never, { adapter: createStyledComponentsAdapter() }) as unknown as { theme: { colors: Record<string, string> } }).theme;

const adapters = {
  css: () => createCssAdapter({ prefix: "dt" }),
  scss: () => createScssAdapter({ prefix: "dt" }),
  json: () => createJsonAdapter(),
  "styled-components": () => createStyledComponentsAdapter(),
};

describe("extras on a colour's base", () => {
  it("CSS writes every extra on :root, a { ref } one as a live var()", () => {
    const out = css({ colors: { teal: "#0b7285", accent: { base: { ref: "colors.teal" }, subtle: { ref: "colors.teal" } }, plain: { base: "#111111", subtle: "#222222" } } });
    expect(out).toContain("--dt-colors-accent-subtle: var(--dt-colors-teal);");
    expect(out).toContain("--dt-colors-plain-subtle: #222222;");
  });

  it("a mode still re-values the extra", () => {
    const out = css({
      modes: { theme: ["dark", "light"] },
      colors: { teal: "#0b7285", accent: { base: { ref: "colors.teal" }, subtle: { ref: "colors.teal" }, modes: [{ mode: "dark", base: "#ffffff", subtle: "#eeeeee" }] } },
    });
    expect(out).toMatch(/:root \{[^}]*--dt-colors-accent-subtle: var\(--dt-colors-teal\);/);
    expect(out).toMatch(/\[data-theme="dark"\] \{[^}]*--dt-colors-accent-subtle: #eeeeee;/);
  });
});

describe("a derivation variant keeps its own text", () => {
  const raw = { colors: { brand: { base: "#4c6ef5", text: "#000000", variants: { deep: { modifiers: [{ darken: 10 }], text: "#eeeeee" } } } } };
  it("CSS", () => expect(css(raw)).toContain("--dt-colors-brand-deep-text: #eeeeee;"));
  it("styled-components", () => expect(scTheme(raw).colors.brandDeepText).toBe("#eeeeee"));
});

describe("{ ref, base } fails", () => {
  it("on a variant", () => {
    expect(() => css({ colors: { teal: "#0b7285", brand: { base: "#4c6ef5", variants: { x: { ref: "colors.teal", base: "#ff0000" } } } } })).toThrow(
      /colors\.brand\.variants\.x has both a \{ ref \} and a base/,
    );
  });
  it("on a mode", () => {
    const raw = { modes: { theme: ["dark", "light"] }, colors: { teal: "#0b7285", brand: { base: "#4c6ef5", modes: [{ mode: "dark", ref: "colors.teal", base: "#ff0000" }] } } };
    expect(() => css(raw)).toThrow(/colors\.brand\.modes\.dark has both a \{ ref \} and a base/);
  });
  it("a { ref } with modifiers and a base is still a derivation's business, not this rule", () => {
    expect(() => css({ colors: { brand: { base: "#4c6ef5", variants: { deep: { modifiers: [{ darken: 10 }] } } } } })).not.toThrow();
  });
});

describe("a dangling ref fails in every adapter", () => {
  const cases: Record<string, unknown> = {
    base: { colors: { teal: "#0b7285", accent: { base: { ref: "colors.teal.lightest" } } } },
    variant: { colors: { teal: "#0b7285", accent: { base: "#111111", variants: { soft: { ref: "colors.teal.lightest" } } } } },
    mode: { modes: { theme: ["dark", "light"] }, colors: { teal: "#0b7285", accent: { base: "#111111", modes: [{ mode: "dark", ref: "colors.teal.lightest" }] } } },
    recipe: { colors: { accent: "#111111" }, components: { recipes: { b: { r: { css: { color: { ref: "colors.teal.lightest" } } } } } } },
  };
  for (const [where, raw] of Object.entries(cases)) {
    for (const [name, adapter] of Object.entries(adapters)) {
      it(`${where} · ${name}`, () => {
        expect(() => createTheme(raw as never, { adapter: adapter() as never })).toThrow(/colors\.teal\.lightest/);
      });
    }
  }
});
