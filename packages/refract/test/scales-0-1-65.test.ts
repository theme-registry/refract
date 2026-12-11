/**
 * §44 — 0.1.65: `ratio` / `step` scales on borders, effects and animation (the layout generator, shared).
 */
import { describe, it, expect } from "vitest";
import { createTheme, createNoopAdapter, RefractError } from "../src/core";
import { fromDTCGProfile, toDTCG } from "../src/dtcg";

const build = (raw: unknown) => createTheme(raw as never, { adapter: createNoopAdapter() });
const tokens = (raw: unknown) => {
  const theme = build(raw);
  return new Proxy({}, { get: (_, path) => theme.resolveToken(String(path)) }) as Record<string, unknown>;
};

const raw = {
  borders: { radius: { base: 2, ratio: 2, steps: ["sm", "md", "lg"] }, width: { base: 1, step: 1, steps: { thin: 1, thick: 2 } } },
  effects: { opacity: { base: 1, step: 0.2, steps: { faint: 1, muted: 3 } }, zIndex: { base: 0, step: 100, steps: { modal: 14 } } },
  animation: { duration: { base: 200, ratio: 1.5 } },
};

describe("scales outside layout", () => {
  it("geometric and linear ramps", () => {
    const t = tokens(raw);
    expect([t["borders.radius.sm"], t["borders.radius.md"], t["borders.radius.lg"]]).toEqual([2, 4, 8]);
    expect([t["borders.width.thin"], t["borders.width.thick"]]).toEqual([1, 2]);
    expect([t["effects.opacity.faint"], t["effects.opacity.muted"], t["effects.zIndex.modal"]]).toEqual([0.2, 0.6, 1400]);
  });

  it("the default ladder is xs…4xl", () => {
    const t = tokens(raw);
    expect(t["animation.duration.xs"]).toBe(200);
    expect(t["animation.duration.md"]).toBe(450);
    expect(t["animation.duration.4xl"]).toBeDefined();
  });

  it("authored variants win over generated steps", () => {
    const t = tokens({ borders: { radius: { base: 2, ratio: 2, steps: ["sm", "md"], variants: { md: 6, full: 9999 } } } });
    expect([t["borders.radius.sm"], t["borders.radius.md"], t["borders.radius.full"]]).toEqual([2, 6, 9999]);
  });

  it("override() of the base regenerates a ratio ramp", () => {
    const t = build(raw).override({ borders: { radius: { base: 3, ratio: 2, steps: ["sm", "md", "lg"] } } });
    expect(t.resolveToken("borders.radius.lg")).toBe(12);
  });

  it("recipes and refs read the generated steps", () => {
    const t = build({ ...raw, borders: { ...raw.borders, recipes: { card: { base: { radius: "lg", width: "thin" } } } } });
    expect(JSON.stringify(t.model)).toContain("borders.radius.lg");
  });

  it("a ratio needs a number base", () => {
    expect(() => build({ borders: { radius: { base: "4px", ratio: 2 } } })).toThrow(RefractError);
    expect(() => build({ borders: { radius: { base: "4px", ratio: 2 } } })).toThrow(/number base/);
  });

  it("ratio and step together fail", () => {
    expect(() => build({ animation: { duration: { base: 100, ratio: 2, step: 50 } } })).toThrow(/only one of/);
  });

  it("structured effects (shadows) are untouched", () => {
    expect(() => build({ effects: { shadow: { base: { offsetX: 0, offsetY: 1, blur: 2, color: "#000" } } } })).not.toThrow();
  });

  it("round-trips through the DTCG profile", () => {
    expect(build(fromDTCGProfile(toDTCG(raw as never, { profile: true }))).tokens).toEqual(build(raw).tokens);
  });
});
