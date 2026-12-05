/**
 * Which modes a built theme uses, and where — the format-neutral half of the guide's and preview's
 * mode sections (§27 build plan step 9). Read off the Model, so every adapter gets the same answer.
 */
import type { RuleSetOverride, ThemeModel } from "../core/model/model";
import { modeValues, splitMode, THEME_MODE } from "../core/modes";

export interface ModeUsage {
  /** The mode name; `"theme"` for the theme mode. */
  readonly mode: string;
  /** Its values in first-use order (bare: `"dark"`, `"danger"`). */
  readonly values: readonly string[];
  /** How many token overrides react to it. */
  readonly tokens: number;
  /** The recipes (`subsystem.group.variant`) with a rule under it. */
  readonly recipes: readonly string[];
}

/** Every mode the theme uses — the theme mode first when present, then the others in first-use order. */
export const collectModeUsage = (model: ThemeModel): ModeUsage[] => {
  const usage = new Map<string, { values: string[]; tokens: number; recipes: string[] }>();
  const entry = (mode: string) => usage.get(mode) ?? usage.set(mode, { values: [], tokens: 0, recipes: [] }).get(mode)!;
  const note = (written: string) => {
    const { mode, value } = splitMode(written);
    const e = entry(mode);
    if (!e.values.includes(value)) e.values.push(value);
    return e;
  };
  for (const [sub, subModel] of Object.entries(model.subsystems)) {
    for (const property of Object.values(subModel.properties ?? {})) {
      for (const o of [...(property.modes ?? []), ...(property.responsive ?? [])]) {
        if (o.mode) note(o.mode).tokens += Object.keys(o.overrides ?? {}).length;
      }
    }
    for (const [group, ruleSets] of Object.entries(subModel.ruleSets ?? {})) {
      for (const [variant, ruleSet] of Object.entries(ruleSets)) {
        const name = `${sub}.${group}.${variant}`;
        const overrides: RuleSetOverride[] = [
          ...ruleSet.overrides,
          ...Object.values(ruleSet.variants ?? {}).flatMap(v => v.overrides),
        ];
        for (const o of overrides) {
          for (const written of o.mode === undefined ? [] : modeValues(o.mode)) {
            const e = note(written);
            if (!e.recipes.includes(name)) e.recipes.push(name);
          }
        }
      }
    }
  }
  const list = [...usage].map(([mode, e]) => ({ mode, ...e }));
  return [...list.filter(u => u.mode === THEME_MODE), ...list.filter(u => u.mode !== THEME_MODE)];
};
