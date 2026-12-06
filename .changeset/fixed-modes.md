---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-scss": patch
"@theme-registry/refract-styled-components": patch
"@theme-registry/refract-json": patch
---

A component item can fix modes for its own subtree: `header: { modes: { tone: "neutral", size: "sm" }, css: {…} }` gives the part what `data-tone="neutral" data-size="sm"` would, without that markup. CSS adds the part's class to each mode's variable blocks (dependents and breakpoint values included). styled-components writes the mode's variables first in the part's styles. JSON keeps `fixedModes` on the rule-set. SCSS has no token modes and ignores it. Non-theme modes only; the value must be known to the `modes` registry and used by some token.
