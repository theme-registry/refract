// Recipe states in the SCSS adapter: aria states and `has` nest as `&…`; `within` nests under the part
// with the parent selector (`.<root>:hover &`).
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createScssAdapter } from "../src";

const scss = (states: unknown[]) =>
  (createTheme(
    { components: { recipes: { field: { root: { css: {} }, box: { css: { borderWidth: "1px" }, states } } } } } as never,
    { adapter: createScssAdapter({ prefix: "t" }) },
  ) as unknown as { scss: string }).scss;

describe("scss recipe states", () => {
  it("nests aria states and has", () => {
    const out = scss([
      { state: "aria-invalid", css: { borderColor: "red" } },
      { has: "checked", css: { borderColor: "blue" } },
      { state: "hover", has: "focus-visible", css: { borderColor: "gold" } },
    ]);
    expect(out).toContain('&[aria-invalid="true"] {');
    expect(out).toContain("&:has(:checked) {");
    expect(out).toContain("&:hover:has(:focus-visible) {");
  });

  it("nests within under the part, after its own states", () => {
    const out = scss([
      { state: "hover", within: "root", css: { color: "gold" } },
      { state: "focus", css: { outline: "none" } },
    ]);
    expect(out).toMatch(/\.t-components-field-box \{[^]*&:focus \{[^]*\.t-components-field-root:hover & \{\n    color: gold;/);
  });
});

const scssOf = (raw: Record<string, unknown>) =>
  (createTheme(raw as never, { adapter: createScssAdapter({ prefix: "t" }) }) as unknown as { scss: string }).scss;

describe("scss pseudo blocks", () => {
  it("nests a pseudo-element after the element's state", () => {
    const out = scssOf({
      components: {
        recipes: {
          field: {
            input: {
              css: { color: "black" },
              pseudo: { placeholder: { css: { color: "gray" }, states: [{ state: "disabled", css: { opacity: "0.5" } }] } },
            },
          },
        },
      },
    });
    expect(out).toContain("&::placeholder {\n    color: gray;");
    expect(out).toContain("&:is(:disabled, [disabled])::placeholder {\n    opacity: 0.5;");
  });

  it("writes a vendor family as separate blocks", () => {
    const out = scssOf({ components: { recipes: { slider: { input: { pseudo: { "range-thumb": { css: { width: "16px" } } } } } } } });
    expect(out).toContain("&::-webkit-slider-thumb {\n    width: 16px;");
    expect(out).toContain("&::-moz-range-thumb {\n    width: 16px;");
  });

  it("styles a globals element's pseudo-element", () => {
    expect(scssOf({ globals: { elements: { input: { pseudo: { placeholder: { color: "gray" } } } } } })).toContain(
      "&::placeholder {\n    color: gray;",
    );
  });
});
