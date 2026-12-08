---
"@baldurpan/create-ai-workflow": minor
---

A test written to pin a rule now counts only once it has been seen failing with the rule broken: the coder undoes the change, runs the test and records the failure, and the reviewer treats a test with no such record as a rule no test asserts.
