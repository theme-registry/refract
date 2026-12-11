/**
 * General modes, core side (§27 build plan step 1): `"<mode>.<value>"` on token `modes` / `responsive`
 * entries and on recipe / globals `states` / `responsive` entries, the optional registry (list = theme,
 * map = all), the post-build checks (ADR 0003, reserved names, theme mode in recipes) and the warnings.
 */
import { describe, it, expect } from "vitest";
import { createTheme, createNoopAdapter, RefractError } from "@theme-registry/refract";

const build = (raw: unknown) => createTheme(raw as never, { adapter: createNoopAdapter() });
const failure = (raw: unknown): RefractError => {
  try {
    build(raw);
  } catch (e) {
    return e as RefractError;
  }
  throw new Error("expected the build to fail");
};
const failures = (raw: unknown): string[] => {
  const err = failure(raw);
  expect(err.code).toBe("REFRACT_E_VALIDATION");
  return (err as RefractError & { failures: string[] }).failures;
};

const colors = (fill: Record<string, unknown>) => ({ colors: { accent: { base: "#4c6ef5" }, fill: { base: "#e64980", ...fill } } });
const recipe = (states: unknown[], extra: Record<string, unknown> = {}) => ({
  components: { recipes: { step: { root: { css: { padding: "4px" }, states, ...extra } } } },
});
const overridesOf = (theme: ReturnType<typeof build>) => theme.model.subsystems.components!.ruleSets!.step.root.overrides;

