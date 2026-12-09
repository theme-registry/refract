/**
 * `colors.lightness: [hi, lo]` — the theme-wide range numeric colour steps map into (Diffract request,
 * §27): label 0 → hi, 1000 → lo, linear between; unset keeps `L = (1000 − label) / 10`, clamped 5–98.
 */
import { describe, it, expect } from "vitest";
import { createTheme, createNoopAdapter, RefractError } from "@theme-registry/refract";
import { readDTCGProfileSet } from "../src/dtcg/resolver";
import { writeDTCGProfile } from "../src/dtcg/profileWriter";

const STEPS = [50, 100, 500, 800, 900, 950];
const build = (colors: Record<string, unknown>) => createTheme({ colors } as never, { adapter: createNoopAdapter() });
/** Each step's lightness, as the token records it (`{ fn: "setL", arg: L }`). */
const ladder = (theme: ReturnType<typeof build>, name: string) =>
  Object.fromEntries(STEPS.map(s => [s, theme.tokens[`colors.${name}.${s}`]?.arg]));

describe("colors.lightness", () => {
  it("maps labels linearly into the range", () => {
    const theme = build({ lightness: [98, 12], neutral: { base: "#868e96", steps: STEPS } });
    expect(ladder(theme, "neutral")).toEqual({ 50: 93.7, 100: 89.4, 500: 55, 800: 29.2, 900: 20.6, 950: 16.3 });
  });

  it("keeps today's mapping when unset", () => {
    const theme = build({ neutral: { base: "#868e96", steps: STEPS } });
    expect(ladder(theme, "neutral")).toEqual({ 50: 95, 100: 90, 500: 50, 800: 20, 900: 10, 950: 5 });
  });

  it("gives the same label the same lightness in every palette", () => {
    const theme = build({ lightness: [97, 18], red: { base: "#e03131", steps: STEPS }, blue: { base: "#1c7ed6", steps: STEPS } });
    expect(ladder(theme, "red")).toEqual(ladder(theme, "blue"));
  });

  it("keeps 0 / 1000 as pure white / black, and an authored step wins", () => {
    const theme = build({
      lightness: [98, 12],
      neutral: { base: "#868e96", steps: [0, 900, 1000], variants: { "900": "#222222" } },
    });
    expect(theme.tokens["colors.neutral.0"].arg).toBe(100);
    expect(theme.tokens["colors.neutral.1000"].arg).toBe(0);
    expect(String(theme.resolveToken("colors.neutral.900"))).toBe("rgb(34, 34, 34)");
  });

  it("rejects a range that isn't [hi, lo] with 0 ≤ lo < hi ≤ 100", () => {
    for (const bad of [[12, 98], [98], [101, 10], [50, -1], "98,12"]) {
      try {
        build({ lightness: bad, neutral: { base: "#868e96", steps: STEPS } });
        throw new Error(`accepted ${JSON.stringify(bad)}`);
      } catch (e) {
        expect((e as RefractError).code).toBe("REFRACT_E_STEPS");
        expect((e as Error).message).toMatch(/colors\.lightness must be \[hi, lo\]/);
      }
    }
  });

  it("is not a palette: no colors.lightness token", () => {
    const theme = build({ lightness: [98, 12], neutral: { base: "#868e96", steps: STEPS } });
    expect(Object.keys(theme.tokens).some(p => p.startsWith("colors.lightness"))).toBe(false);
  });

  it("survives the DTCG profile round trip", () => {
    const raw = { colors: { lightness: [98, 12], neutral: { base: "#868e96", steps: STEPS } } };
    const files = writeDTCGProfile(raw as never);
    expect((files.files["base.tokens.json"] as any).$extensions["com.theme-registry.refract.profile"].colors).toEqual({ lightness: [98, 12] });
    const back = readDTCGProfileSet(files).raw as any;
    expect(back.colors.lightness).toEqual([98, 12]);
    expect(ladder(createTheme(back, { adapter: createNoopAdapter() }), "neutral")).toEqual(ladder(build(raw.colors), "neutral"));
  });

  it("is inherited by override() children, and a child can set its own", () => {
    const parent = build({ lightness: [98, 12], neutral: { base: "#868e96", steps: STEPS } });
    const child = parent.override({ colors: { red: { base: "#e03131", steps: STEPS } } } as never);
    expect(ladder(child, "red")).toEqual(ladder(parent, "neutral"));
    expect(child.model.subsystems.colors!.settings).toEqual({ lightness: [98, 12] });
    const own = parent.override({ colors: { lightness: [90, 30] } } as never);
    expect(own.model.subsystems.colors!.settings).toEqual({ lightness: [90, 30] });
    expect(ladder(own, "neutral")).not.toEqual(ladder(parent, "neutral"));
  });
});
