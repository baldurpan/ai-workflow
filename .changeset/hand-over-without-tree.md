---
"@baldurpan/create-ai-workflow": patch
---

Where you commit the work yourself, Gate 1's record is now handed over without its `Gate-1-Tree:` line, so the agent no longer has to stage your change to take a tree hash; the push check already accepts a commit with no tree line.
