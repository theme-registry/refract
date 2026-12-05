/**
 * ADR 0004 — a conditional entry is identified by its full condition. A recipe variant's `states` and
 * `responsive` entries merge into the item's entry with the same condition (`css` per property, the
 * variant winning, the item's position kept); any other entry is appended (§27 build plan step 2).
 */
import { describe, it, expect } from "vitest";
import { createTheme, createNoopAdapter } from "@theme-registry/refract";

const build = (raw: unknown) => createTheme(raw as never, { adapter: createNoopAdapter() });
/** The `root-sm` variant's overrides for an item with the given lists and an `sm` variant delta. */
const variantOverrides = (item: Record<string, unknown>, sm: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  build({ ...extra, components: { recipes: { step: { root: { css: { padding: "4px" }, ...item, variants: { sm } } } } } })
    .model.subsystems.components!.ruleSets!.step["root-sm"].overrides;
const declared = (o: { declarations?: Record<string, { value?: unknown }> }) =>
  Object.fromEntries(Object.entries(o.declarations ?? {}).map(([k, v]) => [k, v.value]));

describe("variant states merge by full condition", () => {
  it("merges a mode entry into the item's entry of the same mode only", () => {
    const overrides = variantOverrides(
      { states: [{ mode: "size.sm", css: { gap: "1px", margin: "0" } }, { mode: "orientation.vertical", css: { gap: "2px" } }] },
      { states: [{ mode: "size.sm", css: { gap: "3px" } }] },
    );
    expect(overrides.map(o => [o.mode, declared(o)])).toEqual([
      ["size.sm", { gap: "3px", margin: "0" }],
      ["orientation.vertical", { gap: "2px" }],
    ]);
  });

  it("treats a combination as a set: the order it's written in doesn't matter", () => {
    const overrides = variantOverrides(
      { states: [{ mode: ["size.sm", "density.compact"], css: { gap: "1px" } }] },
      { states: [{ mode: ["density.compact", "size.sm"], css: { gap: "2px" } }] },
    );
    expect(overrides).toHaveLength(1);
    expect(declared(overrides[0])).toEqual({ gap: "2px" });
  });

  it("keeps a mode entry apart from the same state without the mode", () => {
    const overrides = variantOverrides(
      { states: [{ state: "hover", css: { color: "red" } }] },
      { states: [{ state: "hover", mode: "size.sm", css: { color: "blue" } }] },
    );
    expect(overrides.map(o => [o.state, o.mode])).toEqual([["hover", undefined], ["hover", "size.sm"]]);
  });

  it("merges inside a pseudo block by the same rule", () => {
    const overrides = variantOverrides(
      { pseudo: { before: { css: { content: '""' }, states: [{ mode: "size.sm", css: { width: "2px", height: "2px" } }] } } },
      { pseudo: { before: { states: [{ mode: "size.sm", css: { width: "4px" } }] } } },
    );
    const moded = overrides.filter(o => o.pseudo === "before" && o.mode);
    expect(moded.map(declared)).toEqual([{ width: "4px", height: "2px" }]);
  });
});

describe("variant responsive entries merge by full condition", () => {
  it("merges an entry with the same breakpoint instead of appending it", () => {
    const overrides = variantOverrides(
      { responsive: [{ breakpoint: "md", css: { padding: "6px", margin: "1px" } }] },
      { responsive: [{ breakpoint: "md", css: { padding: "8px" } }] },
    );
    expect(overrides.map(declared)).toEqual([{ padding: "8px", margin: "1px" }]);
  });

  it("counts the default query as written: a breakpoint defaults to exact", () => {
    const same = variantOverrides(
      { responsive: [{ breakpoint: "md", css: { padding: "6px" } }] },
      { responsive: [{ breakpoint: "md", query: "exact", css: { padding: "8px" } }] },
    );
    expect(same).toHaveLength(1);
    const other = variantOverrides(
      { responsive: [{ breakpoint: "md", css: { padding: "6px" } }] },
      { responsive: [{ breakpoint: "md", query: "min", css: { padding: "8px" } }] },
    );
    expect(other.map(o => o.query)).toEqual(["exact", "min"]);
  });

  it("counts a container's default query as min", () => {
    const overrides = variantOverrides(
      { responsive: [{ container: "card", size: "md", css: { padding: "6px" } }] },
      { responsive: [{ container: "card", size: "md", query: "min", css: { padding: "8px" } }] },
      { containers: { card: { sizes: { md: 400 } } } },
    );
    expect(overrides.map(declared)).toEqual([{ padding: "8px" }]);
  });

  it("keeps entries apart when any part of the condition differs", () => {
    const overrides = variantOverrides(
      { responsive: [{ breakpoint: "md", css: { padding: "6px" } }] },
      {
        responsive: [
          { breakpoint: "lg", css: { padding: "8px" } },
          { breakpoint: "md", mode: "size.sm", css: { padding: "7px" } },
          { breakpoint: "md", orientation: "portrait", css: { padding: "5px" } },
        ],
      },
    );
    expect(overrides).toHaveLength(4);
  });

  it("merges flat recipe props (non-component subsystems) per property too", () => {
    const theme = build({
      colors: {
        brand: { base: "#4c6ef5" },
        ink: { base: "#111111" },
        recipes: {
          solid: {
            brand: {
              background: "brand",
              color: "ink",
              responsive: [{ breakpoint: "md", background: "ink", color: "brand" }],
              variants: { alt: { responsive: [{ breakpoint: "md", color: "ink" }] } },
            },
          },
        },
      },
    });
    const overrides = theme.model.subsystems.colors!.ruleSets!.solid["brand-alt"].overrides;
    expect(overrides).toHaveLength(1);
    expect(overrides[0].declarations).toEqual({ background: { ref: "colors.ink" }, color: { ref: "colors.ink" } });
  });
});
