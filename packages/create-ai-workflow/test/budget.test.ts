import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  alwaysLoadedInstructions,
  areaOf,
  type Budget,
  compare,
  instructionsIn,
  instructionsOf,
  lock,
  ourTemplates,
  readBudget,
  readSets,
  recordSections,
  sizeOf,
  skillFiles,
  templatesDir,
  totalOf,
} from '../scripts/budget.ts';

/**
 * The prose budget — DESIGN-RECORD §24.5, and §24.2 for why it exists. §17.2 cut 30,756 bytes out of the
 * per-phase read with nothing holding the line, and 39% of it was back sixteen days later with every
 * addition recorded and none of them summed. A ban is only real if a test enforces it.
 */
const budget: Budget = readBudget();
const cited = (why: string): string | undefined => /§(\d+(?:\.\d+)?)/.exec(why)?.[1];

describe('every file whose prose we ship has a limit', () => {
  it('nothing is unbudgeted', () => {
    const missing = ourTemplates().filter((rel) => budget.files[rel] === undefined);
    assert.deepEqual(missing, [], `add these to templates.budget.json:\n  ${missing.join('\n  ')}`);
  });

  it('nothing in the budget has been deleted or renamed', () => {
    const ours = new Set(ourTemplates());
    const stale = Object.keys(budget.files).filter((rel) => !ours.has(rel));
    assert.deepEqual(stale, [], `remove these from templates.budget.json:\n  ${stale.join('\n  ')}`);
  });
});

describe('a limit is a round number, so a raise shows up as one in the diff', () => {
  it('every one is on a 512-byte boundary', () => {
    for (const [rel, entry] of Object.entries(budget.files)) {
      assert.equal(entry.limit, lock(entry.limit), `${rel}'s limit is not on a 512-byte boundary`);
    }
  });
});

describe('no file is over its limit', () => {
  for (const rel of ourTemplates()) {
    it(rel, () => {
      const { limit } = budget.files[rel] as { limit: number };
      const size = sizeOf(rel);
      assert.ok(
        size <= limit,
        `${rel} is ${size} bytes, ${size - limit} over its limit of ${limit}. Say it in fewer words, ` +
          'move what only one command needs into that command (§24.9), or raise the limit by hand with a ' +
          '`why` naming the section of DESIGN-RECORD.md that justifies it.',
      );
    });
  }
});

describe('a cut is locked in by the commit that earns it', () => {
  // The ratchet, and the half §17.2 did not have. A limit left far above the file is slack the next
  // paragraph spends, which is exactly how the cut came back.
  for (const rel of ourTemplates()) {
    it(rel, () => {
      const { limit } = budget.files[rel] as { limit: number };
      const size = sizeOf(rel);
      assert.ok(
        size > limit - budget.slack,
        `${rel} is ${limit - size} bytes under its limit of ${limit}. Run \`npm run budget:relock\` and ` +
          'commit the lower number with the change that earned it.',
      );
    });
  }
});

describe('a limit names the decision behind it', () => {
  // A generated budget file is too easy to regenerate. The script only ever lowers; a raise is typed, and
  // a raise with no reason is the failure this catches.
  const sections = recordSections();

  it('DESIGN-RECORD.md has sections to cite', () => {
    assert.ok(sections.size > 50, `found ${sections.size}`);
  });

  for (const [name, entry] of [
    ...Object.entries(budget.files),
    ...Object.entries(budget.ceilings),
    ['instructions', budget.instructions] as const,
  ]) {
    it(name, () => {
      const section = cited(entry.why);
      assert.ok(section !== undefined, `${name}'s \`why\` names no § of DESIGN-RECORD.md: "${entry.why}"`);
      assert.ok(
        sections.has(section),
        `${name} cites §${section}, which DESIGN-RECORD.md does not have`,
      );
    });
  }
});

describe('the two ceilings per-file limits cannot hold', () => {
  it('the always-loaded pair — the only bytes every command pays', () => {
    const entry = budget.ceilings['always-loaded'] as { limit: number; files: string[] };
    const size = totalOf(entry.files);
    assert.ok(size <= entry.limit, `${size} bytes against ${entry.limit}`);
    assert.ok(size > entry.limit - budget.slack, `${entry.limit - size} under — relock`);
  });

  it('every template whose prose is ours, summed', () => {
    const entry = budget.ceilings['our-templates'] as { limit: number };
    const size = totalOf(ourTemplates());
    assert.ok(size <= entry.limit, `${size} bytes against ${entry.limit}`);
    assert.ok(size > entry.limit - budget.slack, `${entry.limit - size} under — relock`);
  });
});

