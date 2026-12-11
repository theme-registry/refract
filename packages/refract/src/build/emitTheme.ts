/**
 * `emitTheme` — the programmatic build API (Node-only, §7 Step 10b).
 *
 * The build-time delivery method (alongside runtime `createTheme`): build a theme, ask the adapter
 * to `emit()` its self-contained static output, and write it to disk. After this a consuming app
 * imports the emitted files and drops refract at runtime.
 *
 * Adapter-agnostic by construction — it takes the fully-constructed adapter *object* (the config's
 * `import` is the extensibility seam; `emitTheme` imports zero adapters itself). It orchestrates ONLY
 * over the public surface (`createTheme`) + the `emit()` / `VENDOR_HELPERS` seams; no reach-in.
 *
 * Two vendoring lanes (Option A, locked 2026-07-11):
 *  - `emit().vendorHelpers` — *theme-specific* live helpers the adapter generates (e.g. the SC media
 *    module with baked `@media` strings). Always written when present.
 *  - `helpers` opt-in — *shared static* helpers (color-math) materialized here from their single
 *    source via `VENDOR_HELPERS`. Explicit opt-in — a target names which it wants; never auto-emitted.
 */
import type { RefractWarning } from "../core/modes";
import { existsSync, globSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { ThemeAdapter, Emit, ScopeOption } from "../core/ThemeAdapter";
import type { RawTheme } from "../core/rawTheme";
import type { MediaConfig } from "../core/media";
import type { UnitsConfig } from "../core/units";
import { createTheme, renderScopeOf } from "../core/createTheme";
import { buildMediaDescriptor, buildContainerDescriptors, mediaQueryString, resolveMediaConfig } from "../core/media";
import { VENDOR_HELPERS, findVendorHelper } from "./vendor";
import { findPackageRoot, vendorHelperModule } from "./paths";
import { resolveEmitPlan } from "./emit";
import { collectModeUsage } from "./modeUsage";
import { buildGuide } from "./guide";
import { buildPreview, type PreviewConfig } from "./preview";
import { toDTCG } from "../dtcg";

/** Opt-in self-documenting output config (§C). `true` uses defaults; the object tunes names/overlay. */
export type GuideConfig = {
  /** Published package specifier — adds a by-specifier import overlay to the guide (else relative-only). */
  readonly packageName?: string;
  /** Narrative guide filename (default `"llms.txt"`). */
  readonly llmsFile?: string;
  /** Machine index filename (default `"manifest.json"`); `false` suppresses it. */
  readonly manifestFile?: string | false;
};

/**
 * A first-line `/*!` comment in every emitted CSS, SCSS, TS and JS file. `true` reads `name`, `version`
 * and `license` from the `package.json` closest to `outDir`; the object sets them; a string is the exact text.
 * The first two add the Refract version. No dates or hashes: the same input gives the same output.
 */
export type BannerConfig = boolean | string | { readonly name: string; readonly version: string; readonly license?: string };

/**
 * Files that take a banner: stylesheets and modules. JSON, the guide and the preview don't, and neither does
 * a Sass partial (`_x.scss`): Sass copies a `/*!` comment from every file it `@use`s, so it would repeat.
 */
const BANNER_FILE = /(^|\/)[^_/][^/]*\.(css|scss|sass|ts|mts|cts|js|mjs|cjs)$/;

const readJson = (path: string): Record<string, unknown> => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

/** The banner line for a target, or undefined when off. */
export const bannerText = (banner: BannerConfig | undefined, outDir: string): string | undefined => {
  if (!banner) return undefined;
  let text: string;
  if (typeof banner === "string") {
    text = banner;
  } else {
    let fields: { name?: unknown; version?: unknown; license?: unknown } = banner === true ? {} : banner;
    if (banner === true) {
      let root: string;
      try {
        root = findPackageRoot(resolve(outDir));
      } catch {
        throw new Error(`banner: true needs a package.json in "${outDir}" or a folder above it; or set banner: { name, version }.`);
      }
      fields = readJson(join(root, "package.json"));
      if (typeof fields.name !== "string" || typeof fields.version !== "string") {
        throw new Error(`banner: true reads name and version from ${join(root, "package.json")}, which lacks one.`);
      }
    }
    const refract = readJson(join(findPackageRoot(), "package.json")).version;
    text = [`${String(fields.name)} ${String(fields.version)}`, typeof fields.license === "string" ? fields.license : undefined, `built with Refract ${String(refract)}`]
      .filter(Boolean)
      .join(" | ");
  }
  if (text.includes("*/") || text.includes("\n")) throw new Error("banner: the text must be one line without \"*/\".");
  return `/*! ${text} */`;
};

export interface EmitThemeOptions {
  /** The raw theme config (same shape `createTheme` consumes). */
  readonly raw: RawTheme;
  /** The fully-constructed adapter object (`createCssAdapter(...)`, an SC adapter, …). */
  readonly adapter: ThemeAdapter;
  /** Directory to write the emitted files into (created recursively). */
  readonly outDir: string;
  /** Shared vendorable helper ids to materialize from `VENDOR_HELPERS` (e.g. `["color-math"]`). */
  readonly helpers?: readonly string[];
  /** Output-shape directive (§9); normalized to a plan and passed to the adapter's `emit(plan)`. */
  readonly emit?: Emit;
  /** Media unit config (§10.5) — threaded into `createTheme` + the emit rebind so em/rem reaches disk. */
  readonly media?: MediaConfig;
  /** Declaration-value length units (§21) — threaded into `createTheme` so built output honors the role map. */
  readonly units?: UnitsConfig;
  /** Divisor when a deferred length resolves to `rem` (§21). Defaults to 16. */
  readonly baseFontSize?: number;
  /** §45 — threaded into `createTheme`. */
  readonly shadesFollowModes?: boolean;
  /** §C — emit a self-documenting `llms.txt` + `manifest.json` into `outDir`. Off by default. */
  readonly guide?: boolean | GuideConfig;
  /** §20 — emit a human-facing `preview.html` specimen into `outDir`. Off by default. */
  readonly preview?: boolean | PreviewConfig;
  /** A first-line comment naming the package and version in every emitted stylesheet and module. Off by default. */
  readonly banner?: BannerConfig;
  /**
   * Utility classes (§28): globs of the app's files (`"src/**\/*.{html,tsx}"`). Only the utility classes
   * whose names appear in them are written. Absent ⇒ every utility class the theme declares.
   */
  readonly content?: readonly string[];
  /** Utility class names kept whatever `content` finds — classes an app builds at run time. */
  readonly keep?: readonly string[];
  /** §33 — `content` / `keep` also decide which components are written (whole components). */
  readonly trimComponents?: boolean;
  /** The folder `content` globs are read from. Defaults to the working directory. */
  readonly contentRoot?: string;
  /**
   * §30 — write `raw` as a scoped child of `scopeParent` (the parent's raw theme): only what differs, under
   * a selector, or the whole theme with `{ selector, isolate: true }`.
   */
  readonly scope?: ScopeOption;
  /** The parent raw theme a `scope` is written against. Required with `scope`. */
  readonly scopeParent?: RawTheme;
  /**
   * §35 — remove the files this adapter's previous build wrote into `outDir` and this one didn't (an emptied
   * split part, a trimmed component), recorded in `outDir/`{@link BUILD_LIST_FILE}. A file the build didn't
   * write is never touched. Off by default here; `refract build` always turns it on.
   */
  readonly removeStale?: boolean;
}

/**
 * The utility classes a build keeps (§28): every word in the `content` files, plus `keep`. A class
 * name is a run of letters, digits, `-` and `_`, so a word match is exact: `df-p-md` in
 * `class="df-p-md df-bg-accent"` is kept, `df-p` alone isn't.
 */
export function utilityFilter(
  content: readonly string[] | undefined,
  keep: readonly string[] | undefined,
  root: string = process.cwd(),
): ((name: string) => boolean) | undefined {
  return scanContent(content, keep, root)?.keepClass;
}

/** The words of each `content` file (by its path from `root`), and the filter they make with `keep`. */
const scanContent = (
  content: readonly string[] | undefined,
  keep: readonly string[] | undefined,
  root: string = process.cwd(),
): { keepClass: (name: string) => boolean; byFile: Map<string, Set<string>> } | undefined => {
  if (!content && !keep) return undefined;
  const words = new Set<string>(keep ?? []);
  const byFile = new Map<string, Set<string>>();
  for (const pattern of content ?? []) {
    for (const file of globSync(pattern, { cwd: root })) {
      let text: string;
      try {
        text = readFileSync(resolve(root, file), "utf8");
      } catch {
        continue; // a folder, or a file that went away
      }
      // Every word keeps a class; only a word that isn't a Sass / Less variable, an at-rule or a
      // mixin (`$df-…`, `@df-…`, `@include df-…`) can be warned about as an unknown utility.
      const own = new Set<string>();
      for (const match of text.matchAll(/(^|[^A-Za-z0-9_-])([A-Za-z0-9_-]+)/g)) {
        const [, before, word] = match;
        words.add(word);
        if (before === "$" || before === "@") continue;
        if (/@(?:include|mixin|extend)\s*$/.test(text.slice(Math.max(0, match.index - 16), match.index + before.length))) continue;
        own.add(word);
      }
      byFile.set(file, own);
    }
  }
  return { keepClass: name => words.has(name), byFile };
};

/** Every string in a `theme.classes` map: plain names, and a component's `className` / `classList`. */
const classNamesIn = (value: unknown, out: Set<string>): Set<string> => {
  if (typeof value === "string") {
    for (const name of value.split(/\s+/)) if (name) out.add(name);
  } else if (Array.isArray(value)) {
    for (const item of value) classNamesIn(item, out);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) classNamesIn(item, out);
  }
  return out;
};

