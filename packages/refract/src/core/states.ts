/**
 * Recipe state vocabulary for the CSS-family adapters (CSS, SCSS, styled-components).
 *
 * A state name is one of two forms, and nothing else (an unknown name fails the build, so a typo
 * never becomes a silent selector):
 *  - a CSS state from this list → its pseudo-class (`hover` → `:hover`; `disabled` → `:is(:disabled, [disabled])`);
 *  - `aria-<name>` from {@link ARIA_STATES} → `[aria-<name>="true"]`;
 *  - `aria-<name>=<value>` from {@link ARIA_VALUES} → `[aria-<name>="<value>"]` — the ARIA token values
 *    (`aria-current=page`, `aria-sort=ascending`, `aria-checked=mixed`, `aria-expanded=false`).
 * `pressed` (0.1.x) is an alias of `aria-pressed`.
 *
 * A `pseudo` block on a recipe item / globals element styles one of its pseudo-elements
 * ({@link PSEUDO_SELECTORS}); its overrides carry `pseudo`, appended last in the selector.
 *
 * A recipe state entry can also carry `has: "<state>"` — a condition on what the element CONTAINS,
 * not a state of its own: `:has(<that state's selector>)`. {@link conditionSuffix} composes both.
 *
 * Key order is the canonical cascade order (later wins by source order): link → visited → hover →
 * focus … → disabled. Adapters sort overrides with {@link orderStateOverrides}.
 */

import { PSEUDO_SELECTORS } from "./pseudo";
import { modeValues, splitMode, type ModeCondition } from "./modes";

export { PSEUDO_SELECTORS, KNOWN_PSEUDOS, PSEUDOS_WITH_CONTENT } from "./pseudo";

/** The WAI-ARIA states (plus the boolean `aria-readonly` / `aria-required`) usable as a recipe state. */
export const ARIA_STATES = [
  "aria-selected",
  "aria-expanded",
  "aria-invalid",
  "aria-checked",
  "aria-current",
  "aria-busy",
  "aria-hidden",
  "aria-readonly",
  "aria-required",
  "aria-disabled",
  "aria-pressed",
] as const;

const aria = (name: string, value = "true"): string => `[${name}="${value}"]`;

const BOOLEAN = ["true", "false"] as const;

/**
 * The token values each ARIA state / property takes (WAI-ARIA 1.2), usable as `aria-<name>=<value>`.
 * `aria-sort` has no boolean form, so it is only usable with a value.
 */
export const ARIA_VALUES: Readonly<Record<string, readonly string[]>> = {
  "aria-selected": BOOLEAN,
  "aria-expanded": BOOLEAN,
  "aria-invalid": [...BOOLEAN, "grammar", "spelling"],
  "aria-checked": [...BOOLEAN, "mixed"],
  "aria-current": [...BOOLEAN, "page", "step", "location", "date", "time"],
  "aria-sort": ["ascending", "descending", "other", "none"],
  "aria-busy": BOOLEAN,
  "aria-hidden": BOOLEAN,
  "aria-readonly": BOOLEAN,
  "aria-required": BOOLEAN,
  "aria-disabled": BOOLEAN,
  "aria-pressed": [...BOOLEAN, "mixed"],
};

/** The bare `aria-<name>` entry (when it has one) followed by its `aria-<name>=<value>` entries. */
const ariaEntries = (name: string): Array<[string, string]> => [
  ...((ARIA_STATES as readonly string[]).includes(name) ? [[name, aria(name)] as [string, string]] : []),
  ...ARIA_VALUES[name].map(value => [`${name}=${value}`, aria(name, value)] as [string, string]),
];

/** State name → selector suffix, in canonical order (each ARIA name keeps its slot; its values follow it). */
export const STATE_SELECTORS: Readonly<Record<string, string>> = {
  // §40 — the element's text direction (inherited from any ancestor's `dir` or the page), first so an
  // interaction state written after it wins.
  rtl: ":dir(rtl)",
  ltr: ":dir(ltr)",
  link: ":link",
  visited: ":visited",
  hover: ":hover",
  focus: ":focus",
  "focus-visible": ":focus-visible",
  "focus-within": ":focus-within",
  active: ":active",
  checked: ":checked",
  indeterminate: ":indeterminate",
  // §32 — a `<details>` / `<dialog>` that is open.
  open: "[open]",
  ...Object.fromEntries(ariaEntries("aria-selected")),
  ...Object.fromEntries(ariaEntries("aria-expanded")),
  ...Object.fromEntries(ariaEntries("aria-sort")),
  "placeholder-shown": ":placeholder-shown",
  ...Object.fromEntries(ariaEntries("aria-invalid")),
  ...Object.fromEntries(ariaEntries("aria-checked")),
  ...Object.fromEntries(ariaEntries("aria-current")),
  ...Object.fromEntries(ariaEntries("aria-busy")),
  ...Object.fromEntries(ariaEntries("aria-hidden")),
  "read-only": ":read-only",
  ...Object.fromEntries(ariaEntries("aria-readonly")),
  ...Object.fromEntries(ariaEntries("aria-required")),
  ...Object.fromEntries(ariaEntries("aria-disabled")),
  // `:disabled` also matches a control disabled by a `<fieldset disabled>` ancestor; `[disabled]` keeps
  // a non-form element carrying the attribute.
  disabled: ":is(:disabled, [disabled])",
  pressed: aria("aria-pressed"),
  ...Object.fromEntries(ariaEntries("aria-pressed")),
  // §32 — the placeholder text of an input (a pseudo-element, so it ends the selector and takes no `has`).
  placeholder: "::placeholder",
};

