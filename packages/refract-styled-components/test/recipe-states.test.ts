// Recipe states in the styled-components adapter: aria states and `has` become `&…` blocks;
// `within` fails the build until it is implemented (it needs the sibling recipe's component).
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { createStyledComponentsAdapter } from "../src";

const build = (states: unknown[]) =>
  createTheme(
    { components: { recipes: { field: { root: { css: {} }, box: { css: { borderWidth: "1px" }, states } } } } } as never,
    { adapter: createStyledComponentsAdapter({ prefix: "t" }) },
  ) as any;

/** A live SC recipe (a `css` interpolation list) → its CSS text. */
const renderLive = (rs: unknown, theme: unknown): string =>
  (rs as unknown[])
    .flat(Infinity)
    .map(x => (typeof x === "function" ? (x as (p: unknown) => unknown)({ theme }) : x))
    .map(x => (Array.isArray(x) ? renderLive(x, theme) : x))
    .filter(x => typeof x === "string")
    .join("");

describe("styled-components recipe states", () => {
  it("renders aria states and has", () => {
    const theme = build([
      { state: "aria-invalid", css: { borderColor: "red" } },
      { has: "checked", css: { borderColor: "blue" } },
    ]);
    const out = renderLive(theme.recipes.components.field.box, theme.theme);
    expect(out).toContain('&[aria-invalid="true"]');
    expect(out).toContain("&:has(:checked)");
  });

  it("fails on within", () => {
    expect(() => {
      const theme = build([{ state: "hover", within: "root", css: { color: "gold" } }]);
      renderLive(theme.recipes.components.field.box, theme.theme);
    }).toThrow(/within: "root".*not supported yet/);
  });
});

const buildRaw = (raw: Record<string, unknown>) =>
  createTheme(raw as never, { adapter: createStyledComponentsAdapter({ prefix: "t" }) }) as any;

describe("styled-components pseudo blocks", () => {
  it("renders a pseudo-element after the element's state", () => {
    const theme = buildRaw({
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
    const out = renderLive(theme.recipes.components.field.input, theme.theme);
    expect(out).toContain("&::placeholder");
    expect(out).toContain("&:is(:disabled, [disabled])::placeholder");
    expect(out.indexOf("&::placeholder")).toBeLessThan(out.indexOf("&:is(:disabled, [disabled])::placeholder"));
  });

  it("writes a vendor family as separate blocks", () => {
    const theme = buildRaw({ components: { recipes: { slider: { input: { pseudo: { "range-thumb": { css: { width: "16px" } } } } } } } });
    const out = renderLive(theme.recipes.components.slider.input, theme.theme);
    expect(out).toContain("&::-webkit-slider-thumb");
    expect(out).toContain("&::-moz-range-thumb");
  });

  it("emits the pseudo-element in the generated module", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "sc-pseudo-"));
    try {
      const raw = { components: { recipes: { field: { input: { pseudo: { placeholder: { css: { color: "gray" } } } } } } } };
      const { files } = await emitTheme({ raw: raw as never, adapter: createStyledComponentsAdapter({ prefix: "t" }), outDir });
      const source = files.map(f => readFileSync(f, "utf8")).join("\n");
      expect(source).toContain("&::placeholder {");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
