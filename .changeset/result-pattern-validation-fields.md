---
"@baldurpan/create-ai-workflow": patch
---

The Result Pattern example in `standards/typescript/error-handling.md` now passes `ValidationError` the field errors its constructor requires (`z.flattenError(result.error).fieldErrors`), so it compiles beside the same file's error classes instead of failing with "Expected 2 arguments".