/**
 * §32 — a state set by script through a data attribute: `data-<name>` → `[data-<name>]`,
 * `data-<name>=<value>` → `[data-<name>="<value>"]`. Lowercase name; the value letters, digits, `-` and `_`.
 */
const DATA_STATE = /^data-([a-z][a-z0-9-]*)(?:=([A-Za-z0-9_-]+))?$/;

/** The `allowedStates` entry that stands for every `data-<name>` / `data-<name>=<value>` state. */
export const DATA_STATES = "data-*";

/** A state's selector suffix (`hover` → `:hover`, `data-state=open` → `[data-state="open"]`), or `undefined`. */
export const stateSelector = (name: string): string | undefined => {
  const own = STATE_SELECTORS[name];
  if (own !== undefined) return own;
  const data = DATA_STATE.exec(name);
  return data ? (data[2] === undefined ? `[data-${data[1]}]` : `[data-${data[1]}="${data[2]}"]`) : undefined;
};

/** Every valid state name — the adapters' `allowedStates`, which core validates `state` / `has` against.
 *  {@link DATA_STATES} admits every `data-<name>(=<value>)` state (see {@link isAllowedState}). */
export const KNOWN_STATES: ReadonlyArray<string> = [...Object.keys(STATE_SELECTORS), DATA_STATES];

/** Whether an adapter's `allowedStates` admits a state name (a `data-*` entry admits every data state). */
export const isAllowedState = (name: string, allowed: ReadonlyArray<string> | ReadonlySet<string>): boolean => {
  const has = (n: string): boolean => (Array.isArray(allowed) ? (allowed as readonly string[]).includes(n) : (allowed as ReadonlySet<string>).has(n));
  return has(name) || (DATA_STATE.test(name) && has(DATA_STATES));
};


const ORDER: Record<string, number> = Object.fromEntries(KNOWN_STATES.map((name, i) => [name, i]));
const LAST = Number.MAX_SAFE_INTEGER;
/** A state's place in the canonical order; data states share the `data-*` slot (last). */
const orderOf = (name: string): number => ORDER[name] ?? (DATA_STATE.test(name) ? ORDER[DATA_STATES] : LAST);

/** The condition part of a state override — what {@link conditionSuffix} reads. `pseudo` names the
 *  pseudo-element the rule styles (from a `pseudo` block); the mode / state / `has` describe the element. */
export type StateCondition = {
  state?: string;
  has?: string;
  pseudo?: string;
  within?: string;
  mode?: ModeCondition;
  /** §32, utilities: a mode around the element, a media condition, a marked parent / sibling. */
  around?: string;
  env?: string;
  marker?: "group" | "peer";
};

/**
 * Adapter options for mode selectors. `modePrefix` is the optional attribute prefix (`"df"` →
 * `data-df-size`, and `data-df-theme` for the theme mode), set per adapter — give every adapter the same one.
 */
export type ModeSelectorOptions = { modePrefix?: string };

/** The attribute a mode is set with: `data-<mode>`, or `data-<prefix>-<mode>`. */
export const modeAttribute = (mode: string, options?: ModeSelectorOptions): string =>
  `data-${options?.modePrefix ? `${options.modePrefix}-` : ""}${mode}`;

/** One mode value as an attribute selector: `"size.sm"` → `[data-size="sm"]`, `"dark"` → `[data-theme="dark"]`. */
export const modeSelector = (written: string, options?: ModeSelectorOptions): string => {
  const { mode, value } = splitMode(written);
  return `[${modeAttribute(mode, options)}="${value}"]`;
};

/**
 * The element-condition part of a suffix (ADR 0002: one piece per condition): its mode(s) — a
 * combination in its sorted order — then its own state, then its `has`. `""` when none; `undefined` on
 * an unknown name.
 */
const elementSuffix = (condition: StateCondition, options?: ModeSelectorOptions): string | undefined => {
  let suffix = condition.mode === undefined ? "" : modeValues(condition.mode).map(m => modeSelector(m, options)).join("");
  if (condition.state !== undefined) {
    const own = stateSelector(condition.state);
    if (!own) return undefined;
    suffix += own;
  }
  if (condition.has !== undefined) {
    const inner = stateSelector(condition.has);
    if (!inner) return undefined;
    suffix += `:has(${inner})`;
  }
  return suffix;
};

