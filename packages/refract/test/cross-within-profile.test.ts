/** Cross-component `within` (`components:rating.root.lg`) survives the DTCG profile round trip. */
import { it, expect } from "vitest";
import { createTheme, createNoopAdapter } from "@theme-registry/refract";
import { readDTCGProfileSet } from "../src/dtcg/resolver";
import { writeDTCGProfile } from "../src/dtcg/profileWriter";
it("keeps a cross-component within through the DTCG profile", () => {
  const raw = { components: { recipes: {
    rating: { root: { css: { display: "flex" }, variants: { lg: { css: { gap: "8px" } } } } },
    star: { icon: { css: { width: "16px" }, states: [{ state: "hover", within: "components:rating.root.lg", css: { color: "red" } }] } },
  } } };
  const back = readDTCGProfileSet(writeDTCGProfile(raw as never)).raw as any;
  const a = createTheme(raw as never, { adapter: createNoopAdapter() }).model.subsystems.components;
  const b = createTheme(back, { adapter: createNoopAdapter() }).model.subsystems.components;
  expect(b).toEqual(a);
});
