/**
 * General modes, recipe side, in the CSS adapter: `[data-<mode>="<value>"]` on the element itself and
 * the ADR 0002 order (§27 build plan steps 3–4).
 */
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createCssAdapter } from "../src";

const css = (raw: unknown): string => (createTheme(raw as never, { adapter: createCssAdapter() }) as unknown as { recipesCss: string }).recipesCss;
/** Each rule's selector (with its media query), in emitted order. */
const selectors = (out: string): string[] => {
  const list: string[] = [];
  let media = "";
  for (const line of out.split("\n")) {
    if (line.startsWith("@media")) media = line.replace(/ \{$/, "") + " ";
    else if (line === "}") media = "";
    else if (line.trim().endsWith("{")) list.push(media + line.trim().replace(/ \{$/, ""));
  }
  return list;
};

describe("recipe mode rules follow ADR 0002", () => {
  it("emits base → breakpoints → mode → state → mode + state → pseudo → within", () => {
    const out = css({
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
              responsive: [
                { breakpoint: "md", css: { padding: "6px" } },
                { breakpoint: "lg", mode: "size.sm", css: { padding: "5px" } },
              ],
              pseudo: { before: { css: { content: '""' }, states: [{ mode: "size.sm", css: { width: "2px" } }] } },
            },
            icon: { css: { width: "8px" }, states: [{ within: "root", mode: "size.sm", css: { width: "6px" } }] },
          },
        },
      },
    });
    const root = ".dt-components-step-root";
    const md = "@media (min-width: 768px) and (max-width: 991.98px) ";
    const lg = "@media (min-width: 992px) and (max-width: 1279.98px) ";
    expect(selectors(out)).toEqual([
      root,
      md + root,
      ".dt-components-step-icon",
      `${root}[data-size="sm"]`,
      lg + `${root}[data-size="sm"]`,
      `${root}[data-density="compact"][data-size="sm"]`,
      `${root}:hover`,
      `${root}[data-size="sm"]:hover`,
      `${root}::before`,
      `${root}[data-size="sm"]::before`,
      `${root}[data-size="sm"] .dt-components-step-icon`,
    ]);
  });
});
