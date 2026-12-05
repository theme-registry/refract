/**
 * General modes, token side, in the CSS adapter (§27 build plan step 4): a non-theme mode re-values
 * tokens under `[data-<mode>="<value>"]`, the reserved `default` value resets them, the blocks follow
 * ADR 0002's token order, and `modePrefix` prefixes every mode attribute.
 */
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter, type CssAdapterOptions } from "../src";

type Out = { variablesCss: string; recipesCss: string; css: string };
const build = (raw: unknown, options?: CssAdapterOptions): Out =>
  createTheme(raw as never, { adapter: createCssAdapter(options) }) as unknown as Out;
/** Each variables block as `<media> <selector>` → its declarations, in emitted order. */
const blocks = (css: string): Array<[string, string[]]> => {
  const out: Array<[string, string[]]> = [];
  let media = "";
  let current: string[] | undefined;
  for (const raw of css.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("@media")) media = line.replace(/ \{$/, "") + " ";
    else if (line.endsWith("{")) out.push([media + line.replace(/ \{$/, ""), (current = [])]);
    else if (line === "}") current ? (current = undefined) : (media = "");
    else if (line && current) current.push(line);
  }
  return out;
};
const md = "@media (min-width: 768px) and (max-width: 991.98px) ";
const tone = {
  colors: {
    danger: { base: "#e03131", steps: [], modes: [{ mode: "dark", base: "#ff6b6b" }] },
    fill: {
      base: "#4c6ef5",
      steps: [],
      modes: [{ mode: "tone.danger", ref: "colors.danger" }],
      responsive: [{ breakpoint: "md", base: "#364fc7" }, { breakpoint: "md", mode: "tone.danger", base: "#c92a2a" }],
    },
  },
};

describe("token modes", () => {
  it("writes base → restores → breakpoints → theme blocks → other mode blocks, each mode's breakpoints last", () => {
    expect(blocks(build(tone).variablesCss).map(([selector]) => selector)).toEqual([
      ":root",
      ':root[data-theme="light"], [data-theme="light"]',
      '[data-tone="default"]',
      md + ":root",
      md + '[data-tone="default"]',
      '@media (prefers-color-scheme: dark) :root:not([data-theme="light"])',
      ':root[data-theme="dark"], [data-theme="dark"]',
      '[data-tone="danger"]',
      md + '[data-tone="danger"]',
    ]);
  });

  it("re-values a toned token through its reference and resets it with the default value", () => {
    const css = Object.fromEntries(blocks(build(tone).variablesCss));
    expect(css['[data-tone="danger"]']).toEqual(["--dt-colors-fill: var(--dt-colors-danger);"]);
    expect(css['[data-tone="default"]']).toEqual(["--dt-colors-fill: rgb(76, 110, 245);"]);
    expect(css[md + '[data-tone="default"]']).toEqual(["--dt-colors-fill: rgb(54, 79, 199);"]);
  });

  it("keeps a light island from resetting a non-theme mode", () => {
    const css = Object.fromEntries(blocks(build(tone).variablesCss));
    expect(css[':root[data-theme="light"], [data-theme="light"]']).toEqual(["--dt-colors-danger: rgb(224, 49, 49);"]);
  });

  it("puts a theme value's breakpoint block after its plain block, so it wins at that breakpoint", () => {
    const out = build({
      colors: { fill: { base: "#ffffff", steps: [], modes: [{ mode: "dark", base: "#000000" }], responsive: [{ breakpoint: "md", mode: "dark", base: "#111111" }] } },
    });
    const order = blocks(out.variablesCss).map(([selector]) => selector);
    const plain = order.indexOf(':root[data-theme="dark"], [data-theme="dark"]');
    expect(order.indexOf(md + ':root[data-theme="dark"], [data-theme="dark"]')).toBeGreaterThan(plain);
    expect(order.indexOf(`@media (min-width: 768px) and (max-width: 991.98px) and (prefers-color-scheme: dark) :root:not([data-theme="light"])`)).toBeGreaterThan(
      order.indexOf('@media (prefers-color-scheme: dark) :root:not([data-theme="light"])'),
    );
  });

  it("works for every token subsystem, not just colours", () => {
    const css = build({ typography: { letterSpacing: { base: "0", modes: [{ mode: "density.compact", base: "-0.01em" }] } } }).variablesCss;
    expect(css).toContain('[data-density="compact"] {');
    expect(css).toContain('[data-density="default"] {');
  });
});

describe("modePrefix", () => {
  it("prefixes token, theme, OS and reset selectors", () => {
    const order = blocks(build(tone, { modePrefix: "df" }).variablesCss).map(([selector]) => selector);
    expect(order).toContain(':root[data-df-theme="light"], [data-df-theme="light"]');
    expect(order).toContain('@media (prefers-color-scheme: dark) :root:not([data-df-theme="light"])');
    expect(order).toContain('[data-df-tone="default"]');
    expect(order).toContain('[data-df-tone="danger"]');
    expect(order.join("\n")).not.toMatch(/data-(theme|tone)=/);
  });

  it("prefixes recipe, within and globals mode rules", () => {
    const out = build(
      {
        components: {
          recipes: {
            step: {
              root: { css: { padding: "4px" }, states: [{ mode: "size.sm", state: "hover", css: { padding: "2px" } }] },
              icon: { css: { width: "8px" }, states: [{ within: "root", mode: "size.sm", css: { width: "6px" } }] },
            },
          },
        },
        globals: { elements: { a: { color: "red", states: [{ mode: "tone.danger", color: "blue" }] } } },
      },
      { modePrefix: "df" },
    );
    expect(out.recipesCss).toContain('.dt-components-step-root[data-df-size="sm"]:hover {');
    expect(out.recipesCss).toContain('.dt-components-step-root[data-df-size="sm"] .dt-components-step-icon {');
    expect(out.css).toMatch(/a\[data-df-tone="danger"\] \{/);
  });

  it("rejects a prefix that can't be part of an attribute name", () => {
    expect(() => createCssAdapter({ modePrefix: "Df" })).toThrow(/modePrefix "Df" must be lowercase/);
  });
});
