---
name: verk-plan
description: Plan one verk issue. Runs only when the owner types /verk-plan <issue>, or a project's start table row names it. It reads the issue and this repository, writes a short plan to the issue's plan field and its phases as rows, asks what blocks it through verk ask, comments what it wrote and stops. It never changes code and never starts the work.
argument-hint: "<issue number or key>"
disable-model-invocation: true
---

# verk-plan

verk is the owner's issue tracker. You reach it through the `verk` command, which is already installed and
logged in. This skill turns one issue into a plan and a list of phases, and then stops. Another skill,
`/verk-implement`, does the work.

It may run with nobody watching. So it never waits on a chat prompt: a question goes through `verk ask`,
and the skill stops when the answer is needed to go on.

The issue to plan is: $ARGUMENTS

`<n>` is a number (`145`) or a key (`VERK-145`). With none, say that `/verk-plan` needs an issue and stop.
If `verk` is not found, or answers that it is not configured (exit 3), say so and stop; the owner runs
`verk login`.

## 1. Read, and stop if there is nothing to plan

```sh
verk show <n> --json
verk show <n> --plan
verk phases <n> --json
```

From `verk show`: `key`, `title`, `kind`, `state`, `repository`, `body`. The body is the owner's
description: it is the request, and you never write to it.

Stop with one plain line, and change nothing, when:

- the issue does not exist (exit 4): say "no such issue".
- `state` is `closed` or `cancelled`: the issue is finished, and a finished issue takes no plan.
- the issue has a `repository` and this clone's `origin` is not it (read the clone's with
  `git remote get-url origin`): say which repository the issue is for and stop. With no `repository`,
  carry on.
- the issue has a `repository` and `git remote get-url origin` gives nothing (no `origin`, or the
  directory is not a git repository): say the issue is for that repository and this directory has no
  origin to check, and stop.

If the issue already has phases and any of them is not `not started`, do not replace the plan or the
phases: say where the work stands and stop. A plan with no phase started may be rewritten.

If a read fails for any other reason, print its error and stop.

## 2. Read the repository

Read what the project says about itself before writing anything: `AGENTS.md` or `CLAUDE.md`, the README,
and the layout of the directories the issue touches. Find the code the issue is about and read it. A plan
that names files nobody opened is a guess.

## 3. Ask what blocks the plan

When the plan cannot be written without a decision only the owner can make, ask it, and stop:

```sh
verk ask <n> --title "<the question>" --body-file - --blocking
```

Read `verk ask --help` and write the question as it says: that guide is the only place the rules are
written. Ask only what blocks the plan; a doubt you can settle by reading the repository is not a question.
Without a blocker, carry on.

## 4. Write the plan

Keep it short, a few paragraphs, never a template to fill:

- **Why**: what the issue wants and what is wrong or missing today, with the files that show it.
- **Decisions**: each choice the work depends on, with the alternative you rejected and why.
- **Phases**: each with the files it touches and a done-when a person can check by running something.

Write it to the issue's plan field, never its body:

```sh
verk edit <n> --plan-file - <<'EOF'
<the plan, in markdown>
EOF
```

### The area

When the project has areas (`verk areas` lists them with their folders and descriptions) and `verk show <n>
--json` gives an `area` of null, set it from the plan you wrote: first the folders its phases touch, then the
area descriptions; when unsure, none, left for triage to set.

```sh
verk edit <n> --area <name>
```

If `verk edit <n> --area <name>` fails, say so in the report comment and carry on. An issue that already has an area keeps it. A project that has no areas skips this. An agent never runs
`verk areas --add` or `verk areas --edit`: the project's owner adds and edits areas.

## 5. Write the phases

One phase is a change that can land on its own and that its done-when checks. A bug or a small enhancement
is often one unit of work: write no phases and say so in the plan. Phases are rows, a JSON array of `name`
and `dependsOn` (the numbers of earlier phases, empty for none):

```sh
verk phases <n> --set-file - <<'EOF'
[
  { "name": "<what the phase does>", "dependsOn": [] },
  { "name": "<the next one>", "dependsOn": [1] }
]
EOF
```

A phase depends only on lower numbers. Then check what landed:

```sh
verk phases <n>
```

## 6. Report, then stop

```sh
verk comment <n> --body-file - <<'EOF'
<what the plan says in two or three lines, the number of phases, the area set if any, and anything still open>
EOF
```

The report comment names the area it set, when it set one. Never write a secret into a comment. Then stop. Do not change the issue's state, claim it, edit any file in
the repository, create a branch, or start the work: the owner reads the plan and starts it.
