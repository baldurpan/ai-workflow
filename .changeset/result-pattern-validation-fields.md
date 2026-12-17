---
"@baldurpan/create-ai-workflow": patch
---

The Result Pattern example in `standards/typescript/error-handling.md` now passes `ValidationError` the field errors its constructor requires, so it compiles beside the same file's error classes instead of failing with "Expected 2 arguments", and keeps zod's top-level errors as the message rather than replacing them with a generic one.