describe('what a command loads is derived from what it links', () => {
  // The read set behind §24.1's table. §17.1's was written out by hand and was 15% stale sixteen days
  // later; this one is recomputed from the skills, so it cannot be.
  const sets = readSets();

  it('every command has one, and it holds the block and its own body', () => {
    assert.equal(sets.length, 10);
    for (const { command, files } of sets) {
      assert.ok(files.includes('blocks/agents-block.md'), `${command} loads the block`);
      assert.ok(
        files.some((rel) => rel.endsWith('SKILL.md')),
        `${command} loads its own body`,
      );
    }
  });

  it('every command reads the file that holds the rules', () => {
    // §58.5: what puts workflow.md in front of every command is the block, not a line in each body.
    const block = readFileSync(path.join(templatesDir, 'blocks/agents-block.md'), 'utf8').replace(/\s+/g, ' ');
    assert.match(block, /Read \[`context\/workflow\.md`\]\(context\/workflow\.md\) before using any command/);
    for (const { command, files } of sets) {
      assert.ok(files.includes('context/workflow.md'), `${command} links workflow.md`);
    }
  });

  it('the floor under every command is the always-loaded pair', () => {
    const floor = totalOf(['blocks/agents-block.md', 'context/workflow.md']);
    for (const { command, files } of sets) {
      assert.ok(totalOf(files) >= floor, `${command} is below the floor, which cannot happen`);
    }
  });
});

describe('how instructions are counted', () => {
  // §52. One way, every time, so that two counts compare. A sentence of reasoning counts the same as a
  // sentence of command — both are read, and telling them apart is not something a test can do.
  it('one per sentence of prose', () => {
    assert.equal(instructionsOf('Read the file. Then stop! Is it there?\n'), 3);
    assert.equal(instructionsOf('A path like `a.b` or §6.2 is not a sentence break.\n'), 1);
  });

  it('one per list item and per table row, with or without a full stop', () => {
    assert.equal(instructionsOf('- first\n- second. And more\n  wrapped.\n'), 3);
    assert.equal(instructionsOf('| A | B |\n|---|---|\n| one | two |\n| three | four |\n'), 3);
  });

  it('frontmatter, headings and code are not instructions', () => {
    const text = '---\nname: x\ndescription: "One. Two."\n---\n\n# Title\n\n## 1. Step\n\n```\nrun this. and this.\n```\n\nDo it.\n';
    assert.equal(instructionsOf(text), 1);
  });
});

describe('every file a skill loads is under the instruction budget, or only falls toward it', () => {
  // §52. The body is what every invocation reads; a file beside it loads only where its branch applies,
  // and the report prints those so a heavy branch is in view. Dex Horthy puts the point past which
  // attention to instructions degrades at 150–200, so a body stays at or under 150.
  const { limit, slack, over } = budget.instructions;

  for (const { command, body } of skillFiles()) {
    it(command, () => {
      const count = instructionsIn(body);
      const allowed = over[body] ?? limit;
      assert.ok(
        count <= allowed,
        `${body} has ${count} instructions against ${allowed}. Move a branch — what only some invocations ` +
          'act on — into a file beside the body that it names and says when to read (§52), or say it in ' +
          'fewer sentences.',
      );
    });
  }

  for (const { branches } of skillFiles()) {
    for (const rel of branches) {
      // §54. A branch file is read whole once its branch applies, beside the body, so the same line holds
      // it: a branch that grows past it splits again, the way parallel.md's shared-path rules did.
      it(rel, () => {
        const count = instructionsIn(rel);
        const allowed = over[rel] ?? limit;
        assert.ok(
          count <= allowed,
          `${rel} has ${count} instructions against ${allowed}. Move what only some of its readers act on ` +
            'into a file beside it that it names and says when to read (§52, §54), or say it in fewer sentences.',
        );
      });
    }
  }

  it('the list of files over it only shrinks', () => {
    // §52 set the list at three bodies, and §54 (AIW-23) took all three under. A file may leave the list;
    // none may join it, so it stays empty.
    const was: string[] = [];
    for (const rel of Object.keys(over)) assert.ok(was.includes(rel), `${rel} joined the over list`);
  });

  for (const [rel, recorded] of Object.entries(over)) {
    it(`${rel} is still over, and a cut is locked in`, () => {
      const count = instructionsIn(rel);
      assert.ok(recorded > limit, `${rel} is recorded at ${recorded}, which is not over ${limit} — remove it`);
      assert.ok(
        count > limit,
        `${rel} is down to ${count}, under ${limit}. Run \`npm run budget:relock\` to take it off the list.`,
      );
      assert.ok(
        count > recorded - slack,
        `${rel} is ${recorded - count} instructions under its recorded ${recorded}. Run ` +
          '`npm run budget:relock` and commit the lower number with the change that earned it.',
      );
    });
  }
});

