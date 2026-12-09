/**
 * `within` another component (Diffract request, ADR 0001): a part follows another component's recipe,
 * written in the full form — `within: "components:rating.root"` (and `.lg` for one variant).
 */
import { describe, expect, it } from "vitest";
import { createTheme, RefractError } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createJsonAdapter } from "@theme-registry/refract-json";

const recipes = (starStates: unknown[]) => ({
  rating: { root: { css: { display: "flex" }, variants: { lg: { css: { gap: "8px" } } } } },
  star: { icon: { css: { width: "16px" }, states: starStates } },
});
const css = (starStates: unknown[]) =>
  (createTheme({ components: { recipes: recipes(starStates) } } as never, { adapter: createCssAdapter() }) as any).css as string;
const fails = (fn: () => unknown): RefractError => {
  try { fn(); } catch (e) { return e as RefractError; }
  throw new Error("did not throw");
};

describe("within another component", () => {
  it("follows the other component's recipe state, and each of its variants", () => {
    const out = css([{ state: "hover", within: "components:rating.root", css: { color: "red" } }]);
    expect(out).toContain(
      ".dt-components-rating-root:hover .dt-components-star-icon, .dt-components-rating-root-lg:hover .dt-components-star-icon {",
    );
  });

  it("follows one variant with no condition of its own", () => {
    const out = css([{ within: "components:rating.root.lg", css: { width: "24px" } }]);
    expect(out).toMatch(/\.dt-components-rating-root-lg \.dt-components-star-icon \{\s*width: 24px;/);
  });

  it("keeps the full form in the Model and the JSON output, with the variant marked", () => {
    const theme = createTheme(
      { components: { recipes: recipes([{ state: "hover", within: "components:rating.root.lg", css: { color: "red" } }]) } } as never,
      { adapter: createJsonAdapter() },
    ) as any;
    expect(theme.model.subsystems.components.ruleSets.star.icon.overrides[0].within).toBe("components:rating.root-lg");
    expect(theme.json.ruleSets["components.rating.root-lg"].variantOf).toBe("root");
    expect(theme.json.ruleSets["components.star.icon"].overrides[0].within).toBe("components:rating.root-lg");
  });

  it("fails the build on an unknown component or recipe, collect-all", () => {
    const e = fails(() => css([
      { state: "hover", within: "components:ratings.root", css: { color: "red" } },
      { state: "hover", within: "components:rating.base", css: { color: "red" } },
    ]));
    expect(e.code).toBe("REFRACT_E_VALIDATION");
    expect(e.message).toMatch(/components:ratings doesn't exist/);
    expect(e.message).toMatch(/components:rating has no "base"/);
  });

  it("rejects another subsystem, and points a bare dotted name at the full form", () => {
    const other = fails(() => css([{ state: "hover", within: "colors:solid.primary", css: { color: "red" } }]));
    expect(other.code).toBe("REFRACT_E_STATE");
    expect(other.message).toMatch(/only components hold parts/);
    const bare = fails(() => css([{ state: "hover", within: "rating.root", css: { color: "red" } }]));
    expect(bare.message).toMatch(/another component's is written "components:<component>\.<recipe>"/);
  });

  it("works across override(): a child's part can follow a parent component, and new variants join", () => {
    const parent = createTheme({ components: { recipes: recipes([]) } } as never, { adapter: createCssAdapter() });
    const child = parent.override({ components: { recipes: {
      badge: { dot: { css: { opacity: 0.5 }, states: [{ state: "hover", within: "components:rating.root", css: { opacity: 1 } }] } },
      rating: { root: { css: { display: "flex" }, variants: { lg: { css: { gap: "8px" } }, xl: { css: { gap: "12px" } } } } },
    } } } as never) as any;
    expect(child.css).toContain(".dt-components-rating-root-xl:hover .dt-components-badge-dot");
  });

  it("nests in SCSS, one parent selector per variant of the other component's recipe", () => {
    const scss = (createTheme({ components: { recipes: recipes([{ state: "hover", within: "components:rating.root", css: { color: "red" } }]) } } as never, {
      adapter: createScssAdapter(),
    }) as any).scss as string;
    expect(scss).toContain(".dt-components-rating-root:hover &, .dt-components-rating-root-lg:hover & {");
  });
});
