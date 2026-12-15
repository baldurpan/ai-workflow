---
"@baldurpan/create-ai-workflow": minor
---

`/feature-close`, `/orchestrate` and `/onboard` read less on every run: `--release`, `--dropped`, the push, the owner checks, `--pr` and each of `/onboard`'s steps 2 to 9 now sit in files beside the skill and are read only where they apply, so a re-run of `/onboard` opens only the steps with something to fill. Nothing about what any command does has changed.
