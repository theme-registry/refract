/**
 * §32 — utility variants from Diffract's coverage page (0.1.53):
 * - mode values around the element (`dark`, `tone.danger`), the theme also from the OS;
 * - `print`, `motion-reduce`, `motion-safe`; `group-<state>` / `peer-<state>`;
 * - `open`, `placeholder`, `data-<name>(=<value>)` (recipe states too);
 * - `stack: true` (breakpoint × state), `containers` (container-size classes);
 * - per-family `states` / `breakpoints` / `containers` in a `families` map.
 */
import { describe, expect, it } from "vitest";
import { createTheme, RefractError } from "@theme-registry/refract";
import { shortNames } from "@theme-registry/refract/naming";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createJsonAdapter } from "@theme-registry/refract-json";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

const base = {
  modes: { theme: ["dark", "light"], tone: ["danger"] },
  breakpoints: { md: 768 },
  containers: { card: { type: "inline-size", sizes: { sm: 320, md: 560 } } },
  colors: { accent: "#ff0000", ink: "#111111" },
};

const css = (utilities: unknown, extra: Record<string, unknown> = {}): string =>
  (createTheme({ ...base, ...extra, utilities } as never, { adapter: createCssAdapter({ prefix: "df", naming: shortNames() }) }) as unknown as { css: string }).css;

const errorOf = (fn: () => unknown): RefractError => {
  try {
    fn();
  } catch (error) {
    return error as RefractError;
  }
  throw new Error("expected an error");
};

const rule = (out: string, selector: string): string => {
  const at = out.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return out.slice(at, out.indexOf("}", at) + 1);
};

