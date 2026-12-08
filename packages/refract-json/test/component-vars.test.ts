// Component-local variables and composite values as data.
import { describe, it, expect } from "vitest";
import { createTheme, join, local, ref } from "@theme-registry/refract";
import { createJsonAdapter } from "../src";

const mark = (refs?: "both" | "path" | "value") =>
  (createTheme(
    {
      borders: { width: { base: "1px" } },
      components: {
        recipes: {
          checkbox: {
            mark: {
              vars: { on: "red" },
              css: { color: local("on"), margin: join("calc(-1 * ", ref("borders.width"), ")") },
              states: [{ state: "hover", vars: { on: "blue" } }],
            },
          },
        },
      },
    } as never,
    { adapter: createJsonAdapter(refs ? { refs } : {}) },
  ) as any).json.ruleSets["components.checkbox.mark"];

describe("json adapter: component vars", () => {
  it("lists vars by name, apart from the declarations", () => {
    const rs = mark();
    expect(rs.vars).toEqual({ on: { value: "red" } });
    expect(Object.keys(rs.declarations)).toEqual(["color", "margin"]);
    expect(rs.declarations.color).toEqual({ local: "on" });
    expect(rs.overrides).toEqual([{ state: "hover", vars: { on: { value: "blue" } }, declarations: {} }]);
  });

  it("keeps join parts as leaves that follow the ref mode; local stays in every mode", () => {
    expect(mark().declarations.margin.join[1]).toMatchObject({ ref: "borders.width" });
    expect(mark("value").declarations.margin.join[1].ref).toBeUndefined();
    expect(mark("value").declarations.margin.join[1].value).toBeDefined();
    expect(mark("value").declarations.color).toEqual({ local: "on" });
  });
});
