---
"@baldurpan/create-ai-workflow": minor
---

New `/vision` command: it interviews you one question at a time and writes `context/vision.md`, covering what the project is, who it is for, what it is not, and concrete things you like and dislike. Each entry is marked `settled` or `exploring`, and `check` reports an entry without exactly one marker. A context that did not write the file then states the goals back so you can correct it. The file is optional: no stub is installed, and `update` never asks for one.
