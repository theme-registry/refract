---
"@theme-registry/refract": patch
---

`forcedColors`: a focus fix now also sets `outline-offset` (the focus rule's own, else `0`), so a ring on a part
that also has an edge no longer inherits the edge's `-1px` and starts inside it. Clearer mode errors: an unknown
mode says a registry map lists every mode the theme uses; the one-mode-per-token error shows the split (a brand
on the palette steps, dark on the role tokens that point at them).
