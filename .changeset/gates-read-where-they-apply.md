---
"@baldurpan/create-ai-workflow": minor
---

How the gates run, and what happens to a defect they find, move out of `context/workflow.md` into a new `context/gates.md`, which only `/feature-implement`, `/orchestrate`, `/release` and `/feature-close` read. The other six commands start from 199 instructions instead of 274; `update` installs the new file and replaces `workflow.md` as usual.
