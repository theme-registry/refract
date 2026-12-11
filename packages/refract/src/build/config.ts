/**
 * `theme.config.(ts|js|mjs)` — the primary build interface + the adapter seam (Node-only, §7 10b).
 *
 * The config is USER CODE in the user's project: it `import`s the adapter from wherever it lives
 * (refract for CSS, an external package for SC/third-party) and hands the CLI a fully-constructed
 * adapter object per target. That `import` IS the extensibility seam — same model as
 * Rollup/Vite/PostCSS/Jest — so adapter *options* (`prefix`/…) are passed at construction in the
 * config, not as CLI flags. Multiple targets let one theme emit CSS + SC at once.
 *
 * Loader (chosen 2026-07-11 — NO new dep): reuse `typescript` (an OPTIONAL peer, lazy-loaded as of
 * Step 10e — only a `.ts` config pays for it). A `.ts` config is compiled via a `ts.createProgram`
 * **graph compile** (§8b): the config **and its local relative `.ts` graph** are type-stripped to
 * adjacent hidden `.mjs` files, so a `.ts` config can `import` a sibling `theme.raw.ts` (the 8a
 * `RawTheme` payoff). Bare specifiers and relative `.mjs`/`.js`/`.json` stay external (resolved at
 * their original adjacent location). `.mjs`/`.js` configs import directly. See {@link compileTsConfigGraph}
 * for the emit-location + specifier-rewrite details. Rejected jiti/esbuild (both absent → a new dep).
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ThemeAdapter, Emit, ScopeOption } from "../core/ThemeAdapter";
import { assertScopedChild } from "../core/createTheme";
import type { RawTheme } from "../core/rawTheme";
import type { MediaConfig } from "../core/media";
import type { UnitsConfig } from "../core/units";
import type { BannerConfig, GuideConfig } from "./emitTheme";
import type { PreviewConfig } from "./preview";
import { importTsModule } from "./paths";
import { extendTheme, removedPaths } from "../core/extendTheme";
import { loadDTCGProfile } from "./loadDTCG";

/** One emit target: an adapter + where to write it, plus which shared vendored helpers it wants. */
export interface EmitTarget {
  readonly adapter: ThemeAdapter;
  readonly outDir: string;
  readonly helpers?: readonly string[];
  /** Optional label — lets `refract build --target <name>` select this target (else index/outDir). */
  readonly name?: string;
  /** Optional output-shape directive (§9): single / split / subsystem / components. Default = single. */
  readonly emit?: Emit;
  /**
   * §C — emit a self-documenting `llms.txt` + `manifest.json` into this target's `outDir`, so a
   * published/zipped theme carries its own AI consumption guide (real class names / token paths) for
   * a downstream dev who has neither refract nor its skills. `true` uses defaults; an object tunes the
   * file names or adds a `packageName` for a by-specifier import overlay. Off by default.
   */
  readonly guide?: boolean | GuideConfig;
  /**
   * §20 — emit a human-facing `preview.html` specimen into this target's `outDir`: token plates
   * rendered from the format-neutral export (so every adapter gets them) plus live recipe plates
   * when the adapter's output is browser-loadable (CSS today). The audience-flipped sibling of
   * `guide`. `true` uses defaults; an object tunes the filename/title or opts out of inlining.
   * Off by default.
   */
  readonly preview?: boolean | PreviewConfig;
  /**
   * A first-line `/*!` comment in every emitted stylesheet and module, for support and licence checks.
   * `true` reads `name`, `version` and `license` from the `package.json` closest to `outDir`; an object
   * sets them; a string is the exact text. Off by default (the output doesn't change).
   */
  readonly banner?: BannerConfig;
  /**
   * Utility classes (§28): globs of the app's files, relative to the config file. Only the utility
   * classes found in them are written. Absent ⇒ every utility class the theme declares.
   */
  readonly content?: readonly string[];
  /** Utility class names to keep whatever `content` finds (classes built at run time). */
  readonly keep?: readonly string[];
  /**
   * §33 — `content` / `keep` trim the components too: a component is written (whole: every variant, state
   * and mode) only when one of its classes appears in them. Off by default: every component is written.
   */
  readonly trimComponents?: boolean;
}

