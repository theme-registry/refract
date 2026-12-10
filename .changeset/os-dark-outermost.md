---
"@theme-registry/refract-css": patch
---

With `modes.nesting`, the theme on the root (the OS preference, or `data-theme` on `<html>`) is around every mode whatever the declared order: a mode listed before `theme` and set on a wrapper now turns dark on a dark OS.
