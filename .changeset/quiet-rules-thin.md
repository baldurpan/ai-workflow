---
"@baldurpan/create-ai-workflow": minor
---

The text-debt pass (AIW-27) deletes rules from the installed prose where another file an agent reads already says them, or where a run on the current model showed they are no longer needed: `workflow.md` loses 17 instructions, and the always-loaded pair is down from 199 to 182. Gate 1 now runs `create-ai-workflow check` at the version the install records, and `check` rejects a roadmap entry marked anything but `pending` or `active`.