/** The `theme.config` shape: the raw theme + one or more emit targets. */
export interface ThemeConfig {
  /**
   * The raw theme — or the path of a Refract DTCG profile file to read it from: a `resolver.json` (with
   * its token files) or a single `.tokens.json`, relative to the config file.
   */
  readonly raw: RawTheme | string;
  /**
   * Build a **child theme**: `raw` holds only the changes, merged over this parent with `extendTheme`
   * (plain objects merge to any depth, values and arrays replace, `null` removes). A raw theme object,
   * a package name (`"@acme/theme"`) or a path relative to the config: a module exporting `raw` (or a
   * default raw theme), or a Refract DTCG profile file (`.json`).
   */
  readonly parent?: RawTheme | string;
  /**
   * §30 — write the child **under a selector** (needs `parent`). `".brand-x"` writes only what differs from
   * the parent: the changed variables, every variable that reads them, and the changed rules, loaded next to
   * the parent's CSS. `{ selector: ".mfe-a", isolate: true }` writes the whole child under the selector. CSS
   * and SCSS targets scope; styled-components and JSON write the full child (nest a ThemeProvider instead).
   */
  readonly scope?: ScopeOption;
  readonly targets: readonly EmitTarget[];
  /**
   * Media-query output config (§10.5) — `{ unit: "px" | "em" | "rem"; baseFontSize }`. Applies to
   * both the viewport `@media` and container `@container` widths (breakpoints/container thresholds are
   * authored as px numbers; `unit` controls the emitted unit). Defaults to px.
   */
  readonly media?: MediaConfig;
  /**
   * Declaration-value length units (§21) — a token-path role map (`units.default`, `units["<subsystem>"]`,
   * `units["<subsystem>.<property>"]`), most-specific wins over the built-in seed. Resolved once, format-
   * neutrally, so every target emits the same unit. The build-time twin of `createTheme`'s `units` option.
   */
  readonly units?: UnitsConfig;
  /** Divisor when a deferred length resolves to `rem` (§21). Defaults to 16. */
  readonly baseFontSize?: number;
  /** §45 — generated shades follow a mode that changes their colour's base (opt-in until 1.0). See `createTheme`. */
  readonly shadesFollowModes?: boolean;
  /**
   * §42 — write this theme's token paths to a `.d.ts` (relative to the config), so `ref()` accepts only
   * those paths, with editor completion, anywhere in the project: `types: "src/theme-paths.d.ts"`.
   * Include the file in your `tsconfig`. Off by default.
   */
  readonly types?: string;
}

/** Identity fn — types the config authored in `theme.config.(ts|js|mjs)`. */
export const defineConfig = (config: ThemeConfig): ThemeConfig => config;

const CONFIG_BASENAME = "theme.config";
const EXT_ORDER = [".ts", ".mjs", ".js"] as const;

