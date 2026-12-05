// effects.gradient in the JSON adapter (§27): the structured value as-is, stop colours as token paths.
import { describe, it, expect } from "vitest";
import { createTheme } from "@theme-registry/refract";
import { createJsonAdapter } from "../src";

describe("effects.gradient in JSON", () => {
  it("keeps the structure, with stop colours as token paths", () => {
    const theme = createTheme(
      {
        colors: { amber: { base: "#f59f00", steps: [100] }, blue: { base: "#1c7ed6", steps: [700] } },
        effects: { gradient: { type: "radial", shape: "circle", stops: [{ color: "colors.amber.100" }, { color: "transparent", at: 80 }] } },
      } as never,
      { adapter: createJsonAdapter() },
    ) as any;
    expect(theme.json.tokens["effects.gradient"]).toEqual({
      struct: [{ type: "radial", shape: "circle", stops: [{ color: "colors.amber.100" }, { color: "transparent", at: 80 }] }],
    });
  });
});
