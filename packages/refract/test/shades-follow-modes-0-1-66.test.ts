/**
 * §45 — 0.1.66: `shadesFollowModes` (opt-in): generated shades follow a mode that changes their colour's base.
 */
import { describe, it, expect } from "vitest";
import { createTheme, createNoopAdapter } from "../src/core";
import { createCssAdapter } from "../../refract-css/src";

const raw = {
  colors: {
    brand: { base: "#4c6ef5", text: "#ffffff", harmony: "complement", modes: [{ mode: "dark", base: "#91a7ff" }, { mode: "dark", target: "darker", base: "#000000" }] },
    neutral: { base: "#868e96", steps: [100, 900], modes: [{ mode: "tone.warm", base: "#a08c7d" }] },
    fixed: { base: "#e03131" },
  },
  components: { recipes: { b: { x: { css: { background: { ref: "colors.brand.dark" } } } } } },
};
const css = (opts = {}) => createTheme(raw as never, { adapter: createCssAdapter(), ...opts }) as unknown as { css: string; warnings: { code: string }[]; override: (p: unknown) => { css: string } };
const darkBlock = (s: string) => s.slice(s.indexOf('[data-theme="dark"]'));

describe("shadesFollowModes", () => {
  it("off: output unchanged and the shade warning stays", () => {
    const off = css();
    expect(css({ shadesFollowModes: false }).css).toBe(off.css);
    expect(off.warnings.map(w => w.code)).toContain("REFRACT_W_MODE_SHADE");
    expect(darkBlock(off.css)).not.toContain("--dt-colors-brand-dark:");
  });

  it("on: each generated shade gets a value in the mode, computed from the mode's base", () => {
    const on = css({ shadesFollowModes: true });
    const dark = darkBlock(on.css);
    for (const v of ["light", "lighter", "dark", "complement"]) expect(dark).toContain(`--dt-colors-brand-${v}:`);
    expect(on.warnings.map(w => w.code)).not.toContain("REFRACT_W_MODE_SHADE");
  });

  it("a shade the mode sets itself wins", () => {
    const dark = darkBlock(css({ shadesFollowModes: true }).css);
    expect(dark.match(/--dt-colors-brand-darker:[^;]*/g)).toEqual(["--dt-colors-brand-darker: rgb(0, 0, 0)"]);
  });

  it("steps follow other modes too; colours without a mode are untouched", () => {
    const out = css({ shadesFollowModes: true }).css;
    const warm = out.slice(out.indexOf('[data-tone="warm"]'));
    expect(warm).toContain("--dt-colors-neutral-100:");
    expect(warm).toContain("--dt-colors-neutral-900:");
    expect(out.match(/--dt-colors-fixed-dark:/g)?.length).toBe(1);
  });

  it("the followed shade is the generator applied to the mode's base", () => {
    const followed = createTheme(raw as never, { adapter: createNoopAdapter(), shadesFollowModes: true });
    const solo = createTheme({ colors: { brand: { base: "#91a7ff" } } } as never, { adapter: createNoopAdapter() });
    const entry = followed.model.subsystems.colors!.properties!.brand.modes!.find(e => e.mode === "dark" && e.target === "dark");
    expect(entry?.overrides.base?.value).toBe(solo.resolveToken("colors.brand.dark"));
  });

  it("override() children keep the option", () => {
    const child = css({ shadesFollowModes: true }).override({ colors: { brand: { base: "#12b886", modes: [{ mode: "dark", base: "#63e6be" }] } } });
    expect(darkBlock(child.css)).toContain("--dt-colors-brand-dark:");
  });
});
