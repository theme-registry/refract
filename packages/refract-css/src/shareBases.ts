/**
 * §32 — `shareVariantBase`: recipe variants that repeat their base (`button-solid`, `-soft`, `-ghost`, each
 * with the same 22 declarations) write what they share once, under a selector list, and only the
 * differences per variant:
 *
 *   .df-button-solid, .df-button-soft, .df-button-ghost { display: inline-flex; … }
 *   .df-button-solid { background: …; }
 *
 * Only a run of base rules written one after another (no rule between them) shares, so nothing moves past
 * another rule: the shared block stands where the run began, and each variant's rule keeps its place. A
 * declaration is shared when every rule of the window has it with the same value, and no rule of the window
 * keeps a related property of its own (`padding` beside a shared `padding-inline`: order inside one rule
 * decides between them, so both stay put). Same class names, layer and specificity.
 */
import type { CssDeclaration, CssNode, CssRuleNode } from "./nodes";

/** A window shares only when it saves at least this many declarations per rule. */
const MIN_SHARED = 3;

/** Properties that set each other (a shorthand and its longhands) share a family. */
const familyOf = (property: string): string => {
  if (property.startsWith("--")) return property;
  if (/^(inset|top|right|bottom|left)(-|$)/.test(property)) return "inset";
  if (/^(gap|row-gap|column-gap)$/.test(property)) return "gap";
  if (/^(place|align|justify)-/.test(property)) return "place";
  return property.split("-")[0];
};

const keyOf = (d: CssDeclaration): string => `${d.property}\u0000${d.value}`;

/** The declarations every rule has alike, minus those a rule's own declarations relate to. */
const sharedOf = (rules: readonly CssRuleNode[]): CssDeclaration[] => {
  const [first, ...rest] = rules;
  const common = first.declarations.filter(d => rest.every(r => r.declarations.some(o => keyOf(o) === keyOf(d))));
  // A family a rule keeps a declaration of (outside the common set) can't move part of itself.
  const kept = new Set<string>();
  for (;;) {
    const commonKeys = new Set(common.filter(d => !kept.has(familyOf(d.property))).map(keyOf));
    let grew = false;
    for (const rule of rules) {
      for (const d of rule.declarations) {
        const family = familyOf(d.property);
        if (!commonKeys.has(keyOf(d)) && !kept.has(family)) {
          kept.add(family);
          grew = true;
        }
      }
    }
    if (!grew) return common.filter(d => !kept.has(familyOf(d.property)));
  }
};

/**
 * Rewrite a rule list: each run of base rules of one recipe group (`groupOf(selector)` defined and equal,
 * no `@media`, consecutive) shares its common declarations, greedily from the start of the run.
 */
export const shareVariantBases = (nodes: readonly CssNode[], groupOf: (selector: string) => string | undefined): CssNode[] => {
  const out: CssNode[] = [];
  const isBase = (n: CssNode): n is CssRuleNode => n.kind === "rule" && !n.media && groupOf(n.selector) !== undefined;
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    if (!isBase(node)) {
      out.push(node);
      i++;
      continue;
    }
    // The run: consecutive base rules of the same group.
    const group = groupOf(node.selector);
    let end = i + 1;
    while (end < nodes.length && isBase(nodes[end]) && groupOf((nodes[end] as CssRuleNode).selector) === group) end++;
    const run = nodes.slice(i, end) as CssRuleNode[];
    for (let start = 0; start < run.length; ) {
      // Grow the window while it still shares enough.
      let stop = start + 1;
      let shared: CssDeclaration[] = [];
      while (stop < run.length) {
        const next = sharedOf(run.slice(start, stop + 1));
        if (next.length < MIN_SHARED) break;
        shared = next;
        stop++;
      }
      const window = run.slice(start, stop);
      if (window.length < 2) {
        out.push(window[0]);
        start = stop;
        continue;
      }
      const keys = new Set(shared.map(keyOf));
      out.push({ kind: "rule", selector: window.map(r => r.selector).join(", "), declarations: shared });
      for (const rule of window) {
        const own = rule.declarations.filter(d => !keys.has(keyOf(d)));
        if (own.length) out.push({ ...rule, declarations: own });
      }
      start = stop;
    }
    i = end;
  }
  return out;
};
