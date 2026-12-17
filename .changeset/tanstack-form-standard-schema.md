---
"@baldurpan/create-ai-workflow": patch
---

The TanStack Form example in `standards/react/forms.md` now passes the Zod schema straight to `validators.onChange` and renders each error's `message`, as TanStack Form v1 does; the `@tanstack/zod-form-adapter` import and `validatorAdapter` option it showed no longer exist, so an agent copying the old example wrote code that did not compile.
