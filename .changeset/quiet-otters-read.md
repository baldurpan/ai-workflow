---
"@baldurpan/create-ai-workflow": patch
---

`release-init` now finds pnpm workspace packages listed in `pnpm-workspace.yaml`. Without `origin/HEAD`, it now takes `origin`'s `main` or `master` as the base branch instead of the branch you are on, and warns that the value is a guess.
