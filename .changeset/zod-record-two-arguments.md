---
"@baldurpan/create-ai-workflow": patch
---

The error-envelope schema in `standards/architecture/api-design.md` now calls `z.record(z.string(), z.unknown())`; the single-argument `z.record(z.unknown())` it showed does not compile under Zod 4.
