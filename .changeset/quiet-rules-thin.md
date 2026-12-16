---
"@baldurpan/create-ai-workflow": minor
---

The text-debt pass (AIW-27) deletes rules from the installed prose where a file the agent already reads says them, or where a run on the current model showed they are no longer needed. That takes the always-loaded pair from 199 instructions to 182, and every command's own files lose between 1 and 24. Gate 1 now runs `create-ai-workflow check` at the version the install records, and `check` rejects a roadmap entry marked anything but `pending` or `active`.
