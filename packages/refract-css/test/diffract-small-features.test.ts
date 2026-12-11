/**
 * Small features asked for by Diffract (0.1.22):
 * - `fontSize.steps` — a named type-scale ladder anchored on `md`, so display sizes stay derived;
 * - a `fixed` container capped by a numeric `maxWidth`;
 * - `aria-<name>=<value>` and `read-only` state names;
 * - theme-prefixed `@keyframes` names, and `ref("animation.keyframes.<name>")` from a component `css`.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emitTheme } from "@theme-registry/refract/build";
import { createTheme, ref, RefractError } from "@theme-registry/refract";
import { createCssAdapter } from "../src";

const build = (raw: unknown, options: Record<string, unknown> = {}) =>
  createTheme(raw as never, { adapter: createCssAdapter(options) });
const css = (raw: unknown, options: Record<string, unknown> = {}) => String(build(raw, options).css);
const errorOf = (raw: unknown): RefractError => {
  try {
    build(raw);
  } catch (e) {
    return e as RefractError;
  }
  throw new Error("expected the build to throw");
};

describe("fontSize steps", () => {
  const ladder = ["xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"];

  it("derives every named step from base × ratio^(position − md)", () => {
    const tokens = build({ typography: { fontSize: { base: 16, unit: "px", ratio: "major-third", steps: ladder } } }).tokens;
    expect(tokens["typography.fontSize.md"].value).toBe(16);
    expect(tokens["typography.fontSize.xs"].value).toBe(10.24);
    expect(tokens["typography.fontSize.5xl"].value).toBe(61.0352);
    expect(tokens["typography.fontSize.6xl"].value).toBe(76.2939);
    expect(tokens["typography.fontSize.steps"]).toBeUndefined(); // a setting, not a token
  });

  it("the display steps re-derive on override", () => {
    const parent = build({ typography: { fontSize: { base: 16, unit: "px", ratio: "major-third", steps: ladder } } });
    const child = parent.override({ typography: { fontSize: { base: 18, unit: "px", ratio: "major-third", steps: ladder } } } as never);
    expect(child.tokens["typography.fontSize.6xl"].value).toBeCloseTo(18 * 1.25 ** 7, 3);
  });

  it("without steps the default xs…4xl ladder is unchanged", () => {
    const tokens = build({ typography: { fontSize: { base: 16, unit: "px", ratio: "major-third" } } }).tokens;
    expect(tokens["typography.fontSize.4xl"].value).toBe(48.8281);
    expect(tokens["typography.fontSize.5xl"]).toBeUndefined();
  });

  it("an authored step still wins over the derived one", () => {
    const tokens = build({ typography: { fontSize: { base: 16, unit: "px", ratio: "major-third", steps: ladder, variants: { "6xl": 80 } } } }).tokens;
    expect(tokens["typography.fontSize.6xl"].value).toBe(80);
  });

  it.each([
    [{ steps: ["sm", "lg"] }, 'includes "md"'],
    [{ steps: ["sm", "md", "md"] }, "unique"],
    [{ steps: "xs,md" }, "ordered list"],
  ])("rejects a malformed steps list (%j)", (extra, hint) => {
    const error = errorOf({ typography: { fontSize: { base: 16, unit: "px", ratio: "major-third", ...extra } } });
    expect(error.code).toBe("REFRACT_E_PROPERTY");
    expect(error.message).toContain(hint);
  });

  it("rejects steps without a ratio, and an unknown ratio (was silently no scale)", () => {
    expect(errorOf({ typography: { fontSize: { base: 16, steps: ladder } } }).message).toContain('needs a "ratio"');
    const typo = errorOf({ typography: { fontSize: { base: 16, ratio: "major-thrid" } } });
    expect(typo.code).toBe("REFRACT_E_PROPERTY");
    expect(typo.message).toContain('unknown ratio "major-thrid"');
  });
});

describe("fixed container maxWidth", () => {
  const layout = (container: unknown) => ({ layout: { spacing: { base: 4 }, container } });

  it("a number caps the stepped widths and stops stepping once reached", () => {
    const out = css(layout({ base: "fixed", maxWidth: 1000 }));
    expect(out).toContain("max-width: 992px;");
    expect(out).toContain("max-width: 1000px;");
    expect(out).not.toContain("max-width: 1280px;");
    expect(out).not.toContain("max-width: 1536px;");
    expect(out.match(/max-width: 1000px;/g)).toHaveLength(1); // no repeated cap blocks
  });

  it("a breakpoint name still stops at that breakpoint", () => {
    const out = css(layout({ base: "fixed", maxWidth: "lg" }));
    expect(out).not.toContain("max-width: 1280px;");
    expect(out).toContain("max-width: 992px;");
  });

  it("a size name or CSS length on fixed throws and points at fluid", () => {
    const error = errorOf(layout({ base: "fixed", maxWidth: "80rem" }));
    expect(error.code).toBe("REFRACT_E_LAYOUT");
    expect(error.message).toContain('base: "fluid"');
  });

  it("fluid keeps taking any cap", () => {
    expect(css(layout({ base: "fluid", maxWidth: "80rem" }))).toContain("max-width: 80rem;");
  });
});

describe("aria-<name>=<value> and read-only states", () => {
  const raw = (states: unknown) => ({
    colors: { primary: "#4dabf7", recipes: { solid: { link: { color: "primary", states } } } },
  });

  it("emits the attribute value and the pseudo-class", () => {
    const out = css(
      raw([
        { state: "aria-current=page", color: "primary.dark" },
        { state: "aria-sort=descending", color: "primary.dark" },
        { state: "aria-expanded=false", color: "primary.light" },
        { state: "read-only", color: "primary.light" },
      ]),
    );
    expect(out).toContain('.dt-colors-solid-link[aria-current="page"] {');
    expect(out).toContain('.dt-colors-solid-link[aria-sort="descending"] {');
    expect(out).toContain('.dt-colors-solid-link[aria-expanded="false"] {');
    expect(out).toContain(".dt-colors-solid-link:read-only {");
  });

  it("works as a has condition too", () => {
    const out = css({
      colors: { primary: "#4dabf7" },
      components: { recipes: { nav: { item: { css: { color: "red" }, states: [{ has: "aria-current=page", css: { color: "blue" } }] } } } },
    });
    expect(out).toContain(':has([aria-current="page"])');
  });

  it("rejects a value the ARIA attribute doesn't take", () => {
    const error = errorOf(raw([{ state: "aria-current=pgae", color: "primary.dark" }]));
    expect(error.code).toBe("REFRACT_E_STATE");
    expect(error.message).toContain("aria-current=pgae");
  });

  it("the preview pins a valued state with a valid class", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "css-aria-preview-"));
    try {
      await emitTheme({ raw: raw([{ state: "aria-current=page", color: "primary.dark" }]), adapter: createCssAdapter(), outDir, preview: true });
      const html = readFileSync(join(outDir, "preview.html"), "utf8");
      expect(html).toContain(".dt-colors-solid-link.rfp-s-aria-current-page");
      expect(html).not.toContain("rfp-s-aria-current=page");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe("keyframes", () => {
  const animation = {
    duration: { base: 200 },
    keyframes: { spin: { from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } } },
    recipes: { motion: { spinner: { keyframes: "spin", duration: "base" } } },
  };

  it("emits theme-prefixed names, so two themes on one page don't collide", () => {
    const a = css({ animation }, { prefix: "df" });
    const b = css({ animation }, { prefix: "mk" });
    expect(a).toContain("@keyframes df-spin {");
    expect(a).toContain("animation: var(--df-animation-duration) df-spin;");
    expect(b).toContain("@keyframes mk-spin {");
  });

  it("a component css names a keyframe with ref(), lowered to the emitted name", () => {
    const out = css({
      animation,
      components: { recipes: { icon: { loading: { css: { animationName: ref("animation.keyframes.spin") } } } } },
    });
    expect(out).toContain("animation-name: dt-spin;");
  });

  it("a ref to a missing keyframe fails validation", () => {
    const error = errorOf({
      animation,
      components: { recipes: { icon: { loading: { css: { animationName: ref("animation.keyframes.spni") } } } } },
    });
    expect(error.code).toBe("REFRACT_E_VALIDATION");
    expect(error.message).toContain("'animation.keyframes.spni'");
  });
});
