---
"@baldurpan/create-ai-workflow": minor
---

`/feature-plan` now requires phase 1 of a plan to be a thin slice through every layer the feature touches, exercisable end to end, with later phases widening it. It checks the drafted phases before writing the plan and redrafts a split by layer; a phase that has to be one layer says why in a *One layer:* clause, and the report gives the check's result.
