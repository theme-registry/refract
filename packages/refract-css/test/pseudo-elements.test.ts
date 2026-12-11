// Pseudo-element blocks: `pseudo: { <name>: { css, states?, responsive? } }` next to `states` on a
// component recipe item or a globals element. The block's conditions describe the element; the
// pseudo-element is written last in the selector. Themes without `pseudo` emit byte-identical CSS
// (the golden suites cover that).
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme, ref, RefractError } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { KNOWN_PSEUDOS } from "@theme-registry/refract/adapter-kit";
import { createCssAdapter } from "../src";

const COLORS = { text: "#222222", placeholder: "#888888", primary: "#3355ff" };
const build = (raw: Record<string, unknown>) =>
  String(createTheme({ colors: COLORS, ...raw } as never, { adapter: createCssAdapter({ prefix: "t" }) }).css);
const components = (recipes: Record<string, unknown>) => build({ components: { recipes } });
const errorOf = (raw: Record<string, unknown>): RefractError => {
  try {
    build(raw);
  } catch (error) {
    return error as RefractError;
  }
  throw new Error("expected the build to fail");
};

const INPUT = ".t-components-field-input";

/** The order the selectors appear in the stylesheet. */
const order = (css: string, selectors: string[]) => selectors.map(s => css.indexOf(`${s} {`));

