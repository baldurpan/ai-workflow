---
"@baldurpan/create-ai-workflow": patch
---

`/feature-close` under a tracker whose close is a command no longer contradicts itself: the rule now says what the steps already did — the command waits for the merge where a pull request carries the change, and runs once the change is committed otherwise — and the pull request body names the command to run on merge.