/**
 * The selector suffixes for an override: its own state, then its `has` condition, then its
 * pseudo-element — **one suffix per pseudo-element selector**, so a vendor family (`range-thumb`)
 * yields two, each written as its own rule. Without `pseudo`, a single suffix.
 * `{ state: "disabled", pseudo: "placeholder" }` → `[":is(:disabled, [disabled])::placeholder"]`.
 * `undefined` when a name is unknown or the override has no condition at all.
 */
export const conditionSuffixes = (condition: StateCondition, options?: ModeSelectorOptions): string[] | undefined => {
  const element = elementSuffix(condition, options);
  if (element === undefined) return undefined;
  if (condition.pseudo === undefined) return element ? [element] : undefined;
  const pseudo = PSEUDO_SELECTORS[condition.pseudo];
  if (!pseudo) return undefined;
  return pseudo.map(p => `${element}${p}`);
};

/** The pseudo-element selectors to append after the element's own selector (`[""]` without `pseudo`).
 *  For a `within` rule, whose condition belongs to a sibling: `.root:hover .x::before`. */
export const pseudoSuffixes = (pseudo: string | undefined): string[] | undefined =>
  pseudo === undefined ? [""] : (PSEUDO_SELECTORS[pseudo] as string[] | undefined);

/**
 * The selector suffix for a state override: its own state, then its `has` condition, then its
 * pseudo-element. `{ state: "hover" }` → `:hover`; `{ has: "checked" }` → `:has(:checked)`;
 * `{ state: "hover", has: "aria-invalid" }` → `:hover:has([aria-invalid="true"])`.
 * `undefined` when a name is unknown (core has already rejected it for the CSS-family adapters).
 * For a vendor pseudo-element family this is only the first selector — use {@link conditionSuffixes}.
 */
export const conditionSuffix = (condition: StateCondition, options?: ModeSelectorOptions): string | undefined =>
  conditionSuffixes(condition, options)?.[0];

/** The mode / state / `has` part of a suffix alone (no pseudo-element) — the condition a `within` puts on
 *  its sibling (`.root[data-size="sm"]:hover .part`). */
export const elementConditionSuffix = (condition: StateCondition, options?: ModeSelectorOptions): string | undefined =>
  elementSuffix(condition, options) || undefined;

/** True for an override conditioned on a mode, a state, a `has`, a pseudo-element or a `within` sibling
 *  (the selector-built rules, not base / plain responsive). A pseudo or mode entry with a breakpoint is
 *  one of these, wrapped in `@media`. */
export const isStateCondition = (condition: StateCondition): boolean =>
  condition.mode !== undefined ||
  condition.state !== undefined ||
  condition.has !== undefined ||
  condition.pseudo !== undefined ||
  condition.within !== undefined ||
  condition.around !== undefined ||
  condition.env !== undefined ||
  condition.marker !== undefined;

/**
 * Sort state overrides into canonical cascade order (ADR 0002). Per pseudo-element (the element itself
 * first): entries with no condition of their own, then mode rules, then state rules, then mode + state
 * rules. Within the state slots, a `has` entry sorts right after its state's own entry (`checked`, then
 * `has: "checked"`), and a `state` + `has` entry right after that state; a single mode before a
 * combination. At equal condition, breakpoint-less before breakpointed, then authored order.
 */
export const orderStateOverrides = <T extends StateCondition & { breakpoint?: unknown }>(overrides: T[]): T[] => {
  // Pseudo-element rules come after the element's own state rules, one pseudo-element at a time in
  // first-appearance order (rank 0 = the element itself, unchanged order for themes without `pseudo`).
  const rank = new Map<string, number>();
  for (const o of overrides) if (o.pseudo !== undefined && !rank.has(o.pseudo)) rank.set(o.pseudo, rank.size + 1);
  return overrides
    .map((override, index) => ({ override, index }))
    .sort((a, b) => {
      const ka = sortKey(a.override, rank);
      const kb = sortKey(b.override, rank);
      for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
      const bpA = a.override.breakpoint ? 1 : 0;
      const bpB = b.override.breakpoint ? 1 : 0;
      if (bpA !== bpB) return bpA - bpB;
      return a.index - b.index;
    })
    .map(({ override }) => override);
};

const sortKey = (o: StateCondition, rank: ReadonlyMap<string, number>): number[] => {
  const stateless = o.state === undefined && o.has === undefined;
  return [
    o.pseudo === undefined ? 0 : (rank.get(o.pseudo) as number),
    // ADR 0002 slots: no condition of its own (a pseudo-element's base style, a part following its
    // root's variant) → mode → state → mode + state → a media condition (`motion-reduce`, §33) last.
    o.env !== undefined ? 4 : (o.mode === undefined ? 0 : 1) + (stateless ? 0 : 2),
    stateless ? -1 : orderOf((o.state ?? o.has) as string),
    o.state === undefined ? 1 : 0,
    o.has === undefined ? -1 : orderOf(o.has),
    typeof o.mode === "object" ? 1 : 0,
  ];
};
