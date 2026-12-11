// Write each vendored helper's JS into dist/vendor/, so `refract build` with `helpers` needs no
// `typescript` in the consumer's project. Same transpile the build used to run at emit time.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";

const HELPERS = [{ source: "src/subsystems/colors/utils.ts", outfile: "color-math.js" }];
mkdirSync("dist/vendor", { recursive: true });
for (const { source, outfile } of HELPERS) {
  const { outputText } = ts.transpileModule(readFileSync(source, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  writeFileSync(`dist/vendor/${outfile}`, outputText);
}