describe("mode, media and parent conditions", () => {
  const out = css({ colors: { families: ["background"], include: ["accent"], states: ["dark", "tone.danger", "print", "motion-reduce", "motion-safe", "group-hover", "peer-checked"] } });

  it("a theme value: on the element or an ancestor, and from the OS unless the page asks for the other", () => {
    expect(out).toMatch(/@media \(prefers-color-scheme: dark\) \{\s+:where\(:root:not\(\[data-theme="light"\]\)\) \.df-dark-bg-accent \{/);
    rule(out, ':where([data-theme="dark"]) .df-dark-bg-accent, .df-dark-bg-accent:where([data-theme="dark"])');
  });

  it("another mode's value: its attribute, no OS block", () => {
    rule(out, ':where([data-tone="danger"]) .df-tone-danger-bg-accent, .df-tone-danger-bg-accent:where([data-tone="danger"])');
  });

  it("print and reduced motion are media conditions", () => {
    expect(out).toMatch(/@media print \{\s+\.df-print-bg-accent \{/);
    expect(out).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s+\.df-motion-reduce-bg-accent \{/);
    expect(out).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s+\.df-motion-safe-bg-accent \{/);
  });

  it("group and peer read the state of a marker class", () => {
    rule(out, ".df-group:hover .df-group-hover-bg-accent");
    rule(out, ".df-peer:checked ~ .df-peer-checked-bg-accent");
  });

  it("element states first, then modes, media, group, peer", () => {
    const order = ["df-dark-bg", "df-tone-danger-bg", "df-print-bg", "df-group-hover-bg", "df-peer-checked-bg"].map(n => out.indexOf(n));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("new element states", () => {
  it("open, placeholder and data attributes", () => {
    const out = css({ colors: { families: ["text"], include: ["ink"], states: ["open", "placeholder", "data-state=open", "data-loading"] } });
    rule(out, ".df-open-text-ink[open]");
    rule(out, ".df-placeholder-text-ink::placeholder");
    rule(out, '.df-data-state-open-text-ink[data-state="open"]');
    rule(out, ".df-data-loading-text-ink[data-loading]");
  });

  it("recipe states take them too (CSS and styled-components)", () => {
    const raw = {
      ...base,
      components: { recipes: { tabs: { tab: { css: { color: "red" }, states: [{ state: "open", css: { color: "blue" } }, { state: "data-state=active", css: { color: "green" } }] } } } },
    };
    const out = (createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as { css: string }).css;
    rule(out, ".df-components-tabs-tab[open]");
    rule(out, '.df-components-tabs-tab[data-state="active"]');
    // styled-components validates against the same vocabulary.
    expect(() => createTheme(raw as never, { adapter: createStyledComponentsAdapter({ prefix: "df" }) })).not.toThrow();
  });

  it("an unknown name fails, listed with the rest", () => {
    const error = errorOf(() => css({ colors: { states: ["data-Bad", "group-nope", "tone.nope", "printt"] } }));
    for (const name of ["data-Bad", "group-nope", "tone.nope", "printt"]) expect(error.message).toContain(`unknown state '${name}'`);
  });
});

describe("stacked and container classes", () => {
  it("`stack: true`: breakpoint × state, inside the breakpoint, after its plain classes", () => {
    const out = css({ colors: { families: ["background"], include: ["accent"], states: ["hover", "dark"], breakpoints: true, stack: true } });
    const md = out.indexOf(".df-md-bg-accent {");
    expect(out.indexOf(".df-md-hover-bg-accent:hover {")).toBeGreaterThan(md);
    expect(out).toMatch(/@media \(min-width: 768px\) and \(prefers-color-scheme: dark\) \{\s+:where\(:root:not\(\[data-theme="light"\]\)\) \.df-md-dark-bg-accent \{/);
  });

  it("without `stack`, no stacked classes", () => {
    expect(css({ colors: { states: ["hover"], breakpoints: true } })).not.toContain("df-md-hover-");
  });

  it("`containers`: one class per container size, against the nearest marked container", () => {
    const out = css({ layout: { families: ["display"], containers: true } });
    const sm = out.indexOf("@container card (min-width: 320px) {");
    const md = out.indexOf("@container card (min-width: 560px) {");
    expect(sm).toBeGreaterThan(-1);
    expect(md).toBeGreaterThan(sm);
    expect(out.slice(sm, md)).toContain(".df-cq-card-sm-hidden {");
    expect(out.slice(md)).toContain(".df-cq-card-md-hidden {");
    expect(out).toContain(".df-cq-card {");
  });

  it("`containers` with no containers in the theme fails", () => {
    const raw = { colors: base.colors, utilities: { layout: { families: ["display"], containers: true } } };
    expect(() => createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) })).toThrow(/the theme declares no containers/);
  });
});

describe("per-family lists", () => {
  it("a family's `states` narrow the category's; `breakpoints` / `containers` switch per family", () => {
    const out = css({
      colors: {
        families: { background: { states: ["hover"], breakpoints: false }, text: { breakpoints: true } },
        include: ["accent"],
        states: ["hover", "aria-selected"],
      },
    });
    expect(out).toContain(".df-hover-bg-accent:hover");
    expect(out).not.toContain("df-aria-selected-bg-accent");
    expect(out).toContain("df-aria-selected-text-accent");
    expect(out).toContain(".df-md-text-accent");
    expect(out).not.toContain(".df-md-bg-accent");
  });

  it("a family state the category doesn't list fails", () => {
    expect(() => css({ colors: { families: { background: { states: ["focus"] } }, states: ["hover"] } })).toThrow(
      /utilities\.colors\.families\.background\.states: 'focus' isn't in the category's states/,
    );
  });
});

describe("JSON carries the conditions", () => {
  it("around, env, marker, container and size", () => {
    const theme = createTheme({ ...base, utilities: { colors: { families: ["background"], include: ["accent"], states: ["dark", "print", "group-hover"] }, layout: { families: ["display"], containers: true } } } as never, {
      adapter: createJsonAdapter(),
    });
    const text = JSON.stringify(theme);
    for (const piece of ['"around":"dark"', '"env":"print"', '"marker":"group"', '"container":"card"', '"size":"md"']) expect(text).toContain(piece);
  });
});
