/**
 * General modes in the JSON adapter (§27 build plan step 7): a `modes` bucket carries each mode's
 * token values (theme and non-theme alike), and recipe overrides carry their `mode` condition.
 */
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createJsonAdapter } from "../src";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const doc = (raw: unknown, refs?: "both" | "path" | "value"): any =>
  (createTheme(raw as never, { adapter: createJsonAdapter({ refs }) }) as unknown as { json: unknown }).json;

const raw = {
  colors: {
    danger: { base: "#e03131", steps: [], modes: [{ mode: "dark", base: "#ff6b6b" }] },
    fill: { base: "#4c6ef5", steps: [], modes: [{ mode: "tone.danger", ref: "colors.danger" }] },
  },
  components: {
    recipes: {
      step: {
        root: {
          css: { padding: "4px" },
          states: [{ mode: "size.sm", css: { padding: "2px" } }, { state: "hover", mode: ["size.sm", "density.compact"], css: { padding: "1px" } }],
        },
      },
    },
  },
};

describe("json modes", () => {
  it("writes a modes bucket per mode value, the theme mode bare", () => {
    const json = doc(raw);
    expect(Object.keys(json.modes)).toEqual(["dark", "tone.danger"]);
    expect(json.modes.dark["colors.danger"]).toEqual({ value: "rgb(255, 107, 107)" });
    expect(json.modes["tone.danger"]["colors.fill"]).toMatchObject({ ref: "colors.danger" });
    expect(json.tokens["colors.fill"].value).toBe("rgb(76, 110, 245)");
  });

  it("honours the refs option on mode leaves", () => {
    expect(doc(raw, "path").modes["tone.danger"]["colors.fill"]).toEqual({ ref: "colors.danger" });
  });

  it("carries the mode condition on recipe overrides", () => {
    const overrides = doc(raw).ruleSets["components.step.root"].overrides;
    expect(overrides.map((o: { mode?: unknown; state?: string }) => [o.state, o.mode])).toEqual([
      [undefined, "size.sm"],
      ["hover", ["density.compact", "size.sm"]],
    ]);
  });

  it("adds no modes bucket to a theme without modes", () => {
    expect(doc({ colors: { ink: { base: "#111111" } } }).modes).toBeUndefined();
  });
});
