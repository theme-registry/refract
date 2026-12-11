/**
 * Build-layer path + transpile helpers (Node-only).
 *
 * Two jobs, both needed to materialize Option-A vendored helpers (§7 10a/10b): locate a
 * vendorable source's single origin (which lives in the package, NOT a second copy) and
 * type-strip it to a standalone ES module the consumer's build output can drop in.
 *
 * Packaging (resolved 2026-07-11): `VENDOR_HELPERS[].source` is package-root-relative. The
 * published package ships only `dist/`, so the vendorable sources are added to `package.json#files`
 * and this module resolves them against the discovered package root — working the SAME way in-repo
 * (root = repo root) and installed (root = the installed package dir).
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type ts from "typescript";

/**
 * This module's own directory, in **both** bundle formats.
 *
 * `__dirname` only exists in the CJS build. The `./build` subpath also ships an ESM bundle, and
 * defaulting to a bare `__dirname` made every ESM consumer of this layer throw `__dirname is not
 * defined` the moment it reached package-root discovery — `runInit`, `runCreate`, `runSkillsInstall`.
 * It went unnoticed because the only consumer was refract's own CLI, which is bundled as CJS.
 *
 * `typeof` guards rather than a feature test, because referencing an undeclared `__dirname` in ESM
 * would be a ReferenceError. Rollup rewrites `import.meta.url` for the CJS output, so the fallback
 * expression is valid in both.
 */
const moduleDir = (): string =>
  typeof __dirname !== "undefined" ? __dirname : dirname(fileURLToPath(import.meta.url));

