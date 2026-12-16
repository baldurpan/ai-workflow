---
"@baldurpan/create-ai-workflow": minor
---

`check --gate-record <base>` verifies Gate 1's record on every commit the push would publish, and `context/gates.md` now has `/feature-close` and `/orchestrate --pr` run it before they push instead of reading `git log` by hand; run `update` to take the new `gates.md`.
