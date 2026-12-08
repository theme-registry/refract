/** Component `vars` / `local` / `join`, fixed `modes` and `mode` conditions survive the DTCG profile round trip. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { it, expect } from "vitest";
import Ajv2020 from "ajv/dist/2020";
import { createTheme, createNoopAdapter, join, local, ref } from "@theme-registry/refract";
import { readDTCGProfileSet } from "../src/dtcg/resolver";
import { writeDTCGProfile } from "../src/dtcg/profileWriter";

const raw = {
  colors: { accent: { base: "#e64980", modes: [{ mode: "size.sm", base: "#c92a2a" }] } },
  components: {
    recipes: {
      checkbox: {
        header: { modes: { size: "sm" }, css: { display: "flex" } },
        mark: {
          vars: { on: ref("colors.accent") },
          css: { color: local("on"), background: join("color-mix(in srgb, ", ref("colors.accent"), " 50%, ", local("on"), ")") },
          states: [
            { state: "hover", vars: { on: "red" } },
            { mode: "size.sm", css: { display: "block" } },
          ],
        },
      },
    },
  },
};

it("keeps them through the DTCG profile, with tokens as aliases", () => {
  const files = writeDTCGProfile(raw as never);
  expect(JSON.stringify(files)).toContain('{"join":["color-mix(in srgb, ","{colors.accent}"," 50%, ",{"local":"on"},")"]}');
  const back = readDTCGProfileSet(files).raw as any;
  const model = (r: unknown) => createTheme(r as never, { adapter: createNoopAdapter() }).model.subsystems.components;
  expect(model(back)).toEqual(model(raw));
});

it("the profile schema accepts them", () => {
  const schema = JSON.parse(readFileSync(fileURLToPath(new URL("../schema/dtcg-profile/v1.json", import.meta.url)), "utf8"));
  const recipe = new Ajv2020({ strict: true, strictRequired: false, allowUnionTypes: true });
  recipe.compile(schema);
  const ok = recipe.getSchema(`${schema.$id}#/$defs/recipe`)!;
  expect(ok({ modes: { size: "sm" }, vars: { on: "{colors.accent}" }, css: { color: { local: "on" } }, states: [{ mode: "size.sm", css: {} }] })).toBe(true);
  expect(ok({ vars: { on: { ref: "colors.accent" } } })).toBe(false);
  expect(ok({ vars: { "--on": "red" } })).toBe(false);
});
