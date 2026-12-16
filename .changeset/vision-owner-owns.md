---
"@baldurpan/create-ai-workflow": minor
---

New `/vision` command: it interviews you one question at a time and writes `context/vision.md`, covering what the project is, who it is for, what it is not, and concrete things you like and dislike. Each entry is marked `settled` or `exploring`, and `check` reports an entry without exactly one marker. A context that did not write the file then states the goals back so you can correct it. Where the file exists, `/feature-plan` puts its settled entries in the planner's brief. A decision that would contradict one goes to the plan's open questions for you to decide, and the plan reviewer checks for these conflicts. The file is optional: no stub is installed, and `update` never asks for one.
