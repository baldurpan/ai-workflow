---
"@baldurpan/create-ai-workflow": patch
---

The custom error classes in `standards/typescript/error-handling.md` now declare `statusCode` and `fields` as plain class fields instead of constructor parameter properties, so the example compiles under the bundled `tsconfig.json`, whose `erasableSyntaxOnly` rejects parameter properties.
