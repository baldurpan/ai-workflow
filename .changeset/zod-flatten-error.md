---
"@baldurpan/create-ai-workflow": patch
---

The Zod examples in `standards/typescript/validation.md`, `security/validation.md`, `security/api-security.md` and `architecture/api-design.md` now call `z.flattenError(result.error)` instead of `result.error.flatten()`, which Zod 4 deprecates; the result has the same shape.
