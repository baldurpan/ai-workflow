---
"@baldurpan/create-ai-workflow": minor
---

In Claude Code, `/feature-plan` can now only write under `context/` and `/prototype` only under `prototypes/`: a hook the skill registers refuses any other file edit in the repository until another command is typed. It ships as `.claude/hooks/skill-write-guard.sh`; other hosts keep the rule as prose.
