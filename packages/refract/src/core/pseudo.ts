/**
 * Pseudo-element vocabulary for `pseudo` blocks on component recipe items and globals elements.
 *
 * Its own module (plain literals, no calls) so core's normalizer can import the names it checks
 * without pulling the state-selector table of `states.ts` into the runtime bundle.
 */

/**
 * Pseudo-element name → its selector(s). A recipe / globals element `pseudo` block is keyed by these
 * Refract names, never CSS. A vendor family maps to several selectors, which adapters write as
 * **separate rules**: a browser drops a whole rule if any selector in its group is unknown to it, so
 * `.x::-webkit-slider-thumb, .x::-moz-range-thumb { … }` would work nowhere.
 */
export const PSEUDO_SELECTORS: Readonly<Record<string, readonly string[]>> = {
  before: ["::before"],
  after: ["::after"],
  placeholder: ["::placeholder"],
  selection: ["::selection"],
  marker: ["::marker"],
  "first-line": ["::first-line"],
  "first-letter": ["::first-letter"],
  backdrop: ["::backdrop"],
  "file-selector-button": ["::file-selector-button"],
  "range-thumb": ["::-webkit-slider-thumb", "::-moz-range-thumb"],
  "range-track": ["::-webkit-slider-runnable-track", "::-moz-range-track"],
};

/** Every valid pseudo-element name — the adapters' `allowedPseudos`, which core validates `pseudo` blocks against. */
export const KNOWN_PSEUDOS: ReadonlyArray<string> = Object.keys(PSEUDO_SELECTORS);

/** Pseudo-elements the browser draws only when `content` is set; their block's base style must set it. */
export const PSEUDOS_WITH_CONTENT: ReadonlyArray<string> = ["before", "after"];
