/**
 * §33 — `minify`: the CSS without the whitespace and comments a browser doesn't need. Values are never
 * rewritten (no `0.12` → `.12`, no colour shortening, commas kept as written): only whitespace that
 * separates nothing goes, and a run of whitespace elsewhere becomes one space. Strings are copied verbatim;
 * `/*!` comments (licences, banners) stay.
 */

const isSpace = (c: string | undefined): boolean => c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\f";

/** Whitespace before these, and after these (`:` too: a selector never has a space after one), separates nothing. */
const TIGHT_BEFORE = new Set(["{", "}", ";", ""]);
const TIGHT_AFTER = new Set(["{", "}", ";", ":", ""]);

export const minifyCss = (css: string): string => {
  let out = "";
  let i = 0;
  let pendingSpace = false;
  const flushSpace = (next: string): void => {
    if (pendingSpace && !TIGHT_AFTER.has(out.slice(-1)) && !TIGHT_BEFORE.has(next)) out += " ";
    pendingSpace = false;
  };
  while (i < css.length) {
    const c = css[i];
    // Comments: dropped, except `/*!`.
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      const stop = end === -1 ? css.length : end + 2;
      if (css[i + 2] === "!") {
        flushSpace("/");
        out += css.slice(i, stop);
      }
      i = stop;
      continue;
    }
    // Strings: verbatim.
    if (c === '"' || c === "'") {
      flushSpace(c);
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      out += css.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (isSpace(c)) {
      pendingSpace = true;
      i++;
      continue;
    }
    // The last declaration's `;` before `}` (not an at-rule statement's, such as `@layer a;`).
    if (c === "}" && out.endsWith(";")) {
      const start = Math.max(out.lastIndexOf("{", out.length - 2), out.lastIndexOf(";", out.length - 2), out.lastIndexOf("}", out.length - 2)) + 1;
      if (!out.slice(start).startsWith("@")) out = out.slice(0, -1);
    }
    flushSpace(c);
    out += c;
    i++;
  }
  return out;
};
