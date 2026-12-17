import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { planBudget, RULES, runChecks, trackingAnswer, type Problem } from '../src/check/rules.ts';
import { check } from '../src/commands/check.ts';
import { install } from '../src/commands/install.ts';
import { readTemplate } from '../src/layout.ts';

let root: string;

function write(rel: string, content: string): void {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

const LEDGER = `| # | Phase | Status | Depends on | Note |
|---|---|---|---|---|
| 1 | scaffold | done | — | |
| 2 | wire it up | not started | 1 | |
`;

function plan(ledger = LEDGER, extra = ''): string {
  return `# Widgets Plan\n\nWritten 2026-09-04.\n\n## 6. Phases\n\n### 6.1 Status ledger\n\n${ledger}\n${extra}`;
}

function roadmapWith(entries: string): string {
  return `# Roadmap\n\n## Features\n\n${entries}`;
}

const entry = (name: string, marker: string, doc: string) =>
  `### ${name} — \`${marker}\`\n\nOne line.\n\n- **Size:** small — a few words\n- **Doc:** [\`${doc}\`](${doc})\n\n`;

const messages = (problems: Problem[]) => problems.map((p) => p.message);


describe('check', () => {
  before(() => {
    root = mkdtempSync(path.join(tmpdir(), 'aiw-check-'));
    install(root);
  });
  after(() => rmSync(root, { recursive: true, force: true }));

  it('passes on a fresh install — the commented-out stub examples are not entries', () => {
    assert.deepEqual(runChecks(root), []);
  });

  it('passes on a well-formed roadmap and plan', () => {
    write('context/plans/WIDGETS-PLAN.md', plan());
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    assert.deepEqual(runChecks(root), []);
  });

  it('flags more than one active entry', () => {
    write('context/plans/WIDGETS-PLAN.md', plan());
    write('context/plans/GADGETS-PLAN.md', plan());
    write(
      'context/roadmap.md',
      roadmapWith(
        entry('widgets', 'active', 'plans/WIDGETS-PLAN.md') +
          entry('gadgets', 'active', 'plans/GADGETS-PLAN.md'),
      ),
    );
    const found = runChecks(root);
    assert.equal(found.filter((p) => p.rule.includes('At most one')).length, 2);
    assert.ok(found.every((p) => p.rule.length > 0), 'every problem quotes the rule it enforces');
    rmSync(path.join(root, 'context/plans/GADGETS-PLAN.md'));
  });

  it('flags an illegal status word', () => {
    write(
      'context/plans/WIDGETS-PLAN.md',
      plan(LEDGER.replace('not started', 'not-started')),
    );
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    assert.ok(messages(runChecks(root)).some((m) => m.includes('`not-started`')));
  });

  it('flags a ledger whose columns differ from the template', () => {
    write(
      'context/plans/WIDGETS-PLAN.md',
      plan(`| # | Phase | Status | Note |\n|---|---|---|---|\n| 1 | scaffold | done | |\n`),
    );
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    assert.ok(messages(runChecks(root)).some((m) => m.includes("the template's are")));
  });

  it('flags a dependency on a phase that does not exist', () => {
    write('context/plans/WIDGETS-PLAN.md', plan(LEDGER.replace('| not started | 1 | |', '| not started | 7 | |')));
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    assert.ok(messages(runChecks(root)).some((m) => m.includes('depends on phase 7')));
  });

  it('flags a dependency cycle', () => {
    write(
      'context/plans/WIDGETS-PLAN.md',
      plan(`| # | Phase | Status | Depends on | Note |
|---|---|---|---|---|
| 1 | a | not started | 2 | |
| 2 | b | not started | 1 | |
`),
    );
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    assert.ok(messages(runChecks(root)).some((m) => m.includes('cycle')));
  });

  it('flags a second phase table', () => {
    write('context/plans/WIDGETS-PLAN.md', plan(LEDGER, `\n## 9. Appendix\n\n${LEDGER}`));
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    assert.ok(messages(runChecks(root)).some((m) => m.includes('a second phase table')));
  });

  it('flags a `**Status:**` header', () => {
    write('context/plans/WIDGETS-PLAN.md', `**Status:** shipped\n\n${plan()}`);
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    assert.ok(messages(runChecks(root)).some((m) => m.includes('`**Status:**` header')));
  });

  it('flags a plan no roadmap entry points at', () => {
    write('context/plans/WIDGETS-PLAN.md', plan());
    write('context/plans/ORPHAN-PLAN.md', plan());
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    assert.ok(messages(runChecks(root)).some((m) => m.includes('no roadmap entry points at this plan')));
    rmSync(path.join(root, 'context/plans/ORPHAN-PLAN.md'));
  });

  it('flags a Doc field pointing at a missing file', () => {
    write('context/plans/WIDGETS-PLAN.md', plan());
    write(
      'context/roadmap.md',
      roadmapWith(
        entry('widgets', 'active', 'plans/WIDGETS-PLAN.md') +
          entry('ghosts', 'pending', 'drafts/GONE.md'),
      ),
    );
    assert.ok(messages(runChecks(root)).some((m) => m.includes('`drafts/GONE.md`, which does not exist')));
  });

  it('flags a history link pointing at a missing file', () => {
    write('context/plans/WIDGETS-PLAN.md', plan());
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    write(
      'context/history.md',
      `# History\n\n| Date | Feature | Outcome | Why | Document |\n|---|---|---|---|---|\n| 2026-09-01 | gone | shipped | because | [\`archive/GONE-PLAN.md\`](archive/GONE-PLAN.md) |\n`,
    );
    assert.ok(messages(runChecks(root)).some((m) => m.includes('archive/GONE-PLAN.md`, which does not exist')));
  });

  it('never reads archive/, so a retired plan in an old shape is not a false positive', () => {
    write('context/archive/OLD-PLAN.md', `**Status:** Plan of record\n\n${plan('| # | Phase | Status |\n|---|---|---|\n| 1 | x | shipped |\n')}`);
    write('context/roadmap.md', roadmapWith(entry('widgets', 'active', 'plans/WIDGETS-PLAN.md')));
    write('context/plans/WIDGETS-PLAN.md', plan());
    write('context/history.md', '# History\n');
    assert.deepEqual(runChecks(root), []);
  });
});

describe('the tracker answer', () => {
  let alt: string;

  before(() => {
    alt = mkdtempSync(path.join(tmpdir(), 'aiw-tracking-'));
    install(alt);
  });
  after(() => rmSync(alt, { recursive: true, force: true }));

  const setTracking = (body: string) =>
    writeFileSync(path.join(alt, 'context/tracking.md'), body, 'utf8');

  it('a missing file is the working-tree answer', () => {
    rmSync(path.join(alt, 'context/tracking.md'), { force: true });
    assert.equal(trackingAnswer(alt), 'tree');
  });

  it('the shipped stub reads as the working tree, because the alternative is commented', () => {
    setTracking(readTemplate('stubs/tracking.md'));
    assert.equal(trackingAnswer(alt), 'tree');
  });

  it('reads the tracker answer once the alternative is the one kept', () => {
    setTracking('# Tracking\n\n## Where tracking lives\n\n**In an issue tracker.** A feature is an issue.\n');
    assert.equal(trackingAnswer(alt), 'tracker');
  });

  // AIW-41: the lead-ins four real projects carry. An exact match on `**In an issue tracker.**` read each as
  // the working tree, and `check` then failed every change on a roadmap.md the tracker answer never keeps.
  for (const leadIn of [
    '**In an issue tracker — verk, project bgmusik (key BG), since 2026-12-14.**',
    '**In an issue tracker — verk, project expiredgenius.**',
    '**In an issue tracker: verk.**',
    '**In an issue tracker — verk, project dynjandi.**',
    '**In an issue tracker**',
  ]) {
    it(`reads ${leadIn} as the tracker answer`, () => {
      setTracking(`# Tracking\n\n## Where tracking lives\n\n${leadIn} A feature is an issue.\n`);
      assert.equal(trackingAnswer(alt), 'tracker');
    });
  }

  // The review on AIW-41's pull request: prose here is hard-wrapped, so a long lead-in closes its bold on the
  // next line, and a tracker's name may be set in italics inside it. Either read as the working tree.
  it('reads a lead-in wrapped onto the next line as the tracker answer', () => {
    setTracking(
      '# Tracking\n\n## Where tracking lives\n\n**In an issue tracker — verk, project some-longer-name (key SLN), migrated\n' +
        'from the working tree on 2026-12-14.** A feature is an issue.\n',
    );
    assert.equal(trackingAnswer(alt), 'tracker');
  });

  it('reads a lead-in with an italic name inside it as the tracker answer', () => {
    setTracking('# Tracking\n\n## Where tracking lives\n\n**In an issue tracker — *verk*.** A feature is an issue.\n');
    assert.equal(trackingAnswer(alt), 'tracker');
  });

  it('does not close an unclosed lead-in on a bold run in a later paragraph', () => {
    setTracking(
      '# Tracking\n\n## Where tracking lives\n\n**In an issue tracker, once we pick one.\n\n' +
        '**In the working tree.** The backlog is roadmap.md.\n',
    );
    assert.equal(trackingAnswer(alt), 'tree');
  });

  // The follow-up review: with CRLF endings a blank line is `\r\n\r\n`, and a guard that looked only for
  // spaces and tabs before the second `\n` let an unclosed lead-in run on into the next paragraph.
  it('does not close an unclosed lead-in on a later paragraph in a file with CRLF endings', () => {
    setTracking(
      '# Tracking\r\n\r\n## Where tracking lives\r\n\r\n**In an issue tracker, once we pick one.\r\n\r\n' +
        '**In the working tree.** The backlog is roadmap.md.\r\n',
    );
    assert.equal(trackingAnswer(alt), 'tree');
  });

  it('reads a wrapped lead-in in a file with CRLF endings as the tracker answer', () => {
    setTracking(
      '# Tracking\r\n\r\n## Where tracking lives\r\n\r\n**In an issue tracker — verk, project some-longer-name, migrated\r\n' +
        'from the working tree on 2026-12-14.** A feature is an issue.\r\n',
    );
    assert.equal(trackingAnswer(alt), 'tracker');
  });

  it('does not fault a missing roadmap under the tracker answer', () => {
    setTracking('# Tracking\n\n## Where tracking lives\n\n**In an issue tracker.** A feature is an issue.\n');
    rmSync(path.join(alt, 'context/roadmap.md'), { force: true });
    rmSync(path.join(alt, 'context/history.md'), { force: true });
    rmSync(path.join(alt, 'context/plans'), { recursive: true, force: true });
    const problems = runChecks(alt);
    assert.deepEqual(
      problems.filter((p) => p.level === 'error'),
      [],
      `errors: ${messages(problems).join(', ')}`,
    );
  });

  it('still faults a missing roadmap under the working-tree answer', () => {
    setTracking('# Tracking\n\n## Where tracking lives\n\n**In the working tree.** The backlog is roadmap.md.\n');
    rmSync(path.join(alt, 'context/roadmap.md'), { force: true });
    const problems = runChecks(alt);
    assert.ok(
      problems.some((p) => p.file === 'context/roadmap.md' && /missing/.test(p.message)),
      `expected the missing-roadmap error, got: ${messages(problems).join(', ')}`,
    );
  });

  // The other half of AIW-41: when the answer is misread, the error says which answer it read, so the
  // cause is visible from the error rather than from reading `trackingAnswer`.
  const missingRoadmap = () => {
    rmSync(path.join(alt, 'context/roadmap.md'), { force: true });
    const missing = runChecks(alt).find((p) => p.file === 'context/roadmap.md' && /missing/.test(p.message));
    assert.ok(missing, 'expected the missing-roadmap error');
    return missing.message;
  };

  it('names the answer it read when it faults a missing roadmap', () => {
    setTracking('# Tracking\n\n## Where tracking lives\n\n**In the working tree.** The backlog is roadmap.md.\n');
    assert.match(missingRoadmap(), /tracking\.md reads as the working-tree answer/);
  });

  it('says there is no tracking.md when that is why it faults a missing roadmap', () => {
    rmSync(path.join(alt, 'context/tracking.md'), { force: true });
    assert.match(missingRoadmap(), /There is no context\/tracking\.md/);
  });

  it('does not read a bold run that only mentions an issue tracker later on', () => {
    setTracking(
      '# Tracking\n\n## Where tracking lives\n\n**In the working tree.** Not **kept in an issue tracker**.\n',
    );
    assert.equal(trackingAnswer(alt), 'tree');
  });

  // The failure that shipped in 0.8.0: the answer was switched and the entries stayed. They are still
  // well-formed, the file is still there, and nothing else in the workflow can notice — every command
  // reads the tracker, finds nothing, and reports an empty backlog. This is the only detector for it.
  it('faults a backlog left behind under the tracker answer', () => {
    setTracking('# Tracking\n\n## Where tracking lives\n\n**In an issue tracker.** A feature is an issue.\n');
    writeFileSync(
      path.join(alt, 'context/roadmap.md'),
      roadmapWith(entry('widgets', 'pending', 'drafts/WIDGETS.md')),
      'utf8',
    );
    mkdirSync(path.join(alt, 'context/drafts'), { recursive: true });
    writeFileSync(path.join(alt, 'context/drafts/WIDGETS.md'), '# Widgets\n', 'utf8');

    const problems = runChecks(alt);
    const split = problems.find((p) => /tracking\.md says the backlog is in an issue tracker/.test(p.message));
    assert.ok(split, `expected the unmigrated-backlog error, got: ${messages(problems).join(', ')}`);
    assert.equal(split.level, 'error', 'an unreachable backlog is not a note');
    assert.match(split.message, /\/tracking-migrate/, 'the message names the command that resolves it');
  });

  it('says nothing once the backlog has moved', () => {
    rmSync(path.join(alt, 'context/roadmap.md'), { force: true });
    const problems = runChecks(alt);
    assert.deepEqual(
      problems.filter((p) => /issue tracker/.test(p.message)),
      [],
      `errors: ${messages(problems).join(', ')}`,
    );
  });

  // §64.1: context/vision.md stays a file under either answer and is checked under both, so a clean run
  // with one says it was checked rather than that there was nothing to check.
  it('a clean run says the vision was checked when there is one', () => {
    const said = (): string => {
      const out: string[] = [];
      const write = process.stdout.write;
      process.stdout.write = ((chunk: string) => (out.push(String(chunk)), true)) as typeof process.stdout.write;
      try {
        assert.equal(check(alt), 0, `problems: ${messages(runChecks(alt)).join(', ')}`);
      } finally {
        process.stdout.write = write;
      }
      return out.join('');
    };

    rmSync(path.join(alt, 'context/vision.md'), { force: true });
    assert.match(said(), /nothing structural to check — the backlog and its plans are in the tracker/);

    writeFileSync(path.join(alt, 'context/vision.md'), '# Vision\n\n### Runs offline — `settled`\n\nOne line.\n');
    assert.match(said(), /vision is structurally sound — the backlog and its plans are in the tracker/);
    rmSync(path.join(alt, 'context/vision.md'), { force: true });
  });
});

describe('the plan size budget', () => {
  // §10.16. The one rule in this command that reports something other than structural breakage: the plan
  // is well-formed and every answer it gives is right, and what it says is that the feature is more than
  // one feature. So it is a note, it fails nothing, and the numbers come from `tracking.md` rather than
  // from here — a project that wants a different ceiling edits that file.
  let budgeted: string;

  before(() => {
    budgeted = mkdtempSync(path.join(tmpdir(), 'aiw-budget-'));
    install(budgeted);
  });
  after(() => rmSync(budgeted, { recursive: true, force: true }));

  /**
   * A plan padded to `size` characters. The shipped fixture's first row is `done`, which holds no
   * reserve any more (§20.7) — so a test about the reserve passes `OPEN`, where both rows are still to
   * be written and the arithmetic in its own comment holds.
   */
  const OPEN = LEDGER.replace('| 1 | scaffold | done |', '| 1 | scaffold | not started |');

  function sized(size: number, ledger = LEDGER): string {
    const base = plan(ledger);
    const padding = '\n' + 'x'.repeat(Math.max(size - base.length - 1, 0));
    return base + padding;
  }

  function budgetNotes(): Problem[] {
    return runChecks(budgeted).filter((p) => /over the .* allows a plan/.test(p.message));
  }

  function setPlan(text: string): void {
    const full = path.join(budgeted, 'context/plans/WIDGETS-PLAN.md');
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, text, 'utf8');
    writeFileSync(
      path.join(budgeted, 'context/roadmap.md'),
      roadmapWith(entry('widgets', 'pending', 'plans/WIDGETS-PLAN.md')),
      'utf8',
    );
  }

  it('reads the shipped numbers out of tracking.md', () => {
    assert.deepEqual(planBudget(budgeted), { ceiling: 65_536, reserve: 500, fellBack: [] });
  });

  it('says nothing about a plan comfortably under the line', () => {
    setPlan(sized(40_000));
    assert.deepEqual(budgetNotes(), []);
  });

  it('fires on room-to-spare, not on room-to-fit', () => {
    // 65,000 characters fits. It does not fit with 500 held back for each of the two ledger rows, and by
    // the time both have closed with a sha and a Note it would not have. That gap is the whole rule:
    // the body is written into for the feature's whole life, so a plan that only just fits has failed.
    setPlan(sized(65_000, OPEN));
    const [note, ...rest] = budgetNotes();
    assert.ok(note, 'a plan inside the reserve is reported');
    assert.deepEqual(rest, [], 'once');
    assert.equal(note.level, 'note', 'an oversized plan is not structural breakage');
    assert.match(note.message, /1,000-character reserve for 2 unfinished ledger rows/, 'the reserve is shown');
    assert.match(note.message, /464 over the 65,536/, 'and so is the margin');
    assert.match(note.message, /Run \/feature-plan to split it/, 'it names the command and proposes nothing');
    assert.match(note.rule, /tracking\.md/, 'a false positive points at the file that set the number');
  });

  it('holds the reserve for the rows still to be written, and not for the ones already written', () => {
    // §20.7. The reserve is what a closing row will add: a sha and a one-line Note. A `done` row has
    // already added them and is already counted in the plan's own size, so holding the reserve for it
    // charges those characters twice — and the plan that passed at planning time starts reporting as it
    // succeeds, one phase at a time, which is the one moment the remedy is refused.
    const done = (status: string): string =>
      `# W\n\n### 6.1 Status ledger\n\n| # | Phase | Status | Depends on | Note |\n|---|---|---|---|---|\n` +
      `| 1 | a | ${status} | — | landed in abc1234 |\n| 2 | b | not started | 1 | |\n`;
    const pad = (text: string, size: number): string => text + '\n' + 'x'.repeat(size - text.length - 1);

    setPlan(pad(done('not started'), 65_000));
    assert.equal(budgetNotes().length, 1, 'two open rows: 65,000 + 1,000 is over the line');

    setPlan(pad(done('done'), 65_000));
    assert.deepEqual(budgetNotes(), [], 'one of them closed: the same plan is 500 under it');

    // And where a row has closed, the message stops naming the split. `/feature-plan` refuses to split a
    // plan that is under way, so pointing there is advice the workflow does not take; what is still
    // growing is the Notes, and §6.1 is the rule that bounds them.
    setPlan(pad(done('done'), 65_600));
    const [note] = budgetNotes();
    assert.ok(note, 'it still reports');
    assert.doesNotMatch(note.message, /split/, 'a plan under way is not split');
    assert.match(note.message, /one line per row, per §6\.1 of the plan/);
  });

  it('says when it measured against a number the project never set', () => {
    // §20.2 gave `check` a code-level fallback to the shipped pair, which is safe because it changes no
    // file and fails nothing. Silent is the part that was not safe: a plan reported against 65,536 in an
    // install whose `tracking.md` says nothing reads exactly like one reported against a project answer.
    const tracking = path.join(budgeted, 'context/tracking.md');
    const text = readFileSync(tracking, 'utf8');
    setPlan(sized(1_000));
    writeFileSync(tracking, '# Tracking\n\n## Where tracking lives\n\n**In the working tree.**\n', 'utf8');
    const [note, ...rest] = runChecks(budgeted).filter((p) => /shipped/.test(p.message));
    assert.ok(note, 'it says so');
    assert.deepEqual(rest, [], 'once, not per plan');
    assert.equal(note.level, 'note');
    assert.equal(note.file, 'context/tracking.md', 'at the file that should hold the answer');
    assert.match(note.message, /\*\*Plan size ceiling:\*\* and \*\*Ledger reserve:\*\* are missing/);
    assert.match(note.message, /Run \/onboard/, 'and names the command that writes them');

    // And nothing is said where the fallback changed no verdict, because then it is a fact about the
    // stub rather than about this run — which `update` already reports to that install.
    rmSync(path.join(budgeted, 'context/plans/WIDGETS-PLAN.md'), { force: true });
    writeFileSync(path.join(budgeted, 'context/roadmap.md'), roadmapWith(''), 'utf8');
    assert.deepEqual(runChecks(budgeted).filter((p) => /shipped/.test(p.message)), [], 'no plan, no claim');
    writeFileSync(tracking, text, 'utf8');
  });

  it('a note does not fail the check', () => {
    setPlan(sized(65_000, OPEN));
    assert.equal(check(budgeted), 0, 'exit 0 — nothing here is broken');
  });

  it('follows the numbers when the project changes them', () => {
    // The point of the fields being in a project-owned stub. A repository with longer plans raises the
    // ceiling and the rule moves with it; nothing in the code knows either number.
    const tracking = path.join(budgeted, 'context/tracking.md');
    const text = readFileSync(tracking, 'utf8');
    writeFileSync(tracking, text.replace('**Plan size ceiling:** 65,536', '**Plan size ceiling:** 20,000'), 'utf8');
    assert.equal(planBudget(budgeted).ceiling, 20_000);

    setPlan(sized(40_000));
    assert.equal(budgetNotes().length, 1, 'a plan that passed at the shipped ceiling now reports');

    writeFileSync(tracking, text, 'utf8');
    assert.deepEqual(budgetNotes(), [], 'and stops again when the number goes back');
  });

  it('falls back to the shipped numbers when the fields are gone', () => {
    // Same shape as the column set falling back when `plan-template.md` is missing. A stub somebody
    // rewrote by hand must not silently disable the check or crash it.
    const tracking = path.join(budgeted, 'context/tracking.md');
    const text = readFileSync(tracking, 'utf8');
    writeFileSync(tracking, '# Tracking\n\n## Where tracking lives\n\n**In the working tree.**\n', 'utf8');
    assert.deepEqual(planBudget(budgeted), {
      ceiling: 65_536,
      reserve: 500,
      fellBack: ['Plan size ceiling', 'Ledger reserve'],
    });
    writeFileSync(tracking, text, 'utf8');
  });

  it('ignores retired plans, like every other rule here', () => {
    // An archived plan's size is not actionable: the feature shipped. Validating retired records against
    // current rules is the false-positive machine that makes validators get ignored.
    rmSync(path.join(budgeted, 'context/plans/WIDGETS-PLAN.md'), { force: true });
    writeFileSync(path.join(budgeted, 'context/roadmap.md'), roadmapWith(''), 'utf8');
    const archive = path.join(budgeted, 'context/archive/OLD-PLAN.md');
    mkdirSync(path.dirname(archive), { recursive: true });
    writeFileSync(archive, sized(200_000), 'utf8');
    assert.deepEqual(budgetNotes(), []);
  });
});

