/**
 * Ready-made naming overrides (`@theme-registry/refract/naming`). Pass one as an adapter's `naming`:
 * `createCssAdapter({ prefix: "df", naming: shortNames() })`. Every name still goes through the
 * adapter's collision check: two classes that come out the same fail the build, naming both.
 */
import type { NamingOverrides } from "./adapter-kit";
import { recipeGroupSegment } from "./adapter-kit";

/** A utility family's short name (Tailwind-style). An empty string writes the token alone (`df-flex`). */
export const SHORT_FAMILY_NAMES: Readonly<Record<string, string>> = {
  ...sides("padding", "p"),
  ...sides("margin", "m"),
  gap: "gap",
  "gap-x": "gap-x",
  "gap-y": "gap-y",
  background: "bg",
  text: "text",
  border: "border",
  "font-size": "text",
  "font-weight": "font",
  "line-height": "leading",
  "letter-spacing": "tracking",
  "font-family": "font-family",
  rounded: "rounded",
  "border-width": "border",
  shadow: "shadow",
  opacity: "opacity",
  z: "z",
  w: "w",
  h: "h",
  "min-w": "min-w",
  "max-w": "max-w",
  "min-h": "min-h",
  "max-h": "max-h",
  aspect: "aspect",
  display: "",
  position: "",
  overflow: "overflow",
  flex: "flex",
  items: "items",
  justify: "justify",
  self: "self",
  "text-align": "text",
  inset: "inset",
  "inset-x": "inset-x",
  "inset-y": "inset-y",
  top: "top",
  right: "right",
  bottom: "bottom",
  left: "left",
  "inset-start": "start",
  "inset-end": "end",
  "text-transform": "",
  "text-decoration": "",
  "font-style": "",
  "white-space": "whitespace",
  visibility: "",
  "object-fit": "object",
  cursor: "cursor",
  "pointer-events": "pointer-events",
  "user-select": "select",
  blur: "blur",
  "backdrop-blur": "backdrop-blur",
  transition: "transition",
  duration: "duration",
  ease: "ease",
  delay: "delay",
};

function sides(family: string, short: string): Record<string, string> {
  return {
    [family]: short,
    [`${family}-x`]: `${short}x`,
    [`${family}-y`]: `${short}y`,
    [`${family}-top`]: `${short}t`,
    [`${family}-right`]: `${short}r`,
    [`${family}-bottom`]: `${short}b`,
    [`${family}-left`]: `${short}l`,
    [`${family}-start`]: `${short}s`,
    [`${family}-end`]: `${short}e`,
  };
}

export interface ShortNamesOptions {
  /** Shorten recipe classes too: `df-components-button-solid` → `df-button-solid`. Default `true`. */
  readonly recipes?: boolean;
  /** Utility family → its short name, over {@link SHORT_FAMILY_NAMES} (`{ "padding-x": "px-inline" }`). */
  readonly rename?: Readonly<Record<string, string>>;
}

/**
 * Short class names: utilities `df-p-md`, `df-md-p-lg`, `df-hover-bg-accent-hover`, `df-rounded`
 * (a scale's `base` value drops its token), `df-flex`; recipes `df-button-solid`. Variables keep their
 * full names. Every other class keeps the built-in name.
 */
export function shortNames(options: ShortNamesOptions = {}): NamingOverrides {
  const families = { ...SHORT_FAMILY_NAMES, ...options.rename };
  const recipes = options.recipes ?? true;
  return {
    className(address, defaults) {
      if (address.kind === "utility" && address.utility) {
        const { family, token, state, breakpoint, container, size } = address.utility;
        const short = families[family] ?? family;
        // §32 — stacked: breakpoint then state (`df-md-hover-bg-accent`); a container size: `df-cq-card-md-…`.
        const condition = [breakpoint, state?.replace(/[^a-zA-Z0-9-]/g, "-"), container && `cq-${container}-${size}`];
        return [defaults.classToken, ...condition, short, token === "base" ? "" : token].filter(Boolean).join("-");
      }
      if (address.kind === "recipe" && recipes) {
        return [defaults.classToken, recipeGroupSegment(address.subsystem, address.group, address.variant), address.variant].filter(Boolean).join("-");
      }
      return defaults.name;
    },
  };
}
