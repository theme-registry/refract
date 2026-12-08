// Component-local variables and composite values in styled-components recipes.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { it, expect } from "vitest";
import { join, local, ref } from "@theme-registry/refract";
import { emitTheme } from "@theme-registry/refract/build";
import { createStyledComponentsAdapter } from "../src";

it("writes vars as custom properties, reads tokens inside join(), and follows dark mode", async () => {
  const outDir = mkdtempSync(joinPath(tmpdir(), "refract-sc-vars-"));
  const raw = {
    colors: { accent: { base: "#e64980", modes: [{ mode: "dark", base: "#f783ac" }] } },
    components: {
      recipes: {
        checkbox: {
          mark: {
            vars: { on: ref("colors.accent") },
            css: { color: local("on"), background: join("color-mix(in srgb, ", ref("colors.accent"), " 50%, transparent)") },
          },
        },
      },
    },
  };
  await emitTheme({ raw: raw as never, adapter: createStyledComponentsAdapter({ prefix: "df" }), outDir });
  const out = readFileSync(joinPath(outDir, "theme.ts"), "utf8");
  expect(out).toContain("--df-components-checkbox-on: ${({ theme }) => theme.colors.accent};");
  expect(out).toContain("color: var(--df-components-checkbox-on);");
  expect(out).toContain("background: color-mix(in srgb, ${({ theme }) => theme.colors.accent} 50%, transparent);");
  expect(out).toContain("--df-components-checkbox-on: ${theme.modes.dark.colors.accent};");
  expect(out).toContain("background: color-mix(in srgb, ${theme.modes.dark.colors.accent} 50%, transparent);");
});
