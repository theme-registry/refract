/**
 * Layout refs fail loud: a `columns` / `container` knob, a grid / stack `gap` or a layout recipe verb
 * names a spacing / gutters / sizes step, and an unknown step throws instead of lowering to a dangling
 * `var(layout.gutters.lg)`. A knob the author left unset defaults to `0` when the scale it would read
 * isn't declared.
 */
import { describe, expect, it } from "vitest";
import { createTheme, RefractError } from "@theme-registry/refract";
import { createCssAdapter } from "../src";

const build = (raw: unknown) => createTheme(raw as never, { adapter: createCssAdapter() });
const css = (raw: unknown) => String(build(raw).css);
const errorOf = (raw: unknown): RefractError => {
  try {
    build(raw);
  } catch (e) {
    return e as RefractError;
  }
  throw new Error("expected the build to throw");
};

describe("layout refs", () => {
  it("throws on an authored step the scale doesn't have, collect-all", () => {
    const error = errorOf({
      layout: {
        spacing: { base: 4, variants: { sm: 8 } },
        columns: { size: 12, gutter: "lg" },
        container: { inset: "lg" },
      },
    });
    expect(error.code).toBe("REFRACT_E_VALIDATION");
    expect(error.message).toContain("layout.columns.gutter references unknown token 'layout.gutters.lg'");
    expect(error.message).toContain("no 'layout.gutters' scale");
    expect(error.message).toContain("layout.container.inset references unknown token 'layout.spacing.lg'");
    expect(error.message).toContain("'layout.spacing' has no 'lg' step");
  });

  it("throws on a grid / stack gap and a recipe verb that name a missing step", () => {
    const error = errorOf({
      layout: {
        spacing: { base: 4, variants: { sm: 8 } },
        grids: { cards: { templateColumns: "1fr 1fr", gap: "xl" } },
        stacks: { list: { direction: "column", gap: "xxl" } },
        recipes: { shell: { main: { paddingX: "huge", maxWidth: "page" } } },
      },
    });
    expect(error.message).toContain("'layout.spacing.xl'");
    expect(error.message).toContain("'layout.spacing.xxl'");
    expect(error.message).toContain("'layout.spacing.huge'");
    expect(error.message).toContain("no 'layout.sizes' scale");
  });

  it("defaults an unset knob to 0 when its scale isn't declared", () => {
    const out = css({ layout: { columns: 12, container: "fixed" } });
    expect(out).toContain("--dt-layout-columns-gutter: 0;");
    expect(out).toContain("--dt-layout-columns-inset: 0;");
    expect(out).toContain("--dt-layout-container-inset: 0;");
    expect(out).not.toContain("var(layout.");
  });

  it("keeps the scale default when the scale exists", () => {
    const out = css({
      layout: { spacing: { base: 4 }, gutters: { base: 24 }, columns: 12, container: "fixed" },
    });
    expect(out).toContain("--dt-layout-columns-gutter: var(--dt-layout-gutters);");
    expect(out).toContain("--dt-layout-columns-inset: var(--dt-layout-spacing-none);");
    expect(out).toContain("--dt-layout-container-inset: var(--dt-layout-spacing);");
  });

  it("an override that sets only the container still defaults to the parent's spacing", () => {
    const parent = build({ layout: { spacing: { base: 4 } } });
    const child = parent.override({ layout: { container: "fluid" } } as never);
    expect(String(child.css)).toContain("--dt-layout-container-inset: var(--dt-layout-spacing);");
  });
});
