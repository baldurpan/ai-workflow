---
"@baldurpan/create-ai-workflow": minor
---

`/feature-close`, `/orchestrate` and `/onboard` read less on every run: `--release`, `--dropped`, the push, the owner checks, and `--pr` now sit in files beside the skill and are read only where they apply, and `/onboard`'s steps 2 to 5 and 7 to 9 each sit in a file read when that step is reached. Nothing about what any command does has changed.