/** At most this many names are listed in one file's warning. */
const UNKNOWN_SHOWN = 10;

/**
 * §28 — words in the scanned files that look like this theme's utility classes but aren't any class
 * it has (a typo, or a token the theme lacks): one warning per file. "Look like" is the namespace the
 * utility classes share (`df-`), skipped when their names don't share one. A word that is any class of
 * the theme, one the emitted files declare (`.df-cq-card`), a keyframe name, or a variable (`--df-…`,
 * `$df-…`, `@df-…`) is not reported.
 */
const unknownUtilityWarnings = (
  byFile: Map<string, Set<string>>,
  classes: unknown,
  emitted: readonly string[],
): RefractWarning[] => {
  const utilities = (classes as { utilities?: unknown } | undefined)?.utilities;
  const utilityNames = classNamesIn(utilities, new Set());
  if (utilityNames.size === 0) return [];
  const counts = new Map<string, number>();
  for (const name of utilityNames) {
    const dash = name.indexOf("-");
    if (dash > 0) counts.set(name.slice(0, dash + 1), (counts.get(name.slice(0, dash + 1)) ?? 0) + 1);
  }
  const [namespace, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  if (!namespace || count < utilityNames.size) return [];

  const known = classNamesIn(classes, new Set());
  // Classes the files declare, and keyframe names (`animation: df-spin …` may sit in markup).
  for (const text of emitted) {
    for (const match of text.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) known.add(match[1]);
    for (const match of text.matchAll(/@keyframes\s+([\w-]+)/g)) known.add(match[1]);
  }

  const warnings: RefractWarning[] = [];
  for (const [file, words] of byFile) {
    const unknown = [...words].filter(word => word.startsWith(namespace) && word.length > namespace.length && !word.endsWith("-") && !known.has(word)).sort();
    if (unknown.length === 0) continue;
    const shown = unknown.slice(0, UNKNOWN_SHOWN).join(", ");
    const more = unknown.length > UNKNOWN_SHOWN ? ` and ${unknown.length - UNKNOWN_SHOWN} more` : "";
    warnings.push({
      code: "REFRACT_W_UTILITY_UNKNOWN",
      path: file,
      message: `${unknown.length === 1 ? "this name looks like a utility class but the theme has no such class" : "these names look like utility classes but the theme has no such classes"}: ${shown}${more}. A typo, or a token the theme doesn't have.`,
    });
  }
  return warnings;
};

export interface EmitThemeResult {
  readonly outDir: string;
  /** Absolute paths of every file written, in write order. */
  readonly files: string[];
  /**
   * §35 — with `removeStale`, absolute paths of files the previous build of this adapter wrote into `outDir`
   * and this one didn't (an emptied part, a trimmed component), now removed. Only files listed in `outDir`'s
   * {@link BUILD_LIST_FILE} are ever removed. Empty without `removeStale`.
   */
  readonly removed: string[];
  /** The built theme's {@link Theme.warnings} (what built but probably isn't what was meant). */
  readonly warnings: readonly RefractWarning[];
}

/**
 * §35 — the file in `outDir` recording what each adapter's last build wrote there (`{ "<adapter>": [paths
 * relative to outDir] }`), so the next build can remove what it no longer writes and never touches a file
 * it didn't write.
 */
export const BUILD_LIST_FILE = ".refract-build.json";

const readBuildList = (outDir: string): Record<string, string[]> => {
  const file = join(outDir, BUILD_LIST_FILE);
  if (!existsSync(file)) return {};
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, string[]>) : {};
  } catch {
    return {};
  }
};