describe("modes on tokens", () => {
  it("takes a non-theme mode value and keeps it as '<mode>.<value>'", () => {
    const theme = build(colors({ modes: [{ mode: "tone.danger", base: "#e03131" }] }));
    expect(theme.model.subsystems.colors!.properties!.fill.modes![0].mode).toBe("tone.danger");
  });

  it("writes the theme mode bare: 'theme.dark' is 'dark'", () => {
    const theme = build(colors({ modes: [{ mode: "theme.dark", base: "#f783ac" }] }));
    expect(theme.model.subsystems.colors!.properties!.fill.modes![0].mode).toBe("dark");
  });

  it("lets responsive[].mode name the token's own non-theme mode", () => {
    const theme = build(colors({
      modes: [{ mode: "tone.danger", base: "#e03131" }],
      responsive: [{ breakpoint: "md", mode: "tone.danger", base: "#c92a2a" }],
    }));
    expect(theme.model.subsystems.colors!.properties!.fill.responsive![0].mode).toBe("tone.danger");
  });

  it("fails when one token uses the theme mode and another mode (ADR 0003)", () => {
    const list = failures(colors({ modes: [{ mode: "dark", base: "#f783ac" }, { mode: "tone.danger", base: "#e03131" }] }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatch(/colors\.fill: a token reacts to one mode, not theme and tone.*dark on the roles\)$/);
  });

  it("fails when one token uses two non-theme modes, through responsive too", () => {
    const list = failures(colors({
      modes: [{ mode: "tone.danger", base: "#e03131" }],
      responsive: [{ breakpoint: "md", mode: "density.compact", base: "#c92a2a" }],
    }));
    expect(list[0]).toMatch(/not tone and density/);
  });

  it("allows the cross-mode case through a reference", () => {
    const theme = build({
      colors: {
        danger: { base: "#e03131", modes: [{ mode: "dark", base: "#ff6b6b" }] },
        fill: { base: "#e64980", modes: [{ mode: "tone.danger", ref: "colors.danger" }] },
      },
    });
    expect(theme.warnings).toEqual([]);
  });

  it("rejects a combination on a token entry", () => {
    expect(failures(colors({ modes: [{ mode: ["tone.danger", "size.sm"], base: "#e03131" }] }))[0]).toMatch(/takes one value, not a list/);
  });

  it("rejects the reserved value, a dot in a value and a bad mode name, all at once", () => {
    const list = failures({
      colors: {
        a: { base: "#e64980", modes: [{ mode: "tone.default", base: "#e03131" }] },
        b: { base: "#e64980", modes: [{ mode: "tone.very.dark", base: "#e03131" }] },
        c: { base: "#e64980", modes: [{ mode: "Tone.danger", base: "#e03131" }] },
      },
    });
    expect(list).toHaveLength(3);
    expect(list[0]).toMatch(/colors\.a: 'default' is reserved/);
    expect(list[1]).toMatch(/colors\.b: bad value 'very\.dark' for mode 'tone'/);
    expect(list[2]).toMatch(/colors\.c: mode name 'Tone' must be lowercase/);
  });
});

describe("the modes registry", () => {
  it("keeps the theme list form: a custom theme value is declared there", () => {
    expect(() => build({ modes: ["dark", "light", "hc"], ...colors({ modes: [{ mode: "hc", base: "#000" }] }) })).not.toThrow();
    expect(failures(colors({ modes: [{ mode: "hc", base: "#000" }] }))[0]).toMatch(/unknown appearance mode 'hc'/);
  });

  it("declares non-theme modes by use when there's no map", () => {
    expect(() => build(colors({ modes: [{ mode: "brand.b", base: "#000" }] }))).not.toThrow();
  });

  it("checks every mode against a map, with the theme defaulting to dark / light", () => {
    const registry = { modes: { tone: ["danger", "success"] } };
    expect(() => build({ ...registry, ...colors({ modes: [{ mode: "tone.danger", base: "#000" }] }) })).not.toThrow();
    expect(() => build({ ...registry, colors: { x: { base: "#fff", modes: [{ mode: "dark", base: "#000" }] } } })).not.toThrow();
    expect(failures({ ...registry, ...colors({ modes: [{ mode: "tone.dangr", base: "#000" }] }) })[0]).toMatch(
      /unknown value for mode 'tone': 'dangr' — declare it.*\(known: danger, success\)/,
    );
    expect(failures({ ...registry, ...recipe([{ mode: "size.sm", css: { padding: "2px" } }]) })[0]).toMatch(
      /unknown mode 'size'/,
    );
  });

  it("fails right away on a malformed registry", () => {
    expect(failure({ modes: "dark" }).code).toBe("REFRACT_E_MODE");
    expect(failure({ modes: { size: ["sm", "default"] } }).message).toMatch(/'default' is reserved/);
    expect(failure({ modes: { size: "sm" } }).message).toMatch(/'size' needs a list of values/);
  });
});

describe("modes on recipes", () => {
  it("takes a states entry with only a mode", () => {
    const theme = build(recipe([{ mode: "size.sm", css: { padding: "2px" } }]));
    expect(overridesOf(theme)).toEqual([{ mode: "size.sm", declarations: { padding: { value: "2px" } } }]);
  });

  it("sorts a combination by mode name and collapses a one-value list", () => {
    const theme = build(recipe([
      { mode: ["size.sm", "density.compact"], state: "hover", css: { padding: "2px" } },
      { mode: ["size.lg"], css: { padding: "8px" } },
    ]));
    expect(overridesOf(theme).map(o => o.mode)).toEqual([["density.compact", "size.sm"], "size.lg"]);
  });

  it("takes a mode on responsive entries and pseudo blocks", () => {
    const theme = build(recipe([], {
      responsive: [{ breakpoint: "md", mode: "size.sm", css: { padding: "3px" } }],
      pseudo: { before: { css: { content: '""' }, states: [{ mode: "size.sm", css: { width: "2px" } }] } },
    }));
    const overrides = overridesOf(theme);
    expect(overrides.find(o => o.breakpoint === "md")?.mode).toBe("size.sm");
    expect(overrides.filter(o => o.pseudo === "before").map(o => o.mode)).toEqual([undefined, "size.sm"]);
  });

  it("takes a mode in every recipe subsystem and on globals elements", () => {
    const theme = build({
      colors: { brand: { base: "#4c6ef5" }, recipes: { solid: { brand: { background: "brand", states: [{ mode: "tone.danger", background: "brand" }] } } } },
      globals: { elements: { a: { color: "red", states: [{ mode: "tone.danger", color: "blue" }] } } },
    });
    expect(theme.model.subsystems.colors!.ruleSets!.solid.brand.overrides[0].mode).toBe("tone.danger");
    expect(JSON.stringify(theme.model.subsystems.globals)).toContain('"mode":"tone.danger"');
  });

  it("rejects the theme mode in a recipe, bare or written out", () => {
    const list = failures(recipe([{ mode: "dark", css: { padding: "2px" } }, { mode: "theme.dark", css: { padding: "1px" } }]));
    expect(list).toHaveLength(2);
    expect(list[0]).toMatch(/components\.recipes\.step\.root: recipe modes take '<mode>\.<value>'/);
  });

  it("rejects two values of one mode in a combination", () => {
    expect(failures(recipe([{ mode: ["size.sm", "size.lg"], css: { padding: "2px" } }]))[0]).toMatch(/two values of mode 'size'/);
  });

  it("still needs a condition on a states entry", () => {
    expect(failure(recipe([{ css: { padding: "2px" } }])).message).toMatch(/needs a `state`, a `has`, a `within` or a `mode`/);
  });
});

describe("mode warnings", () => {
  it("has none for a theme without modes", () => {
    expect(build(colors({})).warnings).toEqual([]);
  });

  it("warns when two recipe modes set one property, unless a combination entry covers it", () => {
    const states = [
      { mode: "size.sm", css: { fontSize: "12px", padding: "2px" } },
      { mode: "density.compact", css: { fontSize: "11px" } },
    ];
    const [warning] = build(recipe(states)).warnings;
    expect(warning.code).toBe("REFRACT_W_MODE_OVERLAP");
    expect(warning.path).toBe("components.recipes.step.root");
    expect(warning.message).toMatch(/'density\.compact' and 'size\.sm' both set font-size.*mode: \["density\.compact", "size\.sm"\]/);
    const covered = [...states, { mode: ["size.sm", "density.compact"], css: { fontSize: "10px" } }];
    expect(build(recipe(covered)).warnings).toEqual([]);
  });

  it("doesn't warn for modes under different conditions", () => {
    const states = [
      { mode: "size.sm", css: { fontSize: "12px" } },
      { mode: "density.compact", state: "hover", css: { fontSize: "11px" } },
    ];
    expect(build(recipe(states)).warnings).toEqual([]);
  });

  it("warns on near-duplicate mode names and values", () => {
    const theme = build(recipe([
      { mode: "density.compact", css: { padding: "1px" } },
      { mode: "density.compcat", css: { margin: "1px" } },
    ]));
    expect(theme.warnings.map(w => w.code)).toEqual(["REFRACT_W_MODE_NEAR_DUPLICATE"]);
    expect(theme.warnings[0].message).toMatch(/'density\.compact' and 'density\.compcat'/);
  });

  it("warns on a mode named like an ARIA state", () => {
    const [warning] = build(recipe([{ mode: "state.selected", css: { padding: "1px" } }])).warnings;
    expect(warning.code).toBe("REFRACT_W_MODE_ARIA");
    expect(warning.message).toMatch(/'selected' \(mode 'state'\) is an ARIA state/);
  });
});

describe("child themes", () => {
  it("are checked against the root theme's registry and ADR 0003", () => {
    const parent = build(colors({ modes: [{ mode: "dark", base: "#f783ac" }] }));
    expect(() => parent.override({ colors: { fill: { base: "#e64980", modes: [{ mode: "tone.danger", base: "#e03131" }] } } } as never)).not.toThrow();
    expect(() => parent.override({ colors: { fill: { base: "#e64980", modes: [{ mode: "hc", base: "#000" }] } } } as never)).toThrow(
      /unknown appearance mode 'hc'/,
    );
  });
});
