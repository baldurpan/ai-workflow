import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { recordPath, removeRules } from '../scripts/ablate.ts';

/**
 * §58. A run is evidence only if the rules it claims to have removed were removed, from every copy an agent
 * could read: a skill ships to `.claude/` and to `.agents/`, and a rule left in one tree is a rule the run
 * still had. The sessions themselves are paid and never run here.
 */
describe('the harness removes a rule from every installed copy, or refuses to run', () => {
  let root: string;
  const write = (rel: string, text: string): void => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text, 'utf8');
  };
  const read = (rel: string): string => readFileSync(path.join(root, rel), 'utf8');

  before(() => {
    root = mkdtempSync(path.join(tmpdir(), 'aiw-ablate-'));
    write('.claude/skills/x/SKILL.md', 'Keep this.\n\nDrop this rule.\n\nKeep that.\n');
    write('.agents/skills/x/SKILL.md', 'Keep this.\n\nDrop this rule.\n\nKeep that.\n');
    write('context/other.md', 'Nothing to drop.\n');
    write('.git/info/kept.md', 'Drop this rule.\n');
  });
  after(() => rmSync(root, { recursive: true, force: true }));

  it('cuts it from both skill trees, and from nothing else', () => {
    const [removal] = removeRules(root, ['Drop this rule.']);
    assert.deepEqual(removal?.files, ['.agents/skills/x/SKILL.md', '.claude/skills/x/SKILL.md']);
    assert.equal(read('context/other.md'), 'Nothing to drop.\n');
    assert.equal(read('.git/info/kept.md'), 'Drop this rule.\n', '.git is not the installed workflow');
  });

  it('closes the gap, so a removed paragraph leaves no section break behind', () => {
    assert.equal(read('.claude/skills/x/SKILL.md'), 'Keep this.\n\nKeep that.\n');
  });

  it('refuses a text no file holds: a run that removed nothing is evidence of nothing', () => {
    assert.throws(() => removeRules(root, ['Not in any file.']), /no installed file holds/);
  });
});

describe('a run record never overwrites the spec it was read from, or an earlier run', () => {
  let out: string;
  before(() => {
    out = mkdtempSync(path.join(tmpdir(), 'aiw-ablate-out-'));
    writeFileSync(path.join(out, 'pair-ledger.json'), '{}\n', 'utf8');
  });
  after(() => rmSync(out, { recursive: true, force: true }));

  it('takes the first free run number beside the spec', () => {
    assert.equal(recordPath(out, 'pair-ledger'), path.join(out, 'pair-ledger.run-1.json'));
    writeFileSync(path.join(out, 'pair-ledger.run-1.json'), '{}\n', 'utf8');
    assert.equal(recordPath(out, 'pair-ledger'), path.join(out, 'pair-ledger.run-2.json'));
  });
});
