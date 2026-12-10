---
"@theme-registry/refract": patch
"@theme-registry/refract-css": patch
"@theme-registry/refract-json": patch
---

Utility `states` take mode values (`dark`, `tone.danger`), `print`, `motion-reduce`, `motion-safe`, and `group-<state>` / `peer-<state>`; `stack: true` adds breakpoint × state classes and `containers` a class per container size. A `families` map entry narrows `states` and switches `breakpoints` / `containers` per family. JSON carries each class's mode, media, marker and container.
