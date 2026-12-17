# @baldurpan/create-ai-workflow

## 0.36.1

### Patch Changes

- 047e7ed: `check` now reads `context/tracking.md` as the tracker answer whenever its bold lead-in opens with *In an issue tracker*, such as `**In an issue tracker — verk, project x.**`, even when it wraps onto the next line, instead of failing every change with "context/roadmap.md missing". When it does fault a missing roadmap, the error says which answer it read.

## 0.36.0

### Minor Changes

- 48ae94e: A comment an agent adds must now carry an `http(s)://` URL, or it does not exist: Gate 2 opens with a new tool-owned `context/comment-check.sh`, which reports each comment the change added without one, reading only added lines in files the project owns, so existing comments and the tool's own files are never flagged; documentation comments (`/** … */`, `///`) pass.
- d7b96e0: `check --gate-record <base>` verifies Gate 1's record on every commit the push would publish, and `context/gates.md` now has `/feature-close` and `/orchestrate --pr` run it before they push instead of reading `git log` by hand; run `update` to take the new `gates.md`.
- 4b915c9: `/prototype` now renders every screen at three widths, gets a critique from a subagent that sees only the screenshots and the project's references, and fixes what it finds over at least two rounds before handing over, reporting what that review changed. A new screen starts as three different directions for you to pick from, and the command reads the project's reference screenshots first.
- 3bad4b7: The coder no longer works around a cause it cannot fix inside its task: it stops and names the proper fix, and a workaround lands only with the owner's sign-off, which the reviewer now checks for. The shipped standards drop every rule about a change's size in favour of one concern per change, and replacing an API migrates its callers and deletes the old one in the same change.
- d9bf27b: The text-debt pass (AIW-27) deletes rules from the installed prose where a file the agent already reads says them, where a shipped lint config or `tsconfig` enforces them, or where a run on the current model showed they are no longer needed: the always-loaded pair goes from 199 instructions to 182, and `update` removes `context/standards/docs/SPEC.md` and `PHP-SPEC.md`, the briefs the standards tree was built from, which nothing loads. Gate 1 now runs `create-ai-workflow check` at the version the install records, skipping it rather than running `@latest` when none is recorded, and `check` rejects a roadmap entry marked anything but `pending` or `active`.
- 01b89fc: The React standards catch up with React 19 and the form libraries they recommend: `component-design.md` takes `ref` as a prop on React 19 and keeps `forwardRef` only for React 18, and `forms.md` drops *Prefer controlled inputs*, which contradicted its own React Hook Form example, for letting the form library own each field's state the way that library binds it.
- 596ee1e: `/feature-close` now proposes a check before a rule for a mistake that kept recurring: an API or type change, a lint rule, or a test or `verify.md` command, filed as an issue where the project files bugs. A line of prose for `stack.md` or a standard comes last, and only with the reason none of those could catch it. A review thread fixed under `/orchestrate --pr` now counts as a recurrence too.
- 3440c17: New optional `/vision` command: it interviews you and writes `context/vision.md`, what the project is, who it is for, what it is not, and what you like and dislike, with each entry marked `settled` or `exploring`, which `check` enforces. `/feature-plan`, its plan review and `/roadmap` now flag anything that contradicts a settled entry and leave the decision to you, and `/prototype` reads your likes and dislikes.

### Patch Changes

