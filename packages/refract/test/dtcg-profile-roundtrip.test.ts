/**
 * The Refract DTCG profile round trip: raw theme → profile files (writeDTCGProfile) → raw theme
 * (readDTCGProfileSet) builds the same theme. Compared on the built Model, which is what every adapter
 * renders from, over the shared golden fixtures and the profile example.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createTheme, createNoopAdapter } from "../src/core";
import { readDTCGProfileSet } from "../src/dtcg/resolver";
import { writeDTCGProfile } from "../src/dtcg/profileWriter";
import { fixtures, responsiveComponents, statesTheme } from "../../theme-fixtures/src/index.mjs";
import Ajv2020 from "ajv/dist/2020";

const build = (raw: unknown) => createTheme(raw as never, { adapter: createNoopAdapter() });
const roundTrip = (raw: unknown) => readDTCGProfileSet(writeDTCGProfile(raw as never)).raw;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8"));

const cases: Record<string, unknown> = {
  reactSc: fixtures.reactSc.rawTheme,
  layout: fixtures.layout.rawTheme,
  responsiveComponents: responsiveComponents.rawTheme,
  statesTheme: statesTheme.rawTheme,
  "aliases and modes": {
    breakpoints: { sm: 576, md: 768 },
    colors: {
      accent: { base: "#e64980", modes: [{ mode: "dark", base: "#f783ac" }] },
      highlight: { ref: "colors.accent" },
      link: { base: { ref: "colors.accent" }, variants: { hover: { ref: "colors.accent.dark" } }, modes: [{ mode: "dark", ref: "colors.accent.light" }] },
      soft: { base: "#4c6ef5", lightenBy: 12, variants: { muted: { modifiers: [{ adjust: { c: 0.5 } }] } } },
    },
    typography: { fontSize: { base: 16, ratio: "major-third", precision: 2 }, textTransform: { base: "none", variants: { upper: "uppercase" } } },
    layout: { spacing: { base: 4, step: 4, steps: { sm: 2, md: 3 }, responsive: [{ breakpoint: "sm", query: "max", target: "md", base: 8 }] } },
    animation: { duration: { base: 200, variants: { slow: 400 } }, easing: { base: "ease-out", variants: { spring: "cubic-bezier(0.2, 0.8, 0.2, 1)" } } },
  },
  "recipe states: aria, has, within": {
    components: {
      recipes: {
        checkbox: {
          root: {
            css: { display: "inline-flex" },
            variants: { compact: { css: { gap: "4px" } } },
            states: [{ has: "focus-visible", css: { outline: "2px solid" } }],
          },
          tick: {
            css: { opacity: "0" },
            states: [
              { has: "checked", within: "root", css: { opacity: "1" } },
              { state: "hover", has: { state: "aria-invalid" }, within: "root", css: { color: "red" } },
              { state: "aria-selected", css: { color: "blue" } },
            ],
          },
        },
      },
    },
  },
  gradients: {
    breakpoints: { md: 768 },
    colors: { amber: { base: "#f59f00", steps: [100, 300] }, blue: { base: "#1c7ed6", steps: [700] }, surface: "#ffffff" },
    effects: {
      gradient: {
        angle: 90,
        stops: [{ color: "colors.amber.100", at: 0 }, { color: "colors.amber.300" }, { color: "colors.blue.700", at: 100 }],
        variants: {
          vertical: { angle: 180 },
          glow: { type: "radial", shape: "circle", position: [30, 20] },
          wheel: { type: "conic", angle: 45 },
          fade: { stops: [{ color: "colors.surface" }, { color: "transparent" }] },
        },
        responsive: [{ breakpoint: "md", target: "vertical", angle: 135 }],
      },
      recipes: { bg: { hero: { backgroundImage: "glow" } } },
    },
  },
  "pseudo blocks": {
    colors: { text: "#222222", placeholder: "#888888" },
    components: {
      recipes: {
        field: {
          input: {
            css: { color: { ref: "colors.text" } },
            pseudo: {
              placeholder: {
                css: { color: { ref: "colors.placeholder" } },
                states: [{ state: "disabled", css: { opacity: "0.5" } }],
              },
              after: { css: { content: '"*"' } },
            },
            variants: { bare: { pseudo: { after: null } } },
          },
        },
      },
    },
    globals: { elements: { input: { pseudo: { placeholder: { color: { ref: "colors.placeholder" } } } } } },
  },
};

describe("profile round trip: raw → DTCG → raw", () => {
  for (const [name, raw] of Object.entries(cases)) {
    it(`${name} builds the same model`, () => {
      expect(build(roundTrip(raw)).model).toEqual(build(raw).model);
    });
  }

  it("the example profile reads, writes and reads back to the same model", () => {
    const base = read("./fixtures/dtcg-profile/base.tokens.json");
    const dark = read("./fixtures/dtcg-profile/dark.tokens.json");
    const resolver = read("./fixtures/dtcg-profile/resolver.json");
    const once = readDTCGProfileSet({ resolver, files: { "base.tokens.json": base, "dark.tokens.json": dark } }).raw;
    expect(build(roundTrip(once)).model).toEqual(build(once).model);
  });

  it("writes files that pass the profile JSON Schema", () => {
    const ajv = new Ajv2020({ strict: true, strictRequired: false, allErrors: true, allowUnionTypes: true });
    const validate = ajv.compile(read("../schema/dtcg-profile/v1.json"));
    for (const [name, raw] of Object.entries(cases)) {
      const { files, resolver } = writeDTCGProfile(raw as never);
      for (const [file, doc] of Object.entries(files)) {
        expect(validate(doc), `${name} ${file}: ${JSON.stringify(validate.errors?.slice(0, 3))}`).toBe(true);
      }
      const modifier = (resolver.modifiers as any)?.mode?.$extensions?.["com.theme-registry.refract.profile"];
      if (modifier) expect(ajv.getSchema(`${validate.schema && (validate.schema as any).$id}#/$defs/modifierExtension`)!(modifier)).toBe(true);
    }
  });

  it("writes generated tokens with a marker and real values", () => {
    const { files } = writeDTCGProfile({ colors: { brand: { base: "#4c6ef5" } } } as never);
    const brand = (files["base.tokens.json"] as any).colors.brand;
    expect(brand.dark.$extensions["com.theme-registry.refract.profile"].generated).toBe("tones");
    expect(brand.dark.$value.hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("writes a base alias with $root and dark mode as a resolver modifier", () => {
    const { resolver, files } = writeDTCGProfile(cases["aliases and modes"] as never);
    expect((files["base.tokens.json"] as any).colors.highlight.$root.$value).toBe("{colors.accent.$root}");
    expect((resolver.modifiers as any).mode.contexts).toEqual({ light: [], dark: [{ $ref: "dark.tokens.json" }] });
    expect((files["dark.tokens.json"] as any).colors.link.$root.$value).toBe("{colors.accent.light}");
  });
});

describe("profile round trip — named modes", () => {
  const raw = {
    colors: {
      danger: { base: "#e03131", modes: [{ mode: "dark", base: "#ff6b6b" }] },
      fill: { base: "#4c6ef5", modes: [{ mode: "tone.danger", ref: "colors.danger" }, { mode: "tone.success", base: "#2f9e44" }] },
      size: { base: "#000000", modes: [{ mode: "density.compact", base: "#111111" }] },
    },
  };

  it("writes one modifier and one file per mode value, then reads the same theme", () => {
    const { resolver, files } = writeDTCGProfile(raw as never);
    expect(Object.keys(resolver.modifiers ?? {})).toEqual(["mode", "tone", "density"]);
    expect((resolver.modifiers as any).tone).toMatchObject({ default: "default", $extensions: { "com.theme-registry.refract.profile": { as: "modes", mode: "tone" } } });
    expect(Object.keys(files).sort()).toEqual(["base.tokens.json", "dark.tokens.json", "density.compact.tokens.json", "tone.danger.tokens.json", "tone.success.tokens.json"]);
    const back = roundTrip(raw) as any;
    expect(back.colors.fill.modes).toEqual([{ mode: "tone.danger", ref: "colors.danger" }, { mode: "tone.success", base: expect.anything() }]);
    expect(back.modes).toEqual({ theme: ["dark", "light"], tone: ["danger", "success"], density: ["compact"] });
    expect(() => createTheme(back, { adapter: createNoopAdapter() })).not.toThrow();
  });
});
