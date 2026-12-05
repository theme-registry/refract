/**
 * DTCG canonical value → raw-theme value converters, shared by the default importer and the profile
 * reader. A canonical dimension / duration is `{ value, unit }` (see the token graph).
 */
import { colorObjectRgb, colorObjectToString } from "./color";

export type Dim = { value: number; unit: string };
export const isDim = (v: unknown): v is Dim =>
  typeof v === "object" && v !== null && typeof (v as Dim).value === "number" && typeof (v as Dim).unit === "string";

/** A canonical dimension as refract takes it: a px number, or a CSS length string for other units. */
export const toLength = (v: unknown): number | string | undefined =>
  isDim(v) ? (v.unit === "px" ? v.value : `${v.value}${v.unit}`) : typeof v === "number" ? v : undefined;

export const toMs = (v: unknown): number | undefined =>
  isDim(v) ? (v.unit === "s" ? v.value * 1000 : v.value) : typeof v === "number" ? v : undefined;

export const toBezier = (v: unknown): string | undefined =>
  Array.isArray(v) && v.length === 4 ? `cubic-bezier(${v.join(", ")})` : undefined;

export const toFontFamily = (v: unknown): string | undefined =>
  Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : undefined;


/**
 * A DTCG 2025.10 `$value` → CSS text, for display (the preview specimen): a colour object → its CSS
 * colour, `{ value, unit }` → `16px`, a bezier → `cubic-bezier(…)`, a shadow / transition → its CSS
 * shorthand. A string or number passes through.
 */
export const dtcgValueToCss = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value !== "object") return String(value);
  if (Array.isArray(value)) {
    if (value.length === 4 && value.every(n => typeof n === "number")) return `cubic-bezier(${value.join(", ")})`;
    // A DTCG gradient (stops only; DTCG has no type or angle) → a top-to-bottom linear gradient.
    if (value.length && value.every(s => typeof s === "object" && s !== null && "color" in s && "position" in s)) {
      const stops = (value as Array<{ color: unknown; position: unknown }>).map(
        s => `${dtcgValueToCss(s.color)} ${Math.round(Number(s.position) * 10000) / 100}%`,
      );
      return `linear-gradient(${stops.join(", ")})`;
    }
    return value.map(dtcgValueToCss).join(", ");
  }
  const v = value as Record<string, unknown>;
  if (typeof v.colorSpace === "string") {
    const rgb = colorObjectRgb(v as never);
    return rgb ? colorObjectToString(v as never, rgb) : String(v.hex ?? "");
  }
  if (isDim(v)) return `${v.value}${v.unit}`;
  if ("offsetX" in v || "offsetY" in v) {
    return [v.inset ? "inset" : "", ...["offsetX", "offsetY", "blur", "spread"].map(k => dtcgValueToCss(v[k])), dtcgValueToCss(v.color)]
      .filter(Boolean)
      .join(" ");
  }
  if ("duration" in v) return [dtcgValueToCss(v.duration), dtcgValueToCss(v.timingFunction), dtcgValueToCss(v.delay)].filter(Boolean).join(" ");
  return JSON.stringify(v);
};

/**
 * The 0–1 position of every stop, as CSS places them: a missing first / last stop sits at 0 / 100%,
 * and a run of missing ones is spread evenly between its known neighbours. DTCG requires a position.
 */
export const gradientStopPositions = (stops: ReadonlyArray<{ at?: number }>): number[] => {
  const at = stops.map(s => s.at);
  if (at[0] === undefined) at[0] = 0;
  if (at[at.length - 1] === undefined) at[at.length - 1] = 100;
  for (let i = 1; i < at.length; i++) {
    if (at[i] !== undefined) continue;
    const from = i - 1;
    let to = i;
    while (at[to] === undefined) to++;
    for (let k = i; k < to; k++) at[k] = at[from]! + ((at[to]! - at[from]!) * (k - from)) / (to - from);
    i = to;
  }
  return at.map(v => Math.round((v as number) * 100) / 10000);
};