- 04a5af3: The shipped `standards/examples/good/` files no longer carry the explanatory `//` comments that Gate 2's comment check reports, so a coder who copies one is not copying what the check refuses; the `bad/` examples keep their `// ✗` annotations.
- 6091a70: Where you commit the work yourself, Gate 1's record is now handed over without its `Gate-1-Tree:` line, so the agent no longer has to stage your change to take a tree hash; the push check already accepts a commit with no tree line.
- e4eff96: The custom error classes in `standards/typescript/error-handling.md` now declare `statusCode` and `fields` as plain class fields instead of constructor parameter properties, so the example compiles under the bundled `tsconfig.json`, whose `erasableSyntaxOnly` rejects parameter properties.
- 71b0d61: `/onboard`'s release sweep now states *this path's own version moved* at the step a later line points back to, and `gates.notes.md` names which parts of the gate contract three other files restate and why that is safe, instead of claiming it is restated nowhere.
- c17dd9c: The Result Pattern example in `standards/typescript/error-handling.md` now passes `ValidationError` the field errors its constructor requires, so it compiles beside the same file's error classes instead of failing with "Expected 2 arguments", and keeps zod's top-level errors as the message rather than replacing them with a generic one.
- 381285f: The TanStack Form example in `standards/react/forms.md` now passes the Zod schema straight to `validators.onChange` and renders each error's `message`, as TanStack Form v1 does; the `@tanstack/zod-form-adapter` import and `validatorAdapter` option it showed no longer exist, so an agent copying the old example wrote code that did not compile.
- 9c934c5: The Zod examples in `standards/typescript/validation.md`, `security/validation.md`, `security/api-security.md` and `architecture/api-design.md` now call `z.flattenError(result.error)` instead of `result.error.flatten()`, which Zod 4 deprecates; the result has the same shape.
- effa797: The error-envelope schema in `standards/architecture/api-design.md` now calls `z.record(z.string(), z.unknown())`; the single-argument `z.record(z.unknown())` it showed does not compile under Zod 4.

## 0.35.0

### Minor Changes

- b31d26b: How the gates run, and what happens to a defect they find, move out of `context/workflow.md` into a new `context/gates.md`, which only `/feature-implement`, `/orchestrate`, `/release` and `/feature-close` read. The other six commands start from 199 instructions instead of 274; `update` installs the new file and replaces `workflow.md` as usual.
- b550715: `/feature-plan` now researches in two steps: it writes neutral questions about the codebase from the entry, a fresh subagent that never sees the entry answers them with cited facts, and the planner drafts from the entry plus those facts.
- e3121f9: `/feature-close` now runs the open-question checks an agent can answer itself (layout through browser emulation, keyboard, contrast, the accessibility tree, rendered PDFs, wording, evals) before asking, and files what still needs a person as one checklist issue per feature instead of one issue per item.
- b2163f4: `/feature-plan` can have its drafted plan checked against the code by a fresh subagent or another model before it writes the plan; the reviewer only adds findings, and the command takes or rejects each in its report. Who reviews is a new *Plan review* section in `context/executors.md`, which `/onboard` asks about; an install without it plans unreviewed, as before.
- 774ee46: Each gate loopback now leaves a `Loopback:` line on its commit, and `/feature-close` proposes a one-line rule for any mistake the gates caught more than once, for `context/stack.md`'s *Conventions* or a standard, written only if you accept it. The reviewer now holds a change to `stack.md`'s *Conventions*.
- 009dc6b: `/feature-implement` and `/feature-plan` read less on every run: what only some runs need — activating a feature, `--all`, a failed gate, a release note per phase, the review's non-blocking findings, ranking the backlog, re-planning, a prototype, a worktree per feature — now sits in files beside each skill and is read only where it applies. Nothing about what either command does has changed.
- 692e4d9: In Claude Code, `/feature-plan` can now only write under `context/` and `/prototype` only under `prototypes/`: a hook the skill registers refuses any other file edit in the repository until another command is typed. It ships as `.claude/hooks/skill-write-guard.sh`; other hosts keep the rule as prose.
- 707807f: `/feature-close` and `/orchestrate` read less on every run: `--release`, `--dropped`, the push, the owner checks and `--pr` now sit in files beside the skill and are read only where they apply. `/onboard`'s steps 2 to 5 and 7 to 9 each sit in a file read when that step is reached. Nothing about what any command does has changed.
- 6aa1de0: `/feature-plan` now requires phase 1 of a plan to be a thin slice through every layer the feature touches, exercisable end to end, with later phases widening it. It checks the drafted phases before writing the plan and redrafts a split by layer; a phase that has to be one layer says why in a *One layer:* clause, and the report gives the check's result.

## 0.34.0

### Minor Changes

