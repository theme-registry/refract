/**
 * `within` in every output: the CSS adapter's single-file rules are the reference, and the CSS
 * `components` files, SCSS (nested `.owner:hover &`) and styled-components (the same nesting, the parent
 * found by Refract's class) must write the same selectors.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTheme, ref } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { createCssAdapter } from "@theme-registry/refract-css";
import { createScssAdapter } from "@theme-registry/refract-scss";
import { createStyledComponentsAdapter } from "@theme-registry/refract-styled-components";

const raw = {
  breakpoints: { md: 768 },
  colors: { accent: { base: "#7048e8", modes: [{ mode: "dark", base: "#b197fc" }] }, muted: "#868e96" },
  components: {
    recipes: {
      list: {
        item: { css: { display: "flex" }, variants: { compact: { css: { padding: "4px" } } } },
        title: {
          css: { fontWeight: 500 },
          variants: { strong: { css: { fontWeight: 700 } } },
          states: [
            { state: "hover", within: "item", css: { color: ref("colors.accent") } },
            { state: "focus-visible", within: "item", target: "strong", css: { textDecoration: "underline" } },
            { has: "checked", within: "item", css: { color: ref("colors.muted") } },
            { within: "item", pseudo: "after", css: { content: '"›"' } },
            { state: "hover", within: "item", breakpoint: "md", query: "min", css: { letterSpacing: "0.02em" } },
          ],
        },
      },
      rating: {
        star: { css: { opacity: 0.5 }, states: [{ state: "hover", within: "components:list.item", css: { opacity: 1 } }] },
      },
    },
  },
};

const PART = /\.df-components-(?:list-title(?:-strong)?|rating-star)(?=::|\s*$)/;

/** The CSS adapter's `within` rules: `selector → declarations`, at-rule included in the key. */
const withinRules = (css: string): Map<string, string> => {
  const rules = new Map<string, string>();
  const re = /(@media[^{]+)\{([^{}]*\{[^}]*\}\s*)\}|([^{}@]+)\{([^}]*)\}/g;
  for (const m of css.matchAll(re)) {
    if (m[1]) {
      for (const inner of m[2].matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        if (inner[1].includes(" .df-components-")) rules.set(`${m[1].trim()} ${inner[1].trim()}`, inner[2].replace(/\s+/g, " ").trim());
      }
    } else if (m[3].includes(" .df-components-") && !m[3].trim().startsWith("[")) {
      rules.set(m[3].trim(), m[4].replace(/\s+/g, " ").trim());
    }
  }
  return rules;
};

/** `.owner:hover .part, .owner2:hover .part` → `.owner:hover &, .owner2:hover &` (the nested form). */
const nested = (selector: string): string =>
  selector
    .replace(/^@media[^.]+/, "")
    .split(", ")
    .map(s => s.replace(PART, "&"))
    .join(", ");

const single = createTheme(raw as never, { adapter: createCssAdapter({ prefix: "df" }) }) as unknown as { recipesCss: string };
const reference = withinRules(single.recipesCss);

describe("within in every output", () => {
  it("the reference covers own, targeted, has, pseudo, breakpoint and cross-component rules", () => {
    const selectors = [...reference.keys()];
    expect(selectors).toContain(".df-components-list-item:hover .df-components-list-title");
    expect(selectors).toContain(".df-components-list-item-compact:focus-visible .df-components-list-title-strong");
    expect(selectors).toContain(".df-components-list-item:has(:checked) .df-components-list-title");
    expect(selectors).toContain(".df-components-list-item .df-components-list-title::after");
    expect(selectors.some(s => s.startsWith("@media") && s.endsWith(":hover .df-components-list-title"))).toBe(true);
    expect(selectors).toContain(
      ".df-components-list-item:hover .df-components-rating-star, .df-components-list-item-compact:hover .df-components-rating-star",
    );
  });

  it("CSS components files write the same rules, each in its part's file", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "within-"));
    let css = "";
    try {
      const { files } = await emitTheme({
        raw: raw as never, outDir, adapter: createCssAdapter({ prefix: "df" }),
        emit: { type: "components", inline: false, variables: "variables.css" },
      });
      css = files.filter(f => !f.endsWith("variables.css")).map(f => readFileSync(f, "utf8")).join("\n");
      expect(readFileSync(join(outDir, "rating-star.css"), "utf8")).toContain(".df-components-list-item:hover .df-components-rating-star");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
    const fromFiles = withinRules(css);
    expect(new Set(fromFiles.keys())).toEqual(new Set(reference.keys()));
    for (const [selector, decls] of reference) expect(fromFiles.get(selector)).toBe(decls);
  });

  it("SCSS nests each rule under its part with the parent selector", () => {
    const scss = (createTheme(raw as never, { adapter: createScssAdapter({ prefix: "df" }) }) as unknown as { scss: string }).scss;
    for (const selector of reference.keys()) expect(scss).toContain(`${nested(selector)} {`);
    expect(scss).toMatch(/\.df-components-list-title-strong \{[^]*?\.df-components-list-item-compact:focus-visible & \{/);
  });

  it("styled-components nests the same rules and exports Refract's class names", () => {
    const theme = createTheme(raw as never, { adapter: createStyledComponentsAdapter({ prefix: "df", scheme: "both" }) }) as any;
    const live = (rs: unknown): string =>
      (rs as unknown[])
        .flat(Infinity)
        .map(x => (typeof x === "function" ? (x as (p: unknown) => unknown)({ theme: theme.theme }) : x))
        .map(x => (Array.isArray(x) ? live(x) : x))
        .filter(x => typeof x === "string")
        .join("");
    const recipes = theme.recipes.components;
    const all = [recipes.list.title, recipes.list["title-strong"], recipes.rating.star].map(live).join("\n");
    for (const selector of reference.keys()) expect(all).toContain(nested(selector));
    expect(theme.classNames.components.list.item).toBe("df-components-list-item");
    // a moded token: a dark block under the scheme query, and one with the theme attribute above the parent
    expect(all).toMatch(/@media \(prefers-color-scheme: dark\)[^]*\.df-components-list-item:hover &/);
    expect(all).toContain('[data-theme="dark"] .df-components-list-item:hover &');
  });
});
