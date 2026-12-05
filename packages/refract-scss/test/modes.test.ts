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
  it("stay out of the $variables (base value only)", () => {
    const out = scss({ colors: { fill: { base: "#4c6ef5", steps: [], modes: [{ mode: "tone.danger", base: "#e03131" }] } } });
    expect(out).not.toContain("data-tone");
  });
});
