/**
 * General modes in the guide, manifest and contrast audit (§27 build plan step 9).
 */
import { describe, it, expect } from "vitest";
import { createTheme, createNoopAdapter, audit } from "@theme-registry/refract";
import { buildGuide, collectModeUsage } from "@theme-registry/refract/build";

const raw = {
  colors: {
    ink: { base: "#000000", steps: [], modes: [{ mode: "dark", base: "#ffffff" }] },
    paper: { base: "#ffffff", steps: [], modes: [{ mode: "dark", base: "#000000" }] },
    danger: { base: "#c92a2a", steps: [], modes: [{ mode: "dark", base: "#ffc9c9" }] },
    fill: { base: "#ffffff", steps: [], modes: [{ mode: "tone.danger", ref: "colors.danger" }] },
  },
  components: {
    recipes: {
      note: {
        root: {
          css: { color: { ref: "colors.ink" }, background: { ref: "colors.fill" } },
          states: [{ mode: "size.sm", css: { padding: "2px" } }],
        },
      },
    },
  },
};
const theme = createTheme(raw as never, { adapter: createNoopAdapter() });

describe("collectModeUsage", () => {
  it("lists the theme mode first, then each mode with its values, token count and recipes", () => {
    expect(collectModeUsage(theme.model)).toEqual([
      { mode: "theme", values: ["dark"], tokens: 3, recipes: [] },
      { mode: "tone", values: ["danger"], tokens: 1, recipes: [] },
      { mode: "size", values: ["sm"], tokens: 0, recipes: ["components.note.root"] },
    ]);
  });
});

describe("the guide", () => {
  const descriptor = { format: "css", summary: [], recipes: [], modeAttributeOf: (m: string) => (m === "theme" ? "data-theme" : `data-${m}`) };
  const { files } = buildGuide(descriptor, {}, { files: ["theme.css"], modes: collectModeUsage(theme.model) });

  it("adds a Modes table with each mode's attribute, values (with the default reset) and recipes", () => {
    const llms = files["llms.txt"];
    expect(llms).toContain("## Modes");
    expect(llms).toContain("| `theme` | `data-theme` | `dark` | 3 | — |");
    expect(llms).toContain("| `tone` | `data-tone` | `danger`, `default` | 1 | — |");
    expect(llms).toContain("| `size` | `data-size` | `sm`, `default` | 0 | `components.note.root` |");
  });

  it("puts the modes in the manifest", () => {
    const manifest = JSON.parse(files["manifest.json"]);
    expect(manifest.modes[1]).toEqual({ mode: "tone", values: ["danger"], tokens: 1, recipes: [], attribute: "data-tone" });
  });

  it("lists modes without an attribute for a format that has none, and leaves themes without modes alone", () => {
    const json = buildGuide({ format: "json", summary: [], recipes: [] }, {}, { files: [], modes: collectModeUsage(theme.model) });
    expect(json.files["llms.txt"]).toContain("| `tone` | — | `danger`, `default` | 1 | — |");
    const plain = buildGuide(descriptor, {}, { files: [], modes: [] });
    expect(plain.files["llms.txt"]).not.toContain("## Modes");
    expect(JSON.parse(plain.files["manifest.json"]!)).not.toHaveProperty("modes");
  });
});

describe("the contrast audit", () => {
  const labels = audit(theme).pairings.map(p => p.label);

  it("scores each mode on its own and against each theme value, where a side changes", () => {
    expect(labels).toEqual([
      "components.note.root",
      "components.note.root [dark]",
      "components.note.root [tone.danger]",
      "components.note.root [tone.danger, dark]",
    ]);
  });

  it("follows a toned alias into the theme mode", () => {
    const toneDark = audit(theme).pairings.find(p => p.label === "components.note.root [tone.danger, dark]")!;
    expect(toneDark.bg).toBe("rgb(255, 201, 201)");
    expect(toneDark.fg).toBe("rgb(255, 255, 255)");
    expect(toneDark.pass).toBe(false);
  });

  it("adds nothing for a theme without modes", () => {
    const plain = createTheme({ colors: { a: { base: "#000000" } }, components: { recipes: { n: { root: { css: { color: { ref: "colors.a" }, background: "#ffffff" } } } } } } as never, { adapter: createNoopAdapter() });
    expect(audit(plain).pairings.map(p => p.label)).toEqual(["components.n.root"]);
  });
});
