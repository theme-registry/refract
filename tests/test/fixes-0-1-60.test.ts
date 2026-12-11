/**
 * §39 — fixes from an outside review of 0.1.58:
 * - a generated shade whose colour changes base per mode warns `REFRACT_W_MODE_SHADE` where it's used;
 * - the package needs no `typescript`: no peer range, and the vendored helper ships as JS.
 */
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTheme, ref } from "@theme-registry/refract";
import { createCssAdapter } from "@theme-registry/refract-css";

type Built = { css: string; warnings: readonly { code: string; path: string; message: string }[] };
const build = (raw: unknown): Built => createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as Built;
const shades = (raw: unknown) => build(raw).warnings.filter(w => w.code === "REFRACT_W_MODE_SHADE");

const accent = { base: "#703acb", modes: [{ mode: "dark", base: "#a080e0" }] };
const usingDark = { components: { recipes: { button: { solid: { css: { background: ref("colors.accent.dark") } } } } } };

describe("generated shades that don't follow a mode warn (0.1.60)", () => {
  it("when a recipe uses one, naming the mode, the reader and the fix", () => {
    const [w, ...rest] = shades({ colors: { accent }, ...usingDark });
    expect(rest).toEqual([]);
    expect(w?.path).toBe("colors.accent.dark");
    expect(w?.message).toContain('mode "dark"');
    expect(w?.message).toContain("components.recipes.button");
    expect(w?.message).toContain('target: "dark"');
  });

  it("when another token aliases one", () => {
    expect(shades({ colors: { accent, hover: { ref: "colors.accent.dark" } } }).map(w => w.path)).toEqual(["colors.accent.dark"]);
  });

  it("not when nothing uses the shade, or the mode sets it", () => {
    expect(shades({ colors: { accent } })).toEqual([]);
    const targeted = { ...accent, modes: [...accent.modes, { mode: "dark", target: "dark", base: "#c0a0ff" }] };
    expect(shades({ colors: { accent: targeted }, ...usingDark })).toEqual([]);
  });

  it("not when the colour's base is the same in every mode", () => {
    expect(shades({ colors: { accent: "#703acb" }, ...usingDark })).toEqual([]);
  });

  it("leaves the output unchanged", () => {
    expect(build({ colors: { accent }, ...usingDark }).css).toContain("--df-colors-accent-dark");
  });
});

describe("no typescript needed (0.1.60)", () => {
  const root = dirname(createRequire(import.meta.url).resolve("@theme-registry/refract/package.json"));
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

  it("declares no typescript peer", () => {
    expect(pkg.peerDependencies?.typescript).toBeUndefined();
  });

  it("ships the colour helper as JS", () => {
    const helper = join(root, "dist", "vendor", "color-math.js");
    expect(existsSync(helper)).toBe(true);
    expect(readFileSync(helper, "utf8")).not.toMatch(/:\s*(number|string)\b[,)]/);
  });
});
