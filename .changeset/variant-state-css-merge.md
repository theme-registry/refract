---
"@theme-registry/refract": patch
---

A variant's state entry now merges its `css` into the base recipe's matching state per property, like
the root `css`. A variant that changes one declaration of `hover` keeps the base hover's other
declarations instead of dropping them.