describe('a rule check enforces is quoted from a file that still says it', () => {
  // §58. Every problem carries the sentence it enforces, so a false positive points at the stale doc. The
  // text-debt pass deletes prose, and a check whose quote is gone points at nothing: the dead-link rule
  // quoted `workflow.md` for a sentence that lives in the roadmap stub. The quote is read in the installed
  // tree, where `context/roadmap.md` is the stub and a skill is under `.claude/`.
  let installed: string;
  before(() => {
    installed = mkdtempSync(path.join(tmpdir(), 'aiw-rules-'));
    install(installed);
  });
  after(() => rmSync(installed, { recursive: true, force: true }));

  const plain = (text: string) =>
    text.replace(/^>\s?/gm, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').toLowerCase();

  for (const [name, rule] of Object.entries(RULES)) {
    it(name, () => {
      const cited = [...rule.matchAll(/([\w./-]+\.md)[^"]*?— "([^"]+)"/g)];
      assert.ok(cited.length > 0, `${name} cites no file`);
      for (const [, file, quote] of cited) {
        const at = [file, `.claude/${file}`].map((rel) => path.join(installed, rel as string));
        const found = at.find((full) => { try { readFileSync(full); return true; } catch { return false; } });
        assert.ok(found !== undefined, `${name} cites ${file}, which an install does not have`);
        const text = plain(readFileSync(found, 'utf8'));
        assert.ok(
          text.includes(plain(quote as string).replace(/\.$/, '')),
          `${name} quotes "${quote}" from ${file}, which no longer says it`,
        );
      }
    });
  }
});

describe('an entry\'s marker is one of the feature vocabulary', () => {
  // §58. The vocabulary is workflow.md's table, the code had it as FEATURE_MARKERS, and nothing compared the
  // two: an entry re-marked `done` or `planned` passed. The expected values are the table's two words.
  let root2: string;
  before(() => {
    root2 = mkdtempSync(path.join(tmpdir(), 'aiw-marker-'));
    install(root2);
    mkdirSync(path.join(root2, 'context/plans'), { recursive: true });
    writeFileSync(path.join(root2, 'context/plans/A-PLAN.md'), plan(), 'utf8');
  });
  after(() => rmSync(root2, { recursive: true, force: true }));

  const withMarkers = (...markers: string[]) => {
    writeFileSync(
      path.join(root2, 'context/roadmap.md'),
      roadmapWith(markers.map((m, i) => entry(`f${i}`, m, i === 0 ? 'plans/A-PLAN.md' : '')).join('')),
      'utf8',
    );
    return runChecks(root2).filter((p) => p.rule === RULES.marker);
  };

  it('pending and active pass', () => {
    assert.deepEqual(withMarkers('active', 'pending'), []);
  });

  it('anything else is an error on the entry\'s heading line', () => {
    const found = withMarkers('active', 'done', 'planned');
    assert.deepEqual(found.map((p) => p.level), ['error', 'error']);
    assert.ok(found[0]?.message.includes('`done`'));
    assert.ok(found[1]?.message.includes('`planned`'));
    assert.ok(found.every((p) => typeof p.line === 'number'));
  });
});

describe('every entry in context/vision.md carries exactly one marker', () => {
  // §64. Plans are held to the settled entries and leave the exploring ones open, so an entry with no
  // marker, an unknown one or both is one nobody can tell how to treat. The expected values are the two
  // words /vision's skill names, and a missing file is a project with no vision on record.
  let root3: string;
  before(() => {
    root3 = mkdtempSync(path.join(tmpdir(), 'aiw-vision-'));
    install(root3);
  });
  after(() => rmSync(root3, { recursive: true, force: true }));

  const withVision = (text: string) => {
    writeFileSync(path.join(root3, 'context/vision.md'), text, 'utf8');
    return runChecks(root3).filter((p) => p.rule === RULES.visionMarker);
  };
  const vision = (...headings: string[]) =>
    `# Vision\n\n## What it is\n\n${headings.map((h) => `### ${h}\n\nOne line.\n`).join('\n')}`;

  it('says nothing when there is no vision', () => {
    rmSync(path.join(root3, 'context/vision.md'), { force: true });
    assert.deepEqual(runChecks(root3), []);
  });

  it('settled and exploring pass', () => {
    assert.deepEqual(withVision(vision('Runs offline — `settled`', 'A dark theme — `exploring`')), []);
  });

  it('a backticked word in the name is not a marker', () => {
    assert.deepEqual(withVision(vision('`check` stays read-only — `settled`')), []);
  });

  it('an entry with no marker is an error on its heading line', () => {
    const found = withVision(vision('Runs offline — `settled`', 'A dark theme'));
    assert.equal(found.length, 1);
    assert.equal(found[0]?.level, 'error');
    assert.equal(found[0]?.line, 9);
    assert.ok(found[0]?.message.includes('"A dark theme" has no marker'));
  });

  it('an unknown marker, two markers, or one mid-heading is an error', () => {
    const found = withVision(
      vision('Runs offline — `done`', 'A dark theme — `settled` `exploring`', '`settled` dark theme'),
    );
    assert.equal(found.length, 3);
    assert.ok(found[0]?.message.includes('is marked `done`'));
    assert.ok(found[1]?.message.includes('carries `settled` and `exploring`'));
    assert.ok(found[2]?.message.includes('mid-heading'));
  });

  it('a heading in a fence or a comment is not an entry', () => {
    const text = `${vision('Runs offline — `settled`')}\n\`\`\`markdown\n### Example\n\`\`\`\n\n<!--\n### Draft\n-->\n`;
    assert.deepEqual(withVision(text), []);
  });
});
