---
"@baldurpan/create-ai-workflow": minor
---

The text-debt pass (AIW-27) deletes rules from the installed prose where a file the agent already reads says them, where a shipped lint config or `tsconfig` enforces them, or where a run on the current model showed they are no longer needed: the always-loaded pair goes from 199 instructions to 182, and `update` removes `context/standards/docs/SPEC.md` and `PHP-SPEC.md`, the briefs the standards tree was built from, which nothing loads. Gate 1 now runs `create-ai-workflow check` at the version the install records, skipping it rather than running `@latest` when none is recorded, and `check` rejects a roadmap entry marked anything but `pending` or `active`.
