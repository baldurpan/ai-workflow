---
"@baldurpan/create-ai-workflow": minor
---

A comment an agent adds must now carry an `http(s)://` URL, or it does not exist: Gate 2 opens with a new tool-owned `context/comment-check.sh`, which reports each comment the change added without one, reading only added lines in files the project owns, so existing comments and the tool's own files are never flagged; documentation comments (`/** … */`, `///`) pass.