describe('the always-loaded pair has an instruction ceiling beside its byte ceiling', () => {
  // §53. A body under 150 bounds what one command adds; the block and `workflow.md` are read before every
  // body, by every command, so their count is the floor under all of them. It is ratcheted like a body on
  // the over list: it may not pass the recorded number, and a cut is locked in by the change that earns it.
  const always = budget.ceilings['always-loaded'];
  const { slack } = budget.instructions;

  it('it has one, and is under it', () => {
    assert.ok(always?.instructions !== undefined, 'always-loaded has no instructions ceiling');
    const count = alwaysLoadedInstructions(budget);
    assert.ok(
      count <= always.instructions,
      `the always-loaded pair has ${count} instructions against ${always.instructions}. Move what only the ` +
        'commands that act on it need into a file those commands link (§53), or raise the ceiling by hand ' +
        'with a `why` naming the section of DESIGN-RECORD.md that justifies it.',
    );
  });

  it('a cut is locked in', () => {
    const count = alwaysLoadedInstructions(budget);
    assert.ok(
      count > (always?.instructions ?? 0) - slack,
      `the always-loaded pair is ${(always?.instructions ?? 0) - count} instructions under its ceiling. Run ` +
        '`npm run budget:relock` and commit the lower number with the change that earned it.',
    );
  });
});

describe('the gates are read only by the commands that run one, or push what one gated', () => {
  // §53. The gate contract and the defect contract were a third of `workflow.md`'s instructions, paid on
  // every invocation of every command, and six of the ten never run a gate. They live in `gates.md`, which
  // a command loads by linking it.
  const readers = readSets()
    .filter(({ files }) => files.includes('context/gates.md'))
    .map(({ command }) => command);

  it('exactly these four link it', () => {
    assert.deepEqual(readers, ['/feature-close', '/feature-implement', '/orchestrate', '/release']);
  });

  it('and workflow.md keeps the standing rule, not a second copy', () => {
    const workflow = readFileSync(path.join(templatesDir, 'context/workflow.md'), 'utf8');
    assert.match(workflow, /^## The gates$/m, 'the heading stays where every command looks');
    assert.match(workflow, /\[`gates\.md`\]\(gates\.md\)/, 'and points at the file that holds them');
    for (const moved of [/\*\*Gate 1 — verification\.\*\*/, /^## What happens to a defect the gate found$/m, /^### `notes\.md`$/m]) {
      assert.doesNotMatch(workflow, moved, `workflow.md still carries ${String(moved)}`);
    }
  });
});

describe('--since measures every shipped markdown file at two points, the same way at both', () => {
  // §58. The text-debt pass reports each phase as bytes and instructions per file and per area, before and
  // after, so a cut is a number and not a claim. The expected values are counted by hand from the inputs.
  const before = new Map([
    ['context/workflow.md', 'Read the file. Then stop.\n'],
    ['standards/a.md', '- one\n- two\n'],
    ['skills/x/gone.md', 'Do it.\n'],
  ]);
  const after = new Map([
    ['context/workflow.md', 'Read the file.\n'],
    ['standards/a.md', '- one\n- two\n'],
    ['skills/x/new.md', 'One. Two. Three.\n'],
    ['claude/hooks/guard.sh', 'echo not markdown\n'],
  ]);
  const rows = new Map(compare(before, after).map((c) => [c.rel, c]));

  it('a changed file is measured before and after', () => {
    assert.deepEqual(rows.get('context/workflow.md')?.before, { bytes: 26, instructions: 2 });
    assert.deepEqual(rows.get('context/workflow.md')?.after, { bytes: 15, instructions: 1 });
  });

  it('standards/ is measured, though the byte budget leaves it out', () => {
    assert.deepEqual(rows.get('standards/a.md')?.after, { bytes: 12, instructions: 2 });
  });

  it('a deleted file has nothing after, and a new one nothing before', () => {
    assert.equal(rows.get('skills/x/gone.md')?.after, null);
    assert.equal(rows.get('skills/x/new.md')?.before, null);
    assert.equal(rows.get('skills/x/new.md')?.after?.instructions, 3);
  });

  it('only markdown is prose', () => {
    assert.equal(rows.has('claude/hooks/guard.sh'), false);
  });

  it('the areas are the ones §58 reports', () => {
    assert.equal(areaOf('blocks/agents-block.md'), 'AGENTS.md block');
    assert.equal(areaOf('claude/agents/reviewer.agent.md'), 'claude/agents');
    assert.equal(areaOf('context/gates.md'), 'context');
    assert.equal(areaOf('skills/onboard/ask-git.md'), 'skills');
  });
});