- e58a0ae: Gate 1 now leaves a record in the commit that carries the work: one `Gate-1:` line per `verify.md` section with its exit code, and a `Gate-1-Tree:` line naming the tree the commit held when it was made, so a later rewrite shows. `/feature-close` and `/orchestrate --pr` check every commit on the branch for a passing record before they push, and stop on a missing, failing or rewritten one.
- 3ce9993: `context/release.md` gains *When a note's level is confirmed*: `always` (shipped, and what a file without the section means), `major only` or `never`. Under the last two, `/feature-close` and `/orchestrate` write a `patch` or `minor` note without asking and name its level and reason in the report and pull request body; `/onboard` asks it where something records notes, and `update` reports the new section until it is written.
- 8539202: A test written to pin a rule now counts only once it has been seen failing with the rule broken: the coder undoes the change, runs the test and records the failure, and the reviewer treats a test with no such record as a rule no test asserts.

### Patch Changes

- 3e46986: `/feature-close` under a tracker whose close is a command no longer contradicts itself: the rule now says what the steps already did — the command waits for the merge where a pull request carries the change, and runs once the change is committed otherwise — and the pull request body names the command to run on merge.
- aae0657: `/feature-implement` no longer marks a phase `blocked` at the loop cap when the reviewer has confirmed a test-only fix: steps 10 and 11, `/orchestrate`'s step 10 and the blocking-item table in `context/workflow.md` now all say the cap must still stand.

## 0.33.0

### Minor Changes

- 9a18e9a: Where an issue is closed by a command rather than a keyword, `/feature-close` and `/orchestrate --pr` no longer run it before the pull request merges. They name it in the pull request and the report as the line to run on merge.
- 9a18e9a: Under the tracker answer, `context/tracking.md` can now say where a plan is written and read, so a tracker with a plan field of its own keeps the issue body as the description. It ships as the issue body, so GitHub projects see no change; `/onboard` asks for it where the tracker is not the forge.
- f6a8145: `/onboard` now offers to set a GitHub repository's merge settings (squash only, delete branches on merge) where work goes through pull requests, and changes them only when you say yes.

### Patch Changes

- 9a18e9a: `release-init` now finds pnpm workspace packages listed in `pnpm-workspace.yaml`. Without `origin/HEAD`, it now takes `origin`'s `main` or `master` as the base branch instead of the branch you are on, and warns that the value is a guess.
- 9a18e9a: The SSRF example in the API security standard now blocks `0.0.0.0/8`, `::` and CGNAT, follows `Location` only on a redirect, and caps the response size. Three wording fixes: `/orchestrate --pr` tries step 5's test-only fix before it stops; a later phase's loopback may fix an earlier phase's defect outside its `Files:` line; and `/roadmap` names an issue by its reference.

## 0.32.0

### Minor Changes

- f9541da: `/onboard` now asks who uses the project and records it as `## Audience` in `context/stack.md`. A *private* answer holds accessibility to a floor (semantic elements, labels, keyboard), so the work past that floor is no longer reviewed, verified or filed as bugs. Installs that leave it unanswered keep the full standard. Run `/onboard` after updating to answer it.
- e8c2ff8: `/feature-implement` and `/orchestrate` no longer stop at the two-loop cap over a missing or weak test: a blocking item whose fix touches only tests is made in-host once, re-run through Gate 1, and confirmed by the same reviewer. A fix that needs production code still stops at the cap as before.

## 0.31.0

### Minor Changes

- bcc48fb: A defect a gate finds in code the feature or change itself wrote now blocks and is fixed in the loopback instead of being filed as a bug, as is a small one already in a file the phase changes; `/orchestrate` also accepts several issues that one change settles, and closes each.

## 0.30.0

### Minor Changes

- 0b1fca5: `context/tracking.md` now says how an issue is referenced and how a change closes one, and `/orchestrate`, `/feature-close`, `/feature-plan` and `/roadmap` read those answers instead of writing GitHub's `#<n>` and `Closes #<n>`. A tracker that closes by command gets the command run after the commit, with no keyword. Existing installs keep GitHub's behaviour until `/onboard` writes the two rows.

## 0.29.1

### Patch Changes

