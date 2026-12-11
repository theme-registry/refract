/**
 * `refract build` — load the config, emit every target to disk (Node-only, §7 Step 10c).
 *
 * The config is the adapter seam (10b): `loadConfig` returns fully-constructed adapter objects, and
 * this command drives each through the adapter-agnostic `emitTheme` (10b). The CLI imports zero
 * adapters itself. A target's `outDir` is resolved relative to the config file's directory (so a
 * config is portable regardless of the invoking cwd); an absolute `outDir` is used as-is.
 *
 * Overrides (flags): `--config <path>` picks the config; `--target <name|index|outDir>` limits the
 * build to one target; `--out <dir>` overrides the selected target's `outDir`. `--out` without
 * `--target` is only allowed when the config has exactly one target (otherwise it is ambiguous).
 * Per-target `helpers` are always honored.
 */
import { writeTokenPathTypes } from "./tokenTypes";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { RawTheme } from "../core/rawTheme";
import { loadConfig, type EmitTarget } from "./config";
import { emitTheme, type EmitThemeResult } from "./emitTheme";
import { extendTheme, removedReferenceErrors } from "../core/extendTheme";
import { RefractError } from "../core/errors";
import { createTheme } from "../core/createTheme";
import { createNoopAdapter } from "../core/noopAdapter";

/** Run a build; when it fails validation after the child removed parts of its `parent`, say what it removed. */
const withRemovedNote = async <T,>(removed: readonly string[] | undefined, build: () => Promise<T>): Promise<T> => {
  try {
    return await build();
  } catch (error) {
    if (!(error instanceof RefractError) || !removed?.length) throw error;
    throw new RefractError(error.code, `${error.message}\n  (the child theme removed: ${removed.join(", ")})`, error.failures);
  }
};

export interface BuildOptions {
  readonly cwd?: string;
  /** `--config` override — a path to the config file. */
  readonly configPath?: string;
  /** `--target` override — a target name, numeric index, or outDir to build in isolation. */
  readonly target?: string;
  /** `--out` override — replaces the selected target's outDir. */
  readonly out?: string;
  /** `--content` — globs (from the working directory) whose utility classes every target keeps. */
  readonly content?: readonly string[];
}

export interface BuildTargetSummary {
  readonly name?: string;
  /** For a child theme of a profile's `"as": "themes"` modifier: its folder name (`b`, or `brand-b`). */
  readonly theme?: string;
  readonly adapter: string;
  /** Absolute outDir the target was written to. */
  readonly outDir: string;
  /** Absolute paths of every file written for this target. */
  readonly files: string[];
  /** §35 — files the previous build of this target wrote and this one didn't, now removed. */
  readonly removed: string[];
  /** The theme's warnings, printed by the CLI after the files. */
  readonly warnings: EmitThemeResult["warnings"];
}

export interface BuildResult {
  readonly configPath: string;
  readonly targets: BuildTargetSummary[];
  /** The token-paths `.d.ts` written, when the config sets `types` (§42). */
  readonly types?: string;
}

/** Select the target(s) to build. `--target` matches by name, then numeric index, then outDir. */
function selectTargets(targets: readonly EmitTarget[], selector?: string): EmitTarget[] {
  if (selector === undefined) return [...targets];

  const byName = targets.filter(t => t.name === selector);
  if (byName.length) return byName;

  if (/^\d+$/.test(selector)) {
    const idx = Number(selector);
    if (idx >= 0 && idx < targets.length) return [targets[idx]];
  }

  const byOutDir = targets.filter(t => t.outDir === selector);
  if (byOutDir.length) return byOutDir;

  throw new Error(
    `No target matched "${selector}". Config has ${targets.length} target(s): ` +
      targets.map((t, i) => t.name ?? `#${i} (${t.outDir})`).join(", ") + ".",
  );
}

/**
 * The child themes of a profile's `"as": "themes"` modifiers as whole raw themes: each partial merged
 * over the base with `extendTheme`, like any child theme. One folder per context — `<context>`, or
 * `<modifier>-<context>` when there are several such modifiers.
 */
const childThemes = (
  raw: RawTheme,
  themes: Readonly<Record<string, Readonly<Record<string, Partial<RawTheme>>>>>,
): Array<{ folder: string; raw: RawTheme }> => {
  const modifiers = Object.keys(themes);
  const out: Array<{ folder: string; raw: RawTheme }> = [];
  for (const modifier of modifiers) {
    for (const [context, partial] of Object.entries(themes[modifier])) {
      out.push({ folder: modifiers.length > 1 ? `${modifier}-${context}` : context, raw: extendTheme(raw, partial as RawTheme) });
    }
  }
  return out;
};

