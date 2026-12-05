// effects.gradient (§27): a gradient token next to `effects.shadow`. Stops name colour tokens, so the
// gradient follows the palette; a variant / responsive entry / mode merges onto its source. These tests
// cover the format-neutral side (Model, validation, DTCG); each adapter tests its own output.
import { describe, it, expect } from "vitest";
import { createTheme, createNoopAdapter, RefractError } from "../src/core";
import { importDTCG, toDTCG, type DTCGDocument } from "../src/dtcg";

const colors = {
  amber: { base: "#f59f00", steps: [100, 300] },
  blue: { base: "#1c7ed6", steps: [700] },
  surface: "#ffffff",
};
const ramp = [{ color: "colors.amber.100", at: 0 }, { color: "colors.blue.700", at: 100 }];

const build = (gradient: unknown, extra: Record<string, unknown> = {}) =>
  createTheme({ colors, effects: { gradient, ...extra } } as never, { adapter: createNoopAdapter() });
const struct = (theme: ReturnType<typeof build>, path: string) => theme.tokens[path].struct;

describe("the gradient value", () => {
  it("is a linear, top-to-bottom gradient by default", () => {
    expect(struct(build({ stops: ramp }), "effects.gradient")).toEqual([{ type: "linear", angle: 180, stops: ramp }]);
  });

  it("takes radial and conic, each with its own geometry", () => {
    const t = build({
      stops: ramp,
      variants: {
        glow: { type: "radial", shape: "circle", position: [30, 20] },
        wheel: { type: "conic", angle: 45, position: [50, 50] },
      },
    });
    expect(struct(t, "effects.gradient.glow")).toEqual([{ type: "radial", shape: "circle", position: [30, 20], stops: ramp }]);
    expect(struct(t, "effects.gradient.wheel")).toEqual([{ type: "conic", angle: 45, position: [50, 50], stops: ramp }]);
  });

  it("takes an array of gradients as layers, first on top", () => {
    const t = build({ stops: ramp, variants: { layered: [{ type: "radial", stops: ramp }, { angle: 90, stops: ramp }] } });
    expect(struct(t, "effects.gradient.layered")).toHaveLength(2);
    expect((struct(t, "effects.gradient.layered") as any)[0].type).toBe("radial");
  });

  it("needs no default: a set of named gradients has a `none` base", () => {
    const t = build({ variants: { sunset: { stops: ramp } } });
    expect(t.tokens["effects.gradient"].value).toBe("none");
    expect(struct(t, "effects.gradient.sunset")).toEqual([{ type: "linear", angle: 180, stops: ramp }]);
  });
});

describe("a variant is a delta on its source", () => {
  it("merges key by key, so changing the angle keeps the stops", () => {
    const t = build({ angle: 90, stops: ramp, variants: { vertical: { angle: 180 } } });
    expect(struct(t, "effects.gradient.vertical")).toEqual([{ type: "linear", angle: 180, stops: ramp }]);
  });

  it("replaces the whole stop list when it sets stops", () => {
    const fade = [{ color: "colors.surface" }, { color: "transparent" }];
    const t = build({ angle: 90, stops: ramp, variants: { fade: { stops: fade } } });
    expect(struct(t, "effects.gradient.fade")).toEqual([{ type: "linear", angle: 90, stops: fade }]);
  });

  it("keeps only the stops when it switches type", () => {
    const t = build({ angle: 90, stops: ramp, variants: { glow: { type: "radial" } } });
    expect(struct(t, "effects.gradient.glow")).toEqual([{ type: "radial", stops: ramp }]);
  });

  it("merges a responsive entry onto the variant it targets", () => {
    const t = build({
      angle: 90,
      stops: ramp,
      variants: { vertical: { angle: 180 } },
      responsive: [{ breakpoint: "md", target: "vertical", angle: 135 }, { breakpoint: "lg", angle: 45 }],
    });
    const [vertical, root] = t.model.subsystems.effects.properties.gradient.responsive!;
    expect(vertical.overrides!.base.struct).toEqual([{ type: "linear", angle: 135, stops: ramp }]);
    expect(root.overrides!.base.struct).toEqual([{ type: "linear", angle: 45, stops: ramp }]);
  });

  it("merges a mode onto its source too", () => {
    const t = build({ angle: 90, stops: ramp, modes: [{ mode: "dark", angle: 270 }] });
    expect(t.model.subsystems.effects.properties.gradient.modes![0].overrides!.base.struct).toEqual([
      { type: "linear", angle: 270, stops: ramp },
    ]);
  });
});