- 8aeafa3: Under the tracker answer, `/feature-implement` and `/orchestrate` no longer say a gate's backlog entry rides the commit, and their reports call an entry nothing was opened for *proposed*, with the `/roadmap` line to type. `/feature-implement --all` now holds that ask until the run stops instead of pausing between phases.

## 0.29.0

### Minor Changes

- 66eefda: `/roadmap`'s print now ends with a count of the open issues outside the backlog, under your own labels (bugs, the owner checks `/feature-close` files, and everything else), so the backlog no longer reads as everything that is open. It gives counts only, with no titles and no order.
- a0f5218: `/roadmap` is now the one command an agent may run without you typing it — when you ask for something to go on the backlog, or a gate in `/feature-implement` or `/orchestrate` finds feature-sized work — and under the tracker answer it asks before opening the issue. It no longer pins a model or effort, so a typed `/roadmap` runs on your session's.

## 0.28.0

### Minor Changes

- dc1de3c: `/orchestrate --pr` now waits for the review it asks for instead of reading the threads the moment the pull
  request opens, re-applies the label after each round's fixes so a reviewer that clears the label still sees
  them, and only makes a fix for a comment whose author has standing — the pull request's author, an account
  with write access, or an app the repository installed; anyone else gets a reply and a line in the report.
  `/feature-close` and `/release` now apply the label *What a pull request carries* names, which `git.md`
  already said every pull request this workflow opens would carry.

## 0.27.0

### Minor Changes

- 9119e14: `/orchestrate --pr` no longer ends at the pull request: it applies the label `git.md`'s new *What a pull
  request carries* answer names, then runs up to three rounds of reading the open review threads, fixing what
  they ask for through the same two gates, pushing, replying, and resolving only the threads whose fix landed.
  Nothing merges, approves or waits for a check run, and a review comment cannot widen the scope or lift a
  refusal. `/onboard` asks for the label where a pull request is in the push answer; installs that answer
  nothing keep today's behaviour with no label applied.

## 0.26.0

### Minor Changes

- 6f5192a: The workflow now says where an expected value comes from: a change with behaviour at a seam is worked
  test-first in thin slices, each expected value is decided from the requirement or a source independent of
  the implementation before the code runs, a plan's §8 names what decides every value the feature computes,
  and the reviewer treats an untraceable expected value — or a rule the code implements that no test asserts
  — as a finding even on a green suite. `/onboard` also offers a Gate 1 section that fails on a skipped,
  focused or expected-to-fail test.
- b50ad14: `/orchestrate` no longer tells a review to put a non-blocking observation in the feature backlog. Its step
  4 now routes one by kind, the way `/feature-implement` already did — a bug goes wherever the project files
  bugs, a feature is named for `/roadmap` to admit, and anything else stays in the run's report — which is
  what the rest of that skill and `context/workflow.md` have said since 0.12.0.
- b50ad14: `/feature-close` now goes through the plan's §9 Open questions, and the ledger's Note column, before it
  writes anything: every item that still needs a person is answered, filed wherever this project already
  files bugs, or waived by the user in that turn — so a feature no longer retires `shipped` with a human
  check archived into a document no command reads again. The history row's Outcome is unchanged and its Why
  names the issue that carries the check, and a phase now answers in place whatever open question it settles.
- a5e8a60: Plans now have a size budget, in `context/tracking.md`, and it applies whether the backlog lives in the
  working tree or in an issue tracker — `/feature-plan` measures before it writes and proposes a split along
  phase boundaries instead of trimming, and `check` reports an oversized plan as a note that fails nothing, holding the reserve only for the
  rows still to be written and saying so when it had to measure against the shipped numbers.
  A ledger Note is now one line, with measurements and gate output going to the commit message or the run
  report, and every phase carries a `Decisions:` line so the coder and the reviewer are briefed with the
  phase's own section rather than the whole plan.
- 6fbe00b: The owner-check contract moved out of `context/workflow.md` into `/feature-close`, the only command that
  reads a plan's §9 after activation, leaving the standing rule and a pointer — every command's read falls
  by 3,513 bytes. The package README now opens with a quickstart and links its *what makes it different*
  section out to `INVARIANTS.md`.
