/**
 * §39 — a generated shade (`colors.accent.dark`, a step) is derived once from its colour's base. A mode
 * that changes that base leaves the shade at its default-mode value, so a hover using it keeps the light
 * theme's shade in dark mode. 1.0.0 re-derives the shade per mode; until then each such shade that the
 * theme uses warns `REFRACT_W_MODE_SHADE`, naming where it's used.
 */
import type { PropertyModel, Ref, ThemeModel } from "./model";
import type { RefractWarning } from "./modes";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Every token path the theme reads, mapped to the first few places that read it. */
const collectUses = (model: ThemeModel): Map<string, string[]> => {
  const uses = new Map<string, string[]>();
  const add = (path: string, where: string): void => {
    const list = uses.get(path) ?? [];
    if (!list.includes(where)) list.push(where);
    uses.set(path, list);
  };
  const walk = (node: unknown, where: string): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item, where);
      return;
    }
    if (!isObj(node)) return;
    // A derivation (`fn` / `modifiers`) is how a shade is built from its colour, not a use of it.
    if (typeof node.ref === "string" && node.fn === undefined && node.modifiers === undefined) add(node.ref, where);
    for (const value of Object.values(node)) walk(value, where);
  };
  for (const [name, subsystem] of Object.entries(model.subsystems)) {
    for (const [group, ruleSets] of Object.entries(subsystem.ruleSets ?? {})) walk(ruleSets, `${name}.recipes.${group}`);
    for (const [property, model_] of Object.entries(subsystem.properties ?? {})) walk(model_, `${name}.${property}`);
  }
  return uses;
};

/** The modes whose untargeted entry changes the property's base. */
const baseModes = (property: PropertyModel): string[] =>
  [...new Set((property.modes ?? []).filter(e => e.mode && !e.target && e.overrides?.base).map(e => e.mode!))];

const isGenerated = (ref: Ref): boolean => typeof ref.ref === "string" && (ref.fn !== undefined || ref.modifiers !== undefined);

export function modeShadeWarnings(model: ThemeModel): RefractWarning[] {
  const colors = model.subsystems.colors?.properties;
  if (!colors) return [];
  let uses: Map<string, string[]> | undefined;
  const warnings: RefractWarning[] = [];
  for (const [name, property] of Object.entries(colors)) {
    const modes = baseModes(property);
    if (modes.length === 0) continue;
    for (const [variant, { base }] of Object.entries(property.variants ?? {})) {
      if (!isGenerated(base)) continue;
      const fixed = modes.filter(mode => !(property.modes ?? []).some(e => e.mode === mode && e.target === variant));
      if (fixed.length === 0) continue;
      uses ??= collectUses(model);
      const path = `colors.${name}.${variant}`;
      const readers = (uses.get(path) ?? []).filter(where => where !== `colors.${name}`);
      if (readers.length === 0) continue;
      const shown = readers.slice(0, 3).join(", ") + (readers.length > 3 ? `, and ${readers.length - 3} more` : "");
      warnings.push({
        code: "REFRACT_W_MODE_SHADE",
        path,
        message:
          `${path} is generated from colors.${name}, whose base changes in mode ${fixed.map(m => `"${m}"`).join(", ")}, ` +
          `but the shade keeps its default-mode value there (used by ${shown}). From 1.0 it follows the mode. ` +
          `To set it now, add a mode entry with target: "${variant}".`,
      });
    }
  }
  return warnings;
}
