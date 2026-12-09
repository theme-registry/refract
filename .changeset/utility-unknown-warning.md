---
"@theme-registry/refract": patch
---

A build's `content` scan now warns about names that look like utility classes but aren't any
(`REFRACT_W_UTILITY_UNKNOWN`, one warning per file): a typo such as `df-p-smm`, or a token the theme
doesn't have. Variables, mode attributes and keyframe names don't count; nothing is reported when the
utility classes share no prefix.