- 2cc7ff3: `/feature-implement` now runs independent phases of one plan side by side — up to three, each with its own
  coder in a detached scratch checkout under `.phase-trees/` that it makes and removes itself, landing in
  phase order as one commit per phase. It decides this per round with no flag to type, and falls back to one
  phase at a time wherever an answer forbids a round or the host will not let a coder write in such a tree,
  naming what decided it. A tree is removed only once its phase's row reads `done`, so a phase that blocked
  or stopped short keeps its work for the next run, which lands it rather than re-running a coder.
  `context/executors.md` gains the cap (`1` turns it off) and `context/verify.md` gains a **Prepare a fresh
  tree** section — until `/onboard` fills that in, phases keep running one at a time. `/onboard` also adds
  `.phase-trees/` to your `.gitignore` and proves your own lint and test commands skip it, since a round is
  only safe where they do; no round forms while that entry is missing.
- e0c3743: The surface question in `context/workflow.md` now names a URL the server will fetch as a trust boundary,
  alongside input, authentication, a secret and a public endpoint — so a change that adds a server-side
  fetch reaches the security standards instead of passing as ordinary plumbing.
- 4c4b00f: The standards in `context/standards/` are now maintained in this package and covered by its MIT licence,
  instead of being copied from a separate repository. They gain an SSRF section in `api-security.md`, and the
  loading table now sends validation, forms and any `Date` work to `tooling/dates.md`. `update` removes the
  old `context/standards/.source` marker.

### Patch Changes

- The reviewer subagent's description no longer promises "a verdict with severities" — the review returns one
  bit per item, blocking or not, which is what its own body and `context/workflow.md` have always said and
  what the host shows when it picks a subagent. The package's own `npm run check` now typechecks its scripts
  and tests as well as `src/`, which changes nothing about an install.

## 0.25.0

### Minor Changes

- The bundled standards gain `tooling/i18n.md` — prefer Lingui, except where the framework owns locale
  routing — and `tooling/dates.md` now bans the `Date` object outright, naming the `@northguild/gmt` lint
  package that enforces it for ESLint, oxlint or Biome. Six other standards contradicted that ban with
  `z.coerce.date()` or `Date` as a type; a date field now validates with `z.iso.date()` and stays an ISO
  8601 string throughout.

## 0.24.0

### Minor Changes

- Adds `/release`: it makes the release branch `context/executors.md` names, runs the script
  `context/release.md`'s *Bump* wire names — once, and after Gate 1, because it cannot be run twice — and
  ends at a pull request for you to approve. `/feature-close --release` is unchanged and still fuses a
  release into a feature's own merge; reach for `/release` when the notes have been accumulating.

## 0.23.0

### Minor Changes

- `/orchestrate` gains a `--pr` flag that ends the run at a pull request instead of in the working tree: one
  commit, the current branch pushed, and the work opened for a person to read. The flag itself is the
  permission, so no `git.md` answer changes and nothing it does carries over to the next invocation — and it
  creates no branch of its own, stops rather than pushing the default branch, and never merges.

## 0.22.0

### Minor Changes

- Every command now reads less before it starts: the tracker-answer half of five skills, each stub's setup
  guidance and `workflow.md`'s reasoning have moved into files that are read only when they apply, and a plan
  names per phase the standards files the coder and the reviewer load instead of the whole table. `update`
  brings the new files in and leaves your stubs untouched.
- The shipped executor answers now prefer a subagent where the runtime has one — the coder on `sonnet`, with
  the tier written in `executors.md` — and fall back to in-host and self-review where it does not; the Claude
  Code copy of each skill carries a `model` and `effort`, and the planner and reviewer subagents run on
  `opus`. Existing installs keep whatever their `executors.md` already says, and a re-run of `/onboard` no
  longer re-asks an answer that is not the shipped one.

## 0.21.1

### Patch Changes

- `/prototype` no longer leaves the invented half of a mockup unguided: where there is genuinely nothing to
  borrow it says to reach for a design-guidance skill if your runtime offers one, and where there is, the
  project's own values still win over whatever opinion that skill has.

