/**
 * General modes in the SCSS adapter (§27 build plan step 5): recipe and globals mode rules nest as
 * `&[data-<mode>="<value>"]`, in ADR 0002 order against the state rules, with the optional `modePrefix`.
 * Token modes stay out of SCSS: a `$variable` holds the base value only (the adapter's known limitation).
 */
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createScssAdapter, type ScssAdapterOptions } from "../src";

const scss = (raw: unknown, options?: ScssAdapterOptions): string =>
  (createTheme(raw as never, { adapter: createScssAdapter(options) }) as unknown as { scss: string }).scss;
/** The nested selectors (`&…`, `@media …`) in emitted order. */
const nested = (out: string): string[] =>
  out.split("\n").filter(l => /^\s+(&|@media)/.test(l)).map(l => l.trim().replace(/ \{$/, ""));

const step = {
  components: {
    recipes: {
      step: {
        root: {
          css: { padding: "4px" },
          states: [
            { state: "hover", mode: "size.sm", css: { color: "red" } },
            { state: "hover", css: { color: "blue" } },
            { mode: ["size.sm", "density.compact"], css: { padding: "1px" } },
            { mode: "size.sm", css: { padding: "2px" } },
          ],
        },
      },
    },
  },
};

describe("recipe mode rules", () => {
  it("nest as &[data-…] in ADR 0002 order: mode → combination → state → mode + state", () => {
    expect(nested(scss(step))).toEqual([
      '&[data-size="sm"]',
      '&[data-density="compact"][data-size="sm"]',
      "&:hover",
      '&[data-size="sm"]:hover',
    ]);
  });

  it("nest a breakpointed mode rule inside its @media", () => {
    const out = scss({ components: { recipes: { step: { root: { css: { padding: "4px" }, responsive: [{ breakpoint: "lg", mode: "size.sm", css: { padding: "5px" } }] } } } } });
    expect(nested(out)).toEqual(["@media (min-width: 992px) and (max-width: 1279.98px)", '&[data-size="sm"]']);
  });

  it("apply to globals elements", () => {
    expect(scss({ globals: { elements: { a: { color: "red", states: [{ mode: "tone.danger", color: "blue" }] } } } })).toContain(
      '  &[data-tone="danger"] {\n    color: blue;',
    );
  });

  it("take the modePrefix", () => {
    expect(nested(scss(step, { modePrefix: "df" }))).toContain('&[data-df-size="sm"]:hover');
    expect(() => createScssAdapter({ modePrefix: "d f" })).toThrow(/modePrefix "d f" must be lowercase/);
  });
});

describe("token modes", () => {
  it("make the token a CSS custom property, with the CSS adapter's mode blocks", () => {
    const out = scss({ colors: { ink: "#111111", fill: { base: "#4c6ef5", steps: [], modes: [{ mode: "tone.danger", base: "#e03131" }] } } });
    expect(out).toContain("$dt-colors-fill: var(--dt-colors-fill);");
    expect(out).toContain("$dt-colors-ink: rgb(17, 17, 17);"); // untouched by a mode: a plain value
    expect(out).toContain(":root {\n  --dt-colors-fill: rgb(76, 110, 245);\n}");
    expect(out).toContain('[data-tone="danger"] {\n  --dt-colors-fill: rgb(224, 49, 49);\n}');
    expect(out).not.toContain("--dt-colors-ink");
  });

  it("a theme mode keeps the OS preference and the modePrefix", () => {
    const out = scss({ modes: { theme: ["dark", "light"] }, colors: { fill: { base: "#ffffff", steps: [], modes: [{ mode: "dark", base: "#000000" }] } } }, { modePrefix: "df" });
    expect(out).toContain('@media (prefers-color-scheme: dark) {\n  :root:not([data-df-theme="light"]) {\n    --dt-colors-fill: rgb(0, 0, 0);');
    expect(out).toContain(':root[data-df-theme="dark"], [data-df-theme="dark"] {');
  });

  it("inline bakes the base value, as before", () => {
    const out = scss({ colors: { fill: { base: "#4c6ef5", steps: [], modes: [{ mode: "tone.danger", base: "#e03131" }] } } }, { inline: true });
    expect(out).not.toContain("--dt-colors-fill");
  });
});