/** Find `theme.config.{ts,mjs,js}` in `fromDir`, honoring the ts→mjs→js resolution order. */
export const findConfigFile = (fromDir: string = process.cwd()): string | undefined => {
  for (const ext of EXT_ORDER) {
    const candidate = join(fromDir, `${CONFIG_BASENAME}${ext}`);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
};

/**
 * Import a config module. A `.ts` file is graph-compiled (config + its relative `.ts` graph → adjacent
 * hidden `.mjs` files; see {@link compileTsConfigGraph}) then the emitted entry is dynamically imported
 * and every temp file removed; `.mjs`/`.js` are imported directly.
 */
let importCounter = 0;
export async function importConfigModule(path: string): Promise<Record<string, unknown>> {
  if (extname(path) !== ".ts") {
    // Cache-bust the ESM import: Node caches modules by URL, so a repeated `loadConfig` on an *edited*
    // config (e.g. a long-lived MCP server watching `theme.config.mjs`) would otherwise re-get the stale
    // module. A fresh query key forces a re-read. Harmless for one-shot CLI use. (A `.ts` config already
    // re-reads: `compileTsConfigGraph` emits a fresh temp file each call.)
    const url = `${pathToFileURL(path).href}?v=${++importCounter}`;
    return (await import(url)) as Record<string, unknown>;
  }
  return importTsModule(path);
}

/** A loaded config: a profile-file `raw` has been read into a raw theme. */
export type ResolvedThemeConfig = Omit<ThemeConfig, "raw" | "parent"> & { readonly raw: RawTheme };

export interface LoadedConfig {
  readonly config: ResolvedThemeConfig;
  /**
   * Child themes from a profile `raw`'s `"as": "themes"` modifiers: `modifier → context → partial raw
   * theme` (whole changed properties), each built next to the base by `refract build`. Empty otherwise.
   */
  readonly themes: Readonly<Record<string, Readonly<Record<string, Partial<RawTheme>>>>>;
  /** When `raw` is a profile file path: its absolute path (watchers follow its folder). */
  readonly profilePath?: string;
  /** Absolute path the config was loaded from. */
  readonly path: string;
  /** With a `parent`: the dotted paths the child's `null`s removed from it, for error messages. */
  readonly removed?: readonly string[];
  /** With a `parent`: the parent's raw theme, for checking what the removals broke. */
  readonly parentRaw?: RawTheme;
}

/** A module path a bare package name resolves to from `fromFile`: `require` resolution, then `exports` by hand. */
const resolvePackage = (specifier: string, fromFile: string): string => {
  try {
    return createRequire(fromFile).resolve(specifier);
  } catch {
    // An ESM-only package (`exports` with only an `import` condition) isn't found by `require.resolve`.
    const parts = specifier.split("/");
    const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
    const sub = specifier.slice(name.length) || ".";
    for (let dir = dirname(fromFile); ; dir = dirname(dir)) {
      const pkgDir = join(dir, "node_modules", name);
      if (existsSync(join(pkgDir, "package.json"))) {
        const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
        const pick = (e: unknown): string | undefined =>
          typeof e === "string" ? e : e && typeof e === "object" ? pick((e as Record<string, unknown>).import ?? (e as Record<string, unknown>).default) : undefined;
        const exportsField = pkg.exports;
        const entry =
          exportsField && typeof exportsField === "object" && (sub in exportsField || "." in exportsField)
            ? pick(exportsField[sub])
            : sub === "."
              ? pick(exportsField) ?? pkg.module ?? pkg.main
              : `.${sub.slice(1)}`;
        if (entry) return join(pkgDir, entry);
      }
      if (dirname(dir) === dir) break;
    }
    throw new Error(`parent "${specifier}" can't be found from "${fromFile}" — is the package installed?`);
  }
};

/** A config's `parent` read into a raw theme: an object as is, a profile `.json`, or a module's `raw` / default export. */
async function loadParent(parent: RawTheme | string, configPath: string): Promise<RawTheme> {
  if (typeof parent !== "string") return parent;
  const file =
    parent.startsWith(".") || isAbsolute(parent) ? resolve(dirname(configPath), parent) : resolvePackage(parent, configPath);
  if (extname(file) === ".json") return (await loadDTCGProfile(file)).raw;
  const mod = await importConfigModule(file);
  const raw = (mod.raw ?? mod.default) as unknown;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`parent "${parent}" must export a raw theme as \`raw\` or as its default export.`);
  }
  return raw as RawTheme;
}

/**
 * Resolve + load a `theme.config`. `configPath` (a CLI `--config` override) wins; otherwise the
 * ts→mjs→js search in `cwd`. Returns the `defineConfig(...)` object (default or named `config` export).
 */
export async function loadConfig(
  options: { cwd?: string; configPath?: string } = {},
): Promise<LoadedConfig> {
  const cwd = options.cwd ?? process.cwd();
  const path = options.configPath ? resolve(cwd, options.configPath) : findConfigFile(cwd);
  if (!path || !existsSync(path)) {
    const where = options.configPath ? `"${options.configPath}"` : `${CONFIG_BASENAME}.(ts|mjs|js) in "${cwd}"`;
    throw new Error(`No theme config found at ${where}.`);
  }

  const mod = await importConfigModule(path);
  const config = (mod.default ?? mod.config ?? mod) as ThemeConfig;
  if (!config || typeof config !== "object" || !Array.isArray(config.targets)) {
    throw new Error(`"${path}" must export (default) a defineConfig({ raw, targets }) object.`);
  }
  const { parent, ...rest } = config;
  let loaded: LoadedConfig;
  if (typeof config.raw === "string") {
    const profilePath = resolve(dirname(path), config.raw);
    const { raw, themes } = await loadDTCGProfile(profilePath);
    loaded = { config: { ...rest, raw }, path, themes, profilePath };
  } else {
    loaded = { config: rest as ResolvedThemeConfig, path, themes: {} };
  }
  if (parent === undefined) {
    if (config.scope !== undefined) throw new Error(`"${path}": \`scope\` writes a child theme under a selector, so it needs a \`parent\`.`);
    return loaded;
  }
  const parentRaw = await loadParent(parent, path);
  const child = loaded.config.raw;
  if (config.scope !== undefined) assertScopedChild(child);
  return {
    ...loaded,
    config: { ...loaded.config, raw: extendTheme(parentRaw, child) },
    removed: removedPaths(parentRaw, child),
    parentRaw,
  };
}