describe("component pseudo blocks", () => {
  const field = (pseudo: unknown, extra: Record<string, unknown> = {}) =>
    components({ field: { input: { css: { color: ref("colors.text") }, pseudo, ...extra } } });

  it("writes the block's own style after the element", () => {
    const css = field({ placeholder: { css: { color: ref("colors.placeholder") } } });
    expect(css).toContain(`${INPUT}::placeholder {\n  color: var(--t-colors-placeholder);\n}`);
    expect(css.indexOf(`${INPUT} {`)).toBeLessThan(css.indexOf(`${INPUT}::placeholder {`));
  });

  it("puts a state of the element before the pseudo-element", () => {
    const css = field({
      placeholder: {
        css: { color: "gray" },
        states: [
          { state: "disabled", css: { opacity: "0.5" } },
          { state: "hover", has: "aria-invalid", css: { color: "red" } },
        ],
      },
    });
    expect(css).toContain(`${INPUT}:is(:disabled, [disabled])::placeholder {\n  opacity: 0.5;`);
    expect(css).toContain(`${INPUT}:hover:has([aria-invalid="true"])::placeholder {`);
  });

  it("orders the element's states, then each pseudo-element: base, then states", () => {
    const css = field(
      {
        after: { css: { content: '"*"' }, states: [{ state: "hover", css: { color: "red" } }] },
        placeholder: { states: [{ state: "disabled", css: { opacity: "0.5" } }], css: { color: "gray" } },
      },
      { states: [{ state: "focus-visible", css: { outline: "2px solid" } }] },
    );
    const at = order(css, [
      `${INPUT}:focus-visible`,
      `${INPUT}::after`,
      `${INPUT}:hover::after`,
      `${INPUT}::placeholder`,
      `${INPUT}:is(:disabled, [disabled])::placeholder`,
    ]);
    expect(at.every(i => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("wraps a responsive entry in @media", () => {
    const css = build({
      breakpoints: { md: 768 },
      components: {
        recipes: {
          field: {
            input: {
              pseudo: { placeholder: { css: { color: "gray" }, responsive: [{ breakpoint: "md", query: "min", css: { fontSize: "14px" } }] } },
            },
          },
        },
      },
    });
    expect(css).toMatch(/@media \(min-width: 768px\) \{\n {2}\.t-components-field-input::placeholder \{\n {4}font-size: 14px;/);
  });

  it("writes a vendor family as separate rules", () => {
    const css = components({ slider: { input: { pseudo: { "range-thumb": { css: { width: "16px" } }, "range-track": { css: { height: "4px" } } } } } });
    expect(css).toContain(".t-components-slider-input::-webkit-slider-thumb {\n  width: 16px;");
    expect(css).toContain(".t-components-slider-input::-moz-range-thumb {\n  width: 16px;");
    expect(css).toContain(".t-components-slider-input::-webkit-slider-runnable-track {\n  height: 4px;");
    expect(css).toContain(".t-components-slider-input::-moz-range-track {\n  height: 4px;");
    expect(css).not.toMatch(/::-webkit-slider-thumb,/);
  });

  it("puts the pseudo-element on the part in a within rule", () => {
    const css = components({
      checkbox: {
        root: { css: { display: "inline-flex" }, variants: { big: { css: { gap: "8px" } } } },
        box: {
          pseudo: {
            before: {
              css: { content: '""', opacity: "0" },
              states: [{ has: "checked", within: "root", css: { opacity: "1" } }],
            },
          },
        },
      },
    });
    expect(css).toContain('.t-components-checkbox-box::before {\n  content: "";\n  opacity: 0;');
    expect(css).toContain(".t-components-checkbox-root:has(:checked) .t-components-checkbox-box::before {\n  opacity: 1;");
    expect(css).toContain(".t-components-checkbox-root-big:has(:checked) .t-components-checkbox-box::before {");
  });

  it("scopes a targeted state onto the variant", () => {
    const css = components({
      field: {
        input: {
          variants: { big: { css: { fontSize: "18px" } } },
          pseudo: { placeholder: { css: { color: "gray" }, states: [{ state: "hover", target: "big", css: { color: "black" } }] } },
        },
      },
    });
    expect(css).toContain(`${INPUT}-big:hover::placeholder {\n  color: black;`);
    expect(css).not.toContain(`${INPUT}:hover::placeholder`);
  });

  it("merges a variant's pseudo delta by name, and null drops a block", () => {
    const css = components({
      field: {
        input: {
          css: { color: "black" },
          pseudo: {
            placeholder: { css: { color: "gray", fontStyle: "italic" } },
            after: { css: { content: '"*"' } },
          },
          variants: {
            danger: { pseudo: { placeholder: { css: { color: "red" } } } },
            bare: { pseudo: { after: null } },
          },
        },
      },
    });
    expect(css).toContain(`${INPUT}-danger::placeholder {\n  color: red;\n  font-style: italic;`);
    expect(css).toContain(`${INPUT}-danger::after {`);
    expect(css).toContain(`${INPUT}-bare::placeholder {`);
    expect(css).not.toContain(`${INPUT}-bare::after`);
  });
});

describe("globals pseudo blocks", () => {
  it("styles an element's pseudo-element and its variant's", () => {
    const css = build({
      globals: {
        elements: {
          input: {
            pseudo: { placeholder: { color: ref("colors.placeholder"), states: [{ state: "disabled", opacity: "0.5" }] } },
            variants: { quiet: { pseudo: { placeholder: { opacity: "0.6" } } } },
          },
          "h1,h2": { pseudo: { after: { content: '"#"' } } },
        },
      },
    });
    expect(css).toContain("input::placeholder {\n  color: var(--t-colors-placeholder);");
    expect(css).toContain("input:is(:disabled, [disabled])::placeholder {\n  opacity: 0.5;");
    expect(css).toContain("input.t-quiet::placeholder {\n  opacity: 0.6;");
    expect(css).toContain('h1::after,h2::after {\n  content: "#";');
  });

  it("doesn't require content on a variant's before / after (the element carries it)", () => {
    const css = build({
      globals: {
        elements: {
          a: { pseudo: { after: { content: '"↗"' } }, variants: { plain: { pseudo: { after: { opacity: "0" } } } } },
        },
      },
    });
    expect(css).toContain("a.t-plain::after {\n  opacity: 0;");
  });
});

describe("fail loud", () => {
  it("rejects an unknown pseudo-element name", () => {
    const error = errorOf({ components: { recipes: { field: { input: { pseudo: { placehoder: { css: { color: "gray" } } } } } } } });
    expect(error.code).toBe("REFRACT_E_PSEUDO");
    expect(error.message).toContain('"placehoder"');
    expect(error.message).toContain("components.recipes.field.input");
  });

  it.each(["before", "after"])("requires content on %s", name => {
    const error = errorOf({ components: { recipes: { field: { input: { pseudo: { [name]: { css: { opacity: "0" } } } } } } } });
    expect(error.code).toBe("REFRACT_E_PSEUDO");
    expect(error.message).toContain("needs `content`");
  });

  it("requires content on a globals element's before", () => {
    expect(errorOf({ globals: { elements: { a: { pseudo: { before: { color: "red" } } } } } }).code).toBe("REFRACT_E_PSEUDO");
  });

  it.each(["variants", "pseudo"])("rejects %s inside a block", key => {
    const error = errorOf({
      components: { recipes: { field: { input: { pseudo: { placeholder: { css: { color: "gray" }, [key]: {} } } } } } },
    });
    expect(error.code).toBe("REFRACT_E_PSEUDO");
    expect(error.message).toContain(`\`${key}\``);
  });

  it("rejects a container entry inside a block", () => {
    const error = errorOf({
      containers: { card: { sm: 320 } },
      components: {
        recipes: { field: { input: { pseudo: { placeholder: { responsive: [{ container: "card", size: "sm", css: { color: "red" } }] } } } } },
      },
    });
    expect(error.code).toBe("REFRACT_E_PSEUDO");
  });

  it("validates state names inside a block", () => {
    expect(
      errorOf({ components: { recipes: { field: { input: { pseudo: { placeholder: { states: [{ state: "hovr", css: { color: "red" } }] } } } } } } }).code,
    ).toBe("REFRACT_E_STATE");
  });

  it("isn't available on other subsystems' recipes", () => {
    const error = errorOf({
      colors: { ...COLORS, recipes: { solid: { primary: { color: "primary", pseudo: { placeholder: { color: "text" } } } } } },
    });
    expect(error.code).toBe("REFRACT_E_RECIPE_PROPERTY");
    expect(error.message).toContain('"pseudo"');
  });
});

describe("vocabulary", () => {
  it("lists the standard pseudo-elements and the vendor families", () => {
    expect(KNOWN_PSEUDOS).toEqual([
      "before",
      "after",
      "placeholder",
      "selection",
      "marker",
      "first-line",
      "first-letter",
      "backdrop",
      "file-selector-button",
      "range-thumb",
      "range-track",
    ]);
  });
});

describe("preview", () => {
  it("pins a state on a pseudo-element rule", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "css-pseudo-preview-"));
    try {
      const raw = {
        colors: COLORS,
        components: {
          recipes: {
            field: { input: { css: { color: "black" }, pseudo: { placeholder: { css: { color: "gray" }, states: [{ state: "hover", css: { color: "red" } }] } } } },
          },
        },
      };
      await emitTheme({ raw: raw as never, adapter: createCssAdapter(), outDir, preview: true });
      const html = readFileSync(join(outDir, "preview.html"), "utf8");
      expect(html).toContain(".dt-components-field-input.rfp-s-hover::placeholder");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