/** Load the config and emit every (selected) target to disk. */
export async function runBuild(options: BuildOptions = {}): Promise<BuildResult> {
  const cwd = options.cwd ?? process.cwd();
  const { config, path, themes, removed, parentRaw } = await loadConfig({ cwd, configPath: options.configPath });
  const children = childThemes(config.raw, themes);
  if (removed?.length && parentRaw) {
    // What the child's `null`s broke: a value in the parent that referenced a removed token and is still
    // in the child, where it no longer reaches one (a colours name turned CSS literal, say).
    const opts = { adapter: createNoopAdapter(), media: config.media, units: config.units, baseFontSize: config.baseFontSize, shadesFollowModes: config.shadesFollowModes };
    const child = await withRemovedNote(removed, async () => createTheme(config.raw, opts));
    const errors = removedReferenceErrors(createTheme(parentRaw, opts).model, child.model, child.tokens, removed);
    if (errors.length) {
      throw new RefractError(
        "REFRACT_E_VALIDATION",
        `refract: ${errors.length} validation error(s):\n${errors.map(e => `  - ${e}`).join("\n")}`,
        errors,
      );
    }
  }

  if (!config.targets.length) {
    throw new Error(`"${path}" has no targets to build.`);
  }

  const selected = selectTargets(config.targets, options.target);

  if (options.out !== undefined && selected.length > 1) {
    throw new Error(
      `--out is ambiguous across ${selected.length} targets; pass --target to pick one first.`,
    );
  }

  const configDir = dirname(path);
  const summaries: BuildTargetSummary[] = [];
  // A content-scan warning is about an app file, not a target: report it once per build.
  const reported = new Set<string>();
  const onceEach = (warnings: EmitThemeResult["warnings"]): EmitThemeResult["warnings"] =>
    warnings.filter(w => {
      if (w.code !== "REFRACT_W_UTILITY_UNKNOWN") return true;
      const key = `${w.path}\n${w.message}`;
      if (reported.has(key)) return false;
      reported.add(key);
      return true;
    });
  for (const target of selected) {
    // A config-relative `outDir` resolves against the config file (portable); a `--out` override is
    // relative to the invoking cwd (it's a command-line path). Absolute paths pass through.
    const outDir =
      options.out !== undefined
        ? isAbsolute(options.out)
          ? options.out
          : resolve(cwd, options.out)
        : isAbsolute(target.outDir)
          ? target.outDir
          : resolve(configDir, target.outDir);
    const emitWith = (raw: typeof config.raw, dir: string) =>
      withRemovedNote(removed, () => emitTheme({
        raw,
        adapter: target.adapter,
        outDir: dir,
        helpers: target.helpers,
        emit: target.emit,
        media: config.media,
        units: config.units,
        baseFontSize: config.baseFontSize,
        shadesFollowModes: config.shadesFollowModes,
        guide: target.guide,
        preview: target.preview,
        banner: target.banner,
        content: options.content ?? target.content,
        keep: target.keep,
        trimComponents: target.trimComponents,
        removeStale: true,
        contentRoot: options.content ? cwd : configDir,
        ...(config.scope !== undefined && parentRaw ? { scope: config.scope, scopeParent: parentRaw } : {}),
      }));
    const result = await emitWith(config.raw, outDir);
    summaries.push({
      name: target.name,
      adapter: target.adapter.name,
      outDir: result.outDir,
      files: result.files,
      removed: result.removed,
      warnings: onceEach(result.warnings),
    });
    // A child theme is a complete theme of its own — same class names, its own values — built into a
    // subfolder, so an app switches theme by swapping the stylesheet (or module).
    for (const child of children) {
      const childResult = await emitWith(child.raw, join(outDir, child.folder));
      summaries.push({ name: target.name, theme: child.folder, adapter: target.adapter.name, outDir: childResult.outDir, files: childResult.files, removed: childResult.removed, warnings: onceEach(childResult.warnings) });
    }
  }

  // §42 — the theme's token paths for `ref()`, once per build (not per target: they don't depend on one).
  let types: string | undefined;
  if (config.types !== undefined) {
    types = isAbsolute(config.types) ? config.types : resolve(configDir, config.types);
    const opts = { adapter: createNoopAdapter(), media: config.media, units: config.units, baseFontSize: config.baseFontSize, shadesFollowModes: config.shadesFollowModes };
    writeTokenPathTypes(types, await withRemovedNote(removed, async () => createTheme(config.raw, opts)));
  }

  return { configPath: path, targets: summaries, ...(types !== undefined ? { types } : {}) };
}
