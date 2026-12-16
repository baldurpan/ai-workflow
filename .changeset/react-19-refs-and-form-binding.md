---
"@baldurpan/create-ai-workflow": minor
---

The React standards catch up with React 19 and the form libraries they recommend: `component-design.md` takes `ref` as a prop on React 19 and keeps `forwardRef` only for React 18, and `forms.md` drops *Prefer controlled inputs*, which contradicted its own React Hook Form example, for letting the form library own each field's state the way that library binds it.
