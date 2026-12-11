// Lint for the published packages' sources. Typecheck (`pnpm typecheck`) stays the type gate; this
// catches what types don't: unused code, unsafe patterns, mistakes typescript-eslint knows about.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/*.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    files: ["packages/*/src/**/*.ts"],
    rules: {
      // `_`-prefixed names are deliberate discards (`const { ref: _ref, ...rest } = …`).
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_", caughtErrors: "none" }],
    },
  },
  {
    // Public authoring types: `{}` is the deliberate "no extras" default, and a type parameter keeps its
    // position for callers even where a shape doesn't read it (`TBreakpoint`).
    files: ["packages/refract/src/core/normalize/types.ts"],
    rules: { "@typescript-eslint/no-empty-object-type": "off", "@typescript-eslint/no-unused-vars": "off" },
  },
  {
    // styled-components hands interpolations an untyped `theme` prop.
    files: ["packages/refract-styled-components/src/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
);
