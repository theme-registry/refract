import { describe, expect, it } from "vitest";
import { scaffoldConfig, scaffoldConfigForRaw } from "../src/build/init";

describe("refract init template", () => {
  it("suggests the CSS adapter's real prefix option (§34)", () => {
    for (const config of [scaffoldConfig("@theme-registry/refract"), scaffoldConfigForRaw("@theme-registry/refract", { path: "/x/theme.raw.json", filename: "theme.raw.json", ext: ".json" })]) {
      expect(config).toContain('createCssAdapter(/* { prefix: "app" } */)');
      expect(config).not.toContain("colors: { prefix");
    }
  });
});
