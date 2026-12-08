---
"@baldurpan/create-ai-workflow": minor
---

Gate 1 now leaves a record in the commit that carries the work: one `Gate-1:` line per `verify.md` section with its exit code, and a `Gate-1-Tree:` line naming the tree the commit held when it was made, so a later rewrite shows. `/feature-close` and `/orchestrate --pr` check every commit on the branch for a passing record before they push, and stop on a missing, failing or rewritten one.