describe("fails loud", () => {
  const fails = (gradient: unknown, message: RegExp) => expect(() => build(gradient)).toThrow(message);

  it("on a stop that names no colour token, listing each one", () => {
    let error: unknown;
    try {
      build({ stops: [{ color: "colors.amberr.100" }, { color: "colors.blue.700" }], variants: { x: { stops: [{ color: "colors.nope" }, { color: "transparent" }] } } });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(RefractError);
    expect((error as RefractError).code).toBe("REFRACT_E_VALIDATION");
    expect((error as Error).message).toMatch(/unknown colour token 'colors\.amberr\.100'/);
    expect((error as Error).message).toMatch(/unknown colour token 'colors\.nope'/);
  });

  it("on a literal colour, a raw CSS string, too few stops or stops out of order", () => {
    fails({ stops: [{ color: "#ff0000" }, { color: "colors.blue.700" }] }, /colour token path .* make a literal colour a colour token/);
    fails("linear-gradient(red, blue)", /raw CSS strings are not accepted/);
    fails({ stops: [{ color: "colors.blue.700" }] }, /at least two stops/);
    fails({ stops: [{ color: "colors.blue.700", at: 60 }, { color: "colors.amber.100", at: 40 }] }, /can't go down/);
    fails({ stops: [{ color: "colors.blue.700", at: 120 }, { color: "colors.amber.100" }] }, /percentage from 0 to 100/);
  });

  it("on geometry that doesn't belong to the type, or an unknown field", () => {
    fails({ shape: "circle", stops: ramp }, /shape doesn't apply to a linear gradient/);
    fails({ type: "radial", angle: 45, stops: ramp }, /angle doesn't apply to a radial gradient/);
    fails({ type: "diamond", stops: ramp }, /type must be "linear", "radial" or "conic"/);
    fails({ repeat: true, stops: ramp }, /unknown gradient field "repeat"/);
    fails({ stops: [{ color: "colors.blue.700", opacity: 0.5 }, { color: "colors.amber.100" }] }, /unknown stop field "opacity"/);
  });

  it("accepts two stops at the same position (a hard edge)", () => {
    expect(() => build({ stops: [{ color: "colors.blue.700", at: 50 }, { color: "colors.amber.100", at: 50 }] })).not.toThrow();
  });
});

describe("effects recipes", () => {
  it("name a gradient with backgroundImage", () => {
    const t = build({ stops: ramp, variants: { glow: { type: "radial" } } }, { recipes: { bg: { hero: { backgroundImage: "glow" }, page: { backgroundImage: "base" } } } });
    const groups = t.model.subsystems.effects.ruleSets!.bg;
    expect(groups.hero.declarations["background-image"]).toEqual({ ref: "effects.gradient.glow" });
    expect(groups.page.declarations["background-image"]).toEqual({ ref: "effects.gradient" });
  });
});

describe("DTCG", () => {
  it("exports a gradient as a DTCG gradient, every stop with a position", () => {
    const doc = toDTCG(build({ angle: 90, stops: [{ color: "colors.amber.100" }, { color: "colors.amber.300" }, { color: "colors.blue.700", at: 100 }] })) as any;
    expect(doc.gradient.$type).toBe("gradient");
    expect(doc.gradient.$root.$value.map((s: any) => s.position)).toEqual([0, 0.5, 1]);
    expect(doc.gradient.$root.$value[0].color).toMatchObject({ colorSpace: "srgb" });
  });

  it("leaves out a layered gradient, which DTCG can't express", () => {
    const doc = toDTCG(build({ stops: ramp, variants: { layered: [{ stops: ramp }, { stops: ramp }] } })) as any;
    expect(doc.gradient.$root).toBeDefined();
    expect(doc.gradient.layered).toBeUndefined();
  });

  it("imports a gradient whose stops alias colour tokens", () => {
    const { raw, report } = importDTCG({
      color: { $type: "color", amber: { $value: "#f59f00" }, blue: { $value: "#1c7ed6" } },
      gradient: {
        $type: "gradient",
        sunset: { $value: [{ color: "{color.amber}", position: 0 }, { color: "{color.blue}", position: 0.75 }] },
      },
    } as unknown as DTCGDocument);
    const sunset = (raw.effects as any).gradient.variants.sunset;
    expect(sunset.stops).toEqual([{ color: "colors.amber", at: 0 }, { color: "colors.blue", at: 75 }]);
    expect(report.unmapped.find(u => u.path.startsWith("gradient"))).toBeUndefined();
    const theme = createTheme(raw as never, { adapter: createNoopAdapter() });
    expect(theme.tokens["effects.gradient.sunset"].struct).toBeDefined();
  });

  it("reports a gradient with a literal stop instead of guessing", () => {
    const { report } = importDTCG({
      color: { $type: "color", amber: { $value: "#f59f00" } },
      gradient: { $type: "gradient", mixed: { $value: [{ color: "{color.amber}", position: 0 }, { color: "#000000", position: 1 }] } },
    } as unknown as DTCGDocument);
    expect(report.unmapped.find(u => u.path === "gradient.mixed")?.reason).toMatch(/literal colour/);
  });
});