/** Removes the files `adapter`'s previous build listed and this one didn't write, then records this build's. */
const removeStaleFiles = (outDir: string, adapter: string, written: readonly string[]): string[] => {
  const root = resolve(outDir);
  const list = readBuildList(root);
  const now = written.map(f => relative(root, resolve(f)).split("\\").join("/"));
  const keep = new Set(now);
  const removed: string[] = [];
  for (const rel of Array.isArray(list[adapter]) ? list[adapter] : []) {
    if (typeof rel !== "string" || keep.has(rel)) continue;
    const abs = resolve(root, rel);
    const inside = relative(root, abs);
    // Only a plain file inside outDir: a listed path never reaches outside it.
    if (!inside || inside.startsWith("..") || isAbsolute(inside)) continue;
    if (!existsSync(abs) || !statSync(abs).isFile()) continue;
    unlinkSync(abs);
    removed.push(abs);
  }
  writeFileSync(join(root, BUILD_LIST_FILE), `${JSON.stringify({ ...list, [adapter]: now }, null, 2)}\n`, "utf8");
  return removed;
};

export async function emitTheme(options: EmitThemeOptions): Promise<EmitThemeResult> {
  const { raw, adapter, outDir, helpers = [], emit, media: mediaConfig, units, baseFontSize, shadesFollowModes, guide, preview, banner } = options;
  const scan = scanContent(options.content, options.keep, options.contentRoot);
  const keepClass = scan?.keepClass;
  const bannerLine = bannerText(banner, outDir);
  const withBanner = (name: string, contents: string): string =>
    bannerLine && BANNER_FILE.test(name) ? `${bannerLine}\n${contents}` : contents;

  const base = { adapter, media: mediaConfig, units, baseFontSize, shadesFollowModes };
  const scopeParent = options.scope !== undefined && options.scopeParent ? createTheme(options.scopeParent, base) : undefined;
  if (options.scope !== undefined && !scopeParent) throw new Error("emitTheme: `scope` needs `scopeParent`, the parent raw theme.");
  const theme = createTheme(raw, scopeParent ? { ...base, scope: options.scope, scopeParent } : base);
  const scope = scopeParent ? renderScopeOf(options.scope!, scopeParent, mediaConfig) : undefined;

  // Re-bind with the PLAIN core media descriptor: `emit()` isn't on the theme surface, and an
  // adapter may decorate `theme.media` (SC → tagged templates), whereas emitted vendored helpers
  // (SC's media.ts) need the plain `@media` query strings. This mirrors the 10a gate.
  const media = buildMediaDescriptor(theme.model.breakpoints, o =>
    mediaQueryString(o, resolveMediaConfig(mediaConfig)),
  );
  const containers = buildContainerDescriptors(theme.model.containers, mediaConfig);
  const bound = adapter.bind(theme.model, {
    media, containers, resolve: theme.resolveToken, ...(keepClass ? { keepClass } : {}),
    ...(keepClass && options.trimComponents ? { trimComponents: true } : {}), ...(scope ? { scope } : {}),
  });

  if (!bound.emit) {
    throw new Error(`Adapter "${adapter.name}" does not implement emit(); it cannot build to disk.`);
  }
  // Hoisted: `guide` and `preview` both describe THIS emit, and `describePreview` is handed the plan.
  const plan = resolveEmitPlan(emit);
  const emitted = bound.emit(plan);

  const written: string[] = [];
  mkdirSync(outDir, { recursive: true });
  const write = (name: string, contents: string): void => {
    const dest = join(outDir, name);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, contents, "utf8");
    written.push(dest);
  };

  // Static consume-as-is artifacts (theme.css, …).
  for (const [name, contents] of Object.entries(emitted.files)) write(name, withBanner(name, contents));
  // Theme-specific vendored helpers (SC media.ts) — always ride along with the adapter's output.
  for (const [name, contents] of Object.entries(emitted.vendorHelpers ?? {})) write(name, withBanner(name, contents));

  // Shared static vendored helpers — materialized from their single source (no adapter re-embed).
  for (const id of helpers) {
    const helper = findVendorHelper(id);
    if (!helper) {
      throw new Error(
        `Unknown vendor helper "${id}". Known: ${VENDOR_HELPERS.map(h => h.id).join(", ")}.`,
      );
    }
    // The package ships each helper's JS (`dist/vendor/`), so this needs no `typescript`.
    write(helper.outfile, withBanner(helper.outfile, await vendorHelperModule(helper.source, helper.outfile)));
  }

  // §C — self-documenting output: an llms.txt guide + manifest.json describing THIS theme's real
  // names, written beside the artifacts so they travel with any distribution form. Opt-in.
  if (guide) {
    const cfg: GuideConfig = guide === true ? {} : guide;
    const built = buildGuide(bound.describeUsage(), toDTCG(theme), {
      files: Object.keys(emitted.files),
      packageName: cfg.packageName,
      llmsFile: cfg.llmsFile,
      manifestFile: cfg.manifestFile,
      modes: collectModeUsage(theme.model),
    });
    for (const [name, contents] of Object.entries(built.files)) write(name, contents);
  }

  // §20 — human-facing `preview.html`: the same theme rendered as a specimen page. `describePreview`
  // is OPTIONAL and gets the plan plus the REAL emitted names (`filename` is a user function in
  // subsystem/components mode, so the names cannot be re-derived from the plan). An adapter that
  // doesn't implement it yields a tokens-only page rather than an error.
  if (preview) {
    const cfg: PreviewConfig = preview === true ? {} : preview;
    const files = Object.keys(emitted.files);
    const built = buildPreview(
      {
        usage: bound.describeUsage(),
        preview: bound.describePreview?.(plan, files),
        tokens: toDTCG(theme),
        model: theme.model,
      },
      { files, contents: emitted.files, plan, file: cfg.file, inline: cfg.inline, title: cfg.title },
    );
    for (const [name, contents] of Object.entries(built.files)) write(name, contents);
  }

  const unknown = scan ? unknownUtilityWarnings(scan.byFile, (theme as { classes?: unknown }).classes, Object.values(emitted.files)) : [];
  const removed = options.removeStale ? removeStaleFiles(outDir, adapter.name, written) : [];
  return { outDir, files: written, removed, warnings: unknown.length ? [...theme.warnings, ...unknown] : theme.warnings };
}
