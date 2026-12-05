/**
 * General modes — the shared selector piece and rule order (§27 build plan step 3, ADR 0002). The
 * CSS-family adapters build their selectors from these helpers, so the rules hold for all of them.
 */
import { describe, it, expect } from "vitest";
import {
  conditionSuffixes,
  elementConditionSuffix,
  isStateCondition,
  modeAttribute,
  modeSelector,
  orderStateOverrides,
} from "@theme-registry/refract/adapter-kit";
import { mergeComponentRuleSet } from "@theme-registry/refract";
import type { ThemeModel } from "@theme-registry/refract";

describe("the mode selector piece", () => {
  it("writes one attribute selector per mode value, theme bare", () => {
    expect(modeSelector("size.sm")).toBe('[data-size="sm"]');
    expect(modeSelector("dark")).toBe('[data-theme="dark"]');
    expect(modeAttribute("size", { modePrefix: "df" })).toBe("data-df-size");
    expect(modeSelector("dark", { modePrefix: "df" })).toBe('[data-df-theme="dark"]');
  });

  it("puts the mode before the state, has and pseudo-element", () => {
    expect(conditionSuffixes({ mode: "size.sm" })).toEqual(['[data-size="sm"]']);
    expect(conditionSuffixes({ mode: "size.sm", state: "hover", has: "checked", pseudo: "before" })).toEqual([
      '[data-size="sm"]:hover:has(:checked)::before',
    ]);
    expect(conditionSuffixes({ mode: ["density.compact", "size.sm"] }, { modePrefix: "df" })).toEqual([
      '[data-df-density="compact"][data-df-size="sm"]',
    ]);
  });

  it("gives a within rule's sibling the mode", () => {
    expect(elementConditionSuffix({ within: "root", mode: "size.sm", state: "hover" })).toBe('[data-size="sm"]:hover');
  });

  it("counts a mode as a selector-built condition", () => {
    expect(isStateCondition({ mode: "size.sm" })).toBe(true);
  });
});

describe("the order of mode rules (ADR 0002)", () => {
  it("is: own base → mode → state → mode + state, per pseudo-element", () => {
    const entries = [
      { id: "mode+hover", mode: "size.sm", state: "hover" },
      { id: "hover", state: "hover" },
      { id: "before mode", pseudo: "before", mode: "size.sm" },
      { id: "combo", mode: ["density.compact", "size.sm"] },
      { id: "mode", mode: "size.sm" },
      { id: "before", pseudo: "before" },
      { id: "focus", state: "focus" },
      { id: "mode+link", mode: "size.sm", state: "link" },
    ];
    expect(orderStateOverrides(entries).map(e => e.id)).toEqual([
      "mode", "combo", "hover", "focus", "mode+link", "mode+hover", "before", "before mode",
    ]);
  });

  it("puts a mode rule without a breakpoint before one with a breakpoint", () => {
    const entries = [
      { id: "md", mode: "size.sm", breakpoint: "md" },
      { id: "plain", mode: "size.sm" },
    ];
    expect(orderStateOverrides(entries).map(e => e.id)).toEqual(["plain", "md"]);
  });

  it("leaves themes without modes in the order they had", () => {
    const entries = [
      { id: "has", has: "checked" },
      { id: "before", pseudo: "before" },
      { id: "checked", state: "checked" },
      { id: "hover", state: "hover" },
    ];
    expect(orderStateOverrides(entries).map(e => e.id)).toEqual(["hover", "checked", "has", "before"]);
  });
});

describe("flattening a component keeps its mode rules apart", () => {
  it("gives each mode condition its own bucket instead of folding it into base or a state", () => {
    const model = {
      breakpoints: {},
      subsystems: {
        components: {
          ruleSets: {
            step: {
              root: {
                declarations: { padding: { value: "4px" } },
                overrides: [
                  { mode: "size.sm", declarations: { padding: { value: "2px" } } },
                  { mode: "size.sm", state: "hover", declarations: { color: { value: "red" } } },
                  { state: "hover", declarations: { color: { value: "blue" } } },
                ],
              },
            },
          },
        },
      },
    } as unknown as ThemeModel;
    const merged = mergeComponentRuleSet(model, "step", "root");
    expect(merged.base).toEqual({ padding: { value: "4px" } });
    expect(merged.states).toEqual({ hover: { color: { value: "blue" } } });
    expect(merged.responsive).toEqual([
      { mode: "size.sm", declarations: { padding: { value: "2px" } } },
      { mode: "size.sm", state: "hover", declarations: { color: { value: "red" } } },
    ]);
  });
});
