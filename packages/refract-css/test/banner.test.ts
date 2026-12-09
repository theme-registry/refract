// The `banner` build option: a first-line `/*!` comment naming the package, its version, its licence
// and Refract's version in every emitted stylesheet and module (not in Sass partials, JSON or the guide).
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { emitTheme, bannerText, findPackageRoot } from "@theme-registry/refract/build";
import { createCssAdapter } from "../src";

const raw = { colors: { brand: "#4c6ef5", recipes: { solid: { b: { background: "brand" } } } } } as never;
const refract = JSON.parse(readFileSync(join(findPackageRoot(), "package.json"), "utf8")).version as string;
const tmp = () => mkdtempSync(join(tmpdir(), "refract-banner-"));
const read = (dir: string) => Object.fromEntries(readdirSync(dir).map(f => [f, readFileSync(join(dir, f), "utf8")]));

describe("emit banner", () => {
  it("writes nothing without the option", async () => {
    const outDir = tmp();
    await emitTheme({ raw, adapter: createCssAdapter({ prefix: "df" }), outDir });
    expect(read(outDir)["theme.css"]).not.toContain("/*!");
  });

  it("names the package, version, licence and Refract's version from an object", async () => {
    const outDir = tmp();
    await emitTheme({
      raw, adapter: createCssAdapter({ prefix: "df", layer: "diffract" }), outDir,
      emit: { type: "split", file: "styles.css", variables: "variables.css" },
      banner: { name: "@diffract/css", version: "1.4.0", license: "MIT" },
    });
    const line = `/*! @diffract/css 1.4.0 | MIT | built with Refract ${refract} */\n`;
    for (const css of Object.values(read(outDir))) expect(css.startsWith(`${line}@layer diffract {`)).toBe(true);
  });

  it("reads the package.json closest to outDir with banner: true", async () => {
    const pkg = tmp();
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "@acme/theme", version: "2.0.1", license: "Apache-2.0" }));
    const outDir = join(pkg, "dist");
    mkdirSync(outDir);
    await emitTheme({ raw, adapter: createCssAdapter({ prefix: "df" }), outDir, banner: true, guide: true });
    const files = read(outDir);
    expect(files["theme.css"].split("\n")[0]).toBe(`/*! @acme/theme 2.0.1 | Apache-2.0 | built with Refract ${refract} */`);
    // the guide and the manifest are not stylesheets or modules
    expect(files["llms.txt"]).not.toContain("/*!");
    expect(files["manifest.json"].startsWith("{")).toBe(true);
  });

  it("uses a string as the exact text, without Refract's version", () => {
    expect(bannerText("Diffract · https://diffract.style", "/x")).toBe("/*! Diffract · https://diffract.style */");
  });

  it("is deterministic: the same input gives the same bytes", async () => {
    const a = tmp(), b = tmp();
    const opts = { raw, adapter: createCssAdapter({ prefix: "df" }), banner: { name: "x", version: "1.0.0" } } as const;
    await emitTheme({ ...opts, outDir: a });
    await emitTheme({ ...opts, outDir: b });
    expect(read(a)["theme.css"]).toBe(read(b)["theme.css"]);
  });

  it("fails clearly without a usable package.json or with a comment end", () => {
    const empty = tmp();
    writeFileSync(join(empty, "package.json"), JSON.stringify({ private: true }));
    expect(() => bannerText(true, join(empty, "dist"))).toThrow(/lacks one/);
    expect(() => bannerText("a */ b", "/x")).toThrow(/one line/);
  });
});