## 0.21.0

### Minor Changes

- Under the issue-tracker answer, the backlog can now be read without opening anything: a second label
  `workflow:planned` marks a feature that has a plan, so one chip on the issues list is an idea, two is
  planned, and two with an assignee is being worked. `/roadmap` with no argument also gains a real output
  shape under that answer — grouped by tier, with size, priority and what each entry waits on — replacing
  steps that named the working tree's marker and `Doc` field, neither of which exists there.

## 0.20.1

### Patch Changes

- Point the standards tree at `@northguild/worktree` and `@northguild/gmt`; both were still written under the
  old `@burglekitt` scope in `tooling/ci.md`, `tooling/dates.md` and `docs/SPEC.md`. The standards are
  tool-owned, so `update` carries the corrected names into an existing install unless you have edited those
  files yourself.

## 0.20.0

### Minor Changes

- `/onboard` now asks about a dependency audit along with the other checks the four gate headings miss, and
  `context/verify.md` says where one belongs: a check that can turn red with nothing in the diff is not a
  phase gate however cheap it is, unless the project holds it clean as a standing invariant.

## 0.19.0

### Minor Changes

- A bug is now its own category: Gate 2 files a defect wherever the project already files bugs, and nothing
  enters the backlog except through `/roadmap`, which applies the worth-adopting test first.
  `/orchestrate #<issue>` takes an issue as its brief and closes it from the commit, so a task-sized bug has
  a route through the gates.

## 0.18.1

### Patch Changes

- A non-blocking review finding no longer always becomes a backlog issue. Gate 2 files one only when it is
  user-visible or a regression would land green; everything else goes in `context/notes.md`, a branch-local
  file that nothing reads and `/feature-close` deletes whole.

## 0.18.0

### Minor Changes

- Git now happens on instruction and never on initiative — staging counts, permission is never inferred from
  an approved plan or a chosen option, and force-pushing, pushing to the default branch and rewriting
  published history are asked for by name each time. `executors.md` gains a **Branch and worktree** section
  holding the command that makes one, so a bare `git worktree add` is no longer the fallback; run `/onboard`
  after updating to fill in the two new stub sections.

## 0.17.0

### Minor Changes

- Under the issue-tracker answer, the workflow now records what a feature is waiting on as the tracker's own
  `blocked by` relationship: `/roadmap` sets the order the user's wording names, `/feature-plan` corrects it
  with research and links the chunks of a split, and `/feature-implement` and `/feature-status` read it — a
  blocked entry is no longer offered as the next thing to pick up.

### Patch Changes

- `/feature-status`'s report block and `/feature-implement`'s report list no longer ask for findings and
  severities, which 0.12.0 deleted along with `context/findings.md`.

## 0.16.0

### Minor Changes

- Planning now asks whether a change has an accessibility, performance or security surface instead of waiting
  to notice one, and records what proves it — an end-to-end pass in a real browser for anything with a user
  interface. Gate 1 also runs every section of `verify.md` above *Not run by Gate 1*, so a project whose real
  checks do not fit Lint / Typecheck / Build / Test has somewhere to put them, and `/onboard` now asks for
  them.

## 0.15.0

### Minor Changes

- `/onboard`'s release sweep now asks, of every workflow or job it names as a wire, whether it has ever run
  and what it left behind — because a file that reads correctly is a claim about a mechanism, not the
  mechanism, and a workflow that fails to load is inert in its entirety while looking perfectly sensible.
  `context/release.md` gains the matching rule: a wire names something that has run, or says that it has not.

## 0.14.0

### Minor Changes

- A note check must be exempt on the release commit, where the notes are gone because they became the
  changelog — `context/release.md` now asks for that exemption, `/onboard`'s release sweep reads the check and
  reports one that lacks it, and writing an empty note to satisfy a check is forbidden outright.
  `/feature-close --release` is the new and only shape of the *asked for in that turn* exception: it runs
  whatever the Bump wire names, after listing every pending note it will consume.