/** Walk up from `startDir` to the first ancestor that contains a `package.json`. */
export const findPackageRoot = (startDir: string = moduleDir()): string => {
  let dir = startDir;
  for (;;) {
    if (existsSync(join(dir, "package.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`No package.json found walking up from "${startDir}".`);
    }
    dir = parent;
  }
};

/** Read a package-root-relative vendorable source (must ship via `package.json#files`). */
export const readVendorSource = (source: string): string => {
  const path = join(findPackageRoot(), source);
  if (!existsSync(path)) {
    throw new Error(
      `Vendor helper source "${source}" not found at "${path}". ` +
        `Ensure it is listed in package.json "files" so it ships with the package.`,
    );
  }
  return readFileSync(path, "utf8");
};

/**
 * Lazily resolve the `typescript` peer (Step 10e). `typescript` is an OPTIONAL peer dependency — a
 * consumer who only uses the runtime (`createTheme` + adapters), `./dtcg`, or a `.mjs`/`.js` config
 * with the CSS `emit()` never needs it. It's pulled in ONLY on the two paths that actually transpile
 * TS: loading a `.ts` config and vendoring a shared helper module. If it's absent when one of those
 * runs, we throw a clear, actionable error instead of an opaque module-resolution failure.
 *
 * §19 — **resolving is not enough.** TypeScript 7 (the native port) resolves fine but its main entry
 * exports only `{ version, versionMajorMinor }`; the compiler API moved behind `./unstable/*` with a
 * different shape. Without the second check below, `transpileModule`/`createProgram` sail through as
 * `undefined` and every `.ts` config dies three frames later on the opaque
 * `Cannot read properties of undefined (reading 'ESNext')`. We do NOT support TS 7 (decided
 * 2026-07-28: `./unstable/*` is explicitly not a stability promise), so this fails loud and names
 * the way out instead.
 */

/** The compiler entry points refract actually drives — the surface a usable `typescript` must have. */
const REQUIRED_TS_API = ["transpileModule", "createProgram"] as const;

async function loadTypescript(): Promise<typeof ts> {
  let mod: ({ default?: typeof ts } & typeof ts) | undefined;
  try {
    mod = (await import("typescript")) as unknown as { default?: typeof ts } & typeof ts;
  } catch {
    throw new Error(
      'refract: the optional peer dependency "typescript" is required to transpile a `.ts` ' +
        "theme.config or vendor a shared helper module, but it could not be resolved. Install it " +
        "(`npm i -D typescript@5`), or use a `.mjs`/`.js` config and avoid the `helpers` opt-in.",
    );
  }

  const tsc = mod.default ?? mod;
  const missing = REQUIRED_TS_API.filter(
    name => typeof (tsc as unknown as Record<string, unknown>)?.[name] !== "function",
  );
  if (missing.length > 0) {
    const version = (tsc as { version?: string })?.version;
    throw new Error(
      `refract: the installed "typescript" (${version ?? "unknown version"}) does not expose the ` +
        `compiler API refract needs (missing: ${missing.join(", ")}). TypeScript 7 moved these ` +
        "behind `./unstable/*` subpaths, which are explicitly not a stability promise, so refract " +
        "does not use them. Install `typescript@5` (`npm i -D typescript@5`), or switch to a " +
        "`.mjs`/`.js` theme.config — those are imported directly and never load typescript.",
    );
  }
  return tsc;
}

/**
 * Type-strip a self-contained TS module to standalone ESM — exactly what the 10a gate proves the
 * vendored artifact does. Reused for the `.ts` config loader (types stripped, `import`s preserved).
 *
 * Async because it lazy-loads the optional `typescript` peer (see {@link loadTypescript}); the
 * `.mjs`/`.js` config + CSS `emit()` paths never call it, so those work with `typescript` absent.
 */
export const transpileToEsm = async (sourceText: string): Promise<string> => {
  const tsc = await loadTypescript();
  return tsc.transpileModule(sourceText, {
    compilerOptions: { module: tsc.ModuleKind.ESNext, target: tsc.ScriptTarget.ES2020 },
  }).outputText;
};

/** The `typescript` package when one with the classic compiler API is installed; otherwise `undefined`. */
const usableTypescript = async (): Promise<typeof ts | undefined> => {
  try {
    return await loadTypescript();
  } catch {
    return undefined;
  }
};

/**
 * A vendored helper as plain ESM. The package's own build writes each helper's JS beside `dist/`
 * (`dist/vendor/<outfile>`), so a consumer never needs `typescript` for it; a source checkout without
 * that file (tests, local development) transpiles the source instead.
 */
export const vendorHelperModule = async (source: string, outfile: string): Promise<string> => {
  const prebuilt = join(findPackageRoot(), "dist", "vendor", outfile);
  if (existsSync(prebuilt)) return readFileSync(prebuilt, "utf8");
  return transpileToEsm(readVendorSource(source));
};

let tsImportCounter = 0;

/**
 * Import a `.ts` module (a theme config, or a `refract diff` candidate). With a usable `typescript`
 * installed (5 or 6), the config and its relative `.ts` graph are compiled ({@link compileTsConfigGraph}),
 * which also resolves extensionless imports (`./theme.raw`). Otherwise Node loads the file itself with
 * its built-in type stripping (Node 22.18+/24): TypeScript 7 and no TypeScript at all both work, with
 * Node's rules — relative imports name their file (`./theme.raw.ts`), and only erasable syntax (no
 * `enum`, no `namespace`).
 */
export const importTsModule = async (path: string): Promise<Record<string, unknown>> => {
  if (await usableTypescript()) {
    const { entry, cleanup } = await compileTsConfigGraph(path);
    try {
      return (await import(pathToFileURL(entry).href)) as Record<string, unknown>;
    } finally {
      cleanup();
    }
  }
  try {
    // A fresh query key re-reads an edited file in a long-lived process (watch, the MCP server).
    return (await import(`${pathToFileURL(path).href}?v=${++tsImportCounter}`)) as Record<string, unknown>;
  } catch (error) {
    const code = (error as { code?: string }).code;
    const hint =
      code === "ERR_MODULE_NOT_FOUND"
        ? " Node loads `.ts` files itself here, so a relative import must name its file (`./theme.raw.ts`, not `./theme.raw`)."
        : code === "ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX"
          ? " Node strips types but doesn't compile `enum` or `namespace`: use plain objects."
          : code === "ERR_UNKNOWN_FILE_EXTENSION"
            ? " This Node can't load `.ts` files: use Node 22.18 or later (24 recommended)."
            : "";
    if (!hint) throw error;
    // Rethrow Node's own error (its `code` and stack intact), with the way out added to the message.
    (error as Error).message =
      `refract: couldn't load "${path}": ${(error as Error).message}.${hint} ` +
      "Installing `typescript` (5 or 6) makes refract compile the config itself instead.";
    throw error;
  }
};

/** The result of a graph compile: the emitted entry to import + a cleanup that unlinks every temp file. */
export interface CompiledTsGraph {
  /** Absolute path of the emitted config entry (an adjacent hidden `.mjs`) to dynamically import. */
  readonly entry: string;
  /** Remove every emitted temp file — call in a `finally` after importing `entry`. */
  readonly cleanup: () => void;
}

// Module-local counter keeps concurrent emit-file names unique without Date/Math.random.
let graphCounter = 0;

/** Extension-stripped absolute key so a source `.ts` and its emitted `.js` name map to one entry. */
const graphKey = (p: string): string =>
  resolve(p).replace(/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, "");

/**
 * Compile a `.ts` theme config **and its local relative `.ts` graph** to standalone ESM so a `.ts`
 * config can `import` a sibling `theme.raw.ts` (§8b — the 8a `RawTheme` payoff). Upgrades the old
 * single-file `transpileToEsm` path to a `ts.createProgram` compile: relative `.ts`/`.tsx`/`.mts`/
 * `.cts` imports are followed + compiled; **bare specifiers and relative `.mjs`/`.js`/`.json` stay
 * external** (untouched — resolved at their original location).
 *
 * **Adjacent-per-file emit** (settled 2026-07-11, supersedes the kickoff's temp-subdir): each compiled
 * source emits to a hidden unique `.<base>.<pid>-<n>.mjs` **next to its own source**. That's the one
 * layout where a mixed graph resolves — the emitted config sits in the original dir, so bare imports
 * resolve up to the project's `node_modules`, uncompiled relative siblings (`./adapter.mjs`,
 * `./tokens.json`) resolve adjacent, and compiled siblings resolve to their emitted `.mjs`. Parent-dir
 * imports (`../shared/theme.raw`) need no `rootDir`→`outDir` mapping — each file emits by its own source.
 *
 * A `before` transformer rewrites relative specifiers that resolve to a **compiled** source to its
 * emitted `.mjs` (so extensionless `./theme.raw` → `./.theme.raw.<pid>-<n>.mjs`); `.json` / `.mjs` /
 * `.js` / bare specifiers are left untouched (their `with { type: "json" }` attributes preserved).
 * No type-checking — diagnostics are ignored (`noEmitOnError: false`); this is a transpile, not a build.
 *
 * `paths`/tsconfig aliases are **NOT** resolved in v1 (a fixed `compilerOptions` set; the user's
 * tsconfig is ignored) — documented limitation.
 */
export const compileTsConfigGraph = async (configPath: string): Promise<CompiledTsGraph> => {
  const tsc = await loadTypescript();
  const options: ts.CompilerOptions = {
    module: tsc.ModuleKind.ESNext,
    target: tsc.ScriptTarget.ES2020,
    moduleResolution: tsc.ModuleResolutionKind.Bundler,
    resolveJsonModule: true,
    allowJs: false,
    noLib: true,
    skipLibCheck: true,
    noEmitOnError: false,
    declaration: false,
    sourceMap: false,
    types: [],
  };

  const host = tsc.createCompilerHost(options);
  const program = tsc.createProgram([configPath], options, host);

  // Map each compiled TS source (config + its relative `.ts` graph) → an adjacent hidden temp `.mjs`.
  const tempFor = new Map<string, string>();
  const isCompiledTs = (sf: ts.SourceFile): boolean =>
    !sf.isDeclarationFile &&
    !sf.fileName.includes("/node_modules/") &&
    /\.(ts|tsx|mts|cts)$/.test(sf.fileName);
  for (const sf of program.getSourceFiles()) {
    if (!isCompiledTs(sf)) continue;
    const abs = resolve(sf.fileName);
    const base = basename(abs).replace(/\.(ts|tsx|mts|cts)$/, "");
    tempFor.set(graphKey(abs), join(dirname(abs), `.${base}.${process.pid}-${graphCounter++}.mjs`));
  }

  // Does this relative specifier resolve to one of the compiled sources? → its emitted `.mjs`, else undefined.
  const rewriteTarget = (spec: string, containingFile: string): string | undefined => {
    if (!spec.startsWith(".")) return undefined; // bare → external
    const resolved = tsc.resolveModuleName(spec, containingFile, options, host).resolvedModule
      ?.resolvedFileName;
    return resolved ? tempFor.get(graphKey(resolved)) : undefined;
  };

  // Rewrite relative import/export/dynamic-import specifiers that point at a compiled source.
  const rewrite: ts.TransformerFactory<ts.SourceFile> = context => sourceFile => {
    const containing = resolve(sourceFile.fileName);
    const factory = context.factory;
    const specFor = (text: string): ts.StringLiteral | undefined => {
      const temp = rewriteTarget(text, containing);
      if (!temp) return undefined;
      // Relative to the importer: the copy sits beside its own source, which may be in another folder.
      const rel = relative(dirname(containing), temp).split(sep).join("/");
      return factory.createStringLiteral(rel.startsWith("../") ? rel : `./${rel}`);
    };
    const visit = (node: ts.Node): ts.Node => {
      if (tsc.isImportDeclaration(node) && tsc.isStringLiteral(node.moduleSpecifier)) {
        const next = specFor(node.moduleSpecifier.text);
        if (next) {
          return factory.updateImportDeclaration(
            node,
            node.modifiers,
            node.importClause,
            next,
            node.attributes,
          );
        }
      } else if (
        tsc.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        tsc.isStringLiteral(node.moduleSpecifier)
      ) {
        const next = specFor(node.moduleSpecifier.text);
        if (next) {
          return factory.updateExportDeclaration(
            node,
            node.modifiers,
            node.isTypeOnly,
            node.exportClause,
            next,
            node.attributes,
          );
        }
      } else if (
        tsc.isCallExpression(node) &&
        node.expression.kind === tsc.SyntaxKind.ImportKeyword &&
        node.arguments.length &&
        tsc.isStringLiteral(node.arguments[0])
      ) {
        const next = specFor(node.arguments[0].text);
        if (next) {
          return factory.updateCallExpression(node, node.expression, node.typeArguments, [
            next,
            ...node.arguments.slice(1),
          ]);
        }
      }
      return tsc.visitEachChild(node, visit, context);
    };
    return tsc.visitNode(sourceFile, visit) as ts.SourceFile;
  };

  // Redirect TS's computed `<source>.js` emit to the adjacent hidden `.mjs` (forces ESM regardless of
  // the project's `package.json#type`); ignore anything unexpected.
  const written: string[] = [];
  const writeFile: ts.WriteFileCallback = (fileName, text) => {
    const target = tempFor.get(graphKey(fileName));
    if (!target) return;
    writeFileSync(target, text, "utf8");
    written.push(target);
  };

  const cleanup = (): void => {
    for (const file of written) rmSync(file, { force: true });
  };

  try {
    program.emit(undefined, writeFile, undefined, false, { before: [rewrite] });
  } catch (err) {
    cleanup();
    throw err;
  }

  const entry = tempFor.get(graphKey(configPath));
  if (!entry || !existsSync(entry)) {
    cleanup();
    throw new Error(`refract: failed to compile the \`.ts\` config graph for "${configPath}".`);
  }
  return { entry, cleanup };
};
