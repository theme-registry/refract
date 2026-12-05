/**
 * General modes in the preview and guide of the CSS adapter (§27 build plan step 9): a toggle per mode
 * (with `none` and the `default` reset) that sets the attribute on the page and on each specimen.
 */
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emitTheme } from "@theme-registry/refract/build";
import { createCssAdapter, type CssAdapterOptions } from "../src";

const raw = {
  colors: { fill: { base: "#4c6ef5", modes: [{ mode: "tone.danger", base: "#e03131" }] } },
  components: { recipes: { step: { root: { css: { padding: "4px" }, states: [{ mode: "size.sm", css: { padding: "2px" } }] } } } },
};
const emitted = async (options?: CssAdapterOptions): Promise<Record<string, string>> => {
  const outDir = mkdtempSync(join(tmpdir(), "css-mode-preview-"));
  try {
    await emitTheme({ raw: raw as never, adapter: createCssAdapter(options), outDir, preview: true, guide: true });
    const read = (f: string) => readFileSync(join(outDir, f), "utf8");
    return { preview: read("preview.html"), llms: read("llms.txt") };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
};

describe("modes in the CSS preview and guide", () => {
  it("renders a toggle per mode with none, its values and default", async () => {
    const { preview } = await emitted();
    const group = (attr: string) => preview.match(new RegExp(`data-rfp-modegroup="${attr}">(.*?)</div>`))?.[1] ?? "";
    expect(group("data-tone").match(/>[^<]+</g)).toEqual([">none<", ">danger<", ">default<"]);
    expect(group("data-size")).toContain(">sm<");
    expect(preview).toContain("data-rfp-specimen");
  });

  it("names the prefixed attribute in both", async () => {
    const { preview, llms } = await emitted({ modePrefix: "df" });
    expect(preview).toContain('data-rfp-modegroup="data-df-tone"');
    expect(llms).toContain("| `size` | `data-df-size` | `sm`, `default` | 0 | `components.step.root` |");
  });
});
