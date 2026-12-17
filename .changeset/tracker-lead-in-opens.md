---
"@baldurpan/create-ai-workflow": patch
---

`check` now reads `context/tracking.md` as the tracker answer whenever its bold lead-in opens with *In an issue tracker*, such as `**In an issue tracker — verk, project x.**`, instead of failing every change with "context/roadmap.md missing". When it does fault a missing roadmap, the error says which answer it read.
