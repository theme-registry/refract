# create-refract-theme

## 0.2.3

### Patch Changes

- 1dd482f: Refract no longer declares a `typescript` peer, so it installs next to TypeScript 6 or 7. A `.ts` config is loaded
  by Node's own type stripping when no usable `typescript` (5 or 6) is installed, and the vendored colour helper ships
  as JS. Packages no longer include source maps (core: 4.7 MB → 2.5 MB unpacked). New warning
  `REFRACT_W_MODE_SHADE`: a generated shade used by the theme keeps its default-mode value in a mode that changes its
  colour's base (from 1.0 it follows the mode). Output is unchanged.
- Updated dependencies [1dd482f]
  - @theme-registry/refract@0.1.60

## 0.2.2

### Patch Changes

- 45759a1: The documentation moved to https://refract.style: package `homepage` fields and README links point there.
- Updated dependencies [45759a1]
- Updated dependencies [c3398a6]
  - @theme-registry/refract@0.1.59

## 0.2.1

### Patch Changes

- 47ad063: The SCSS and JSON choices no longer say "(experimental)" — both adapters are stable.
- Updated dependencies [445c75b]
- Updated dependencies [445c75b]
  - @theme-registry/refract@0.1.24

## 0.2.0

### Minor Changes

- Offer AI skills and the MCP server while scaffolding. A new "Agent tooling" prompt installs refract's
  bundled skills for the agent CLIs you pick, and wires a project-scoped `.mcp.json` plus the
  `@theme-registry/refract-mcp` dependency. Flags: `--skills`, `--agent <a,b>`, `--mcp`, `--no-agent`.

## 0.1.0

Initial release.

`npm create refract-theme my-theme` scaffolds a publishable design-system package from one seed
colour: a `theme.raw.(ts|js|json)`, a build config wired to it, and a `package.json` with real
exports and `prepublishOnly`.

Requires `@theme-registry/refract` 0.1.3 or later — it calls the theme generator that shipped there.
