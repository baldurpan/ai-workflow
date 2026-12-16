import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { gateRecordFailures, recordProblems } from '../src/check/gate-record.ts';
import { parseArgs, main } from '../src/cli.ts';
import { checkGateRecord } from '../src/commands/check.ts';
import { UserError } from '../src/log.ts';

/**
 * AIW-32. *Gate 1 leaves a record* in `context/gates.md`, run as `check --gate-record <base>` before
 * `/feature-close` or `/orchestrate --pr` pushes, against throwaway repositories.
 */
const scratch = mkdtempSync(path.join(tmpdir(), 'aiw-gate-record-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

const PASSING = ['Gate-1: Lint exit 0', 'Gate-1: Test exit 0', 'Gate-1: check exit 0'];

let repos = 0;

function repo() {
  const dir = path.join(scratch, `repo-${++repos}`);
  mkdirSync(dir);
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: dir, env: gitEnv, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const write = (name: string, content: string) => writeFileSync(path.join(dir, name), content);
  /** Stages `name`, then commits it with `lines` under the subject; `tree` adds `Gate-1-Tree:`. */
  const commit = (name: string, content: string, lines: string[], tree = true) => {
    write(name, content);
    git('add', '-A');
    const record = [...lines];
    if (tree) record.push(`Gate-1-Tree: ${git('write-tree')}`);
    git('commit', '-q', '-m', `change ${name}`, '-m', record.join('\n'));
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q', '-b', 'main');
  write('base.txt', 'base\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  git('branch', 'origin-main');
  git('checkout', '-q', '-b', 'feature');
  const failures = (exempt: string[] = []) =>
    gateRecordFailures(dir, 'origin-main', exempt).failures.map((f) => f.commit.sha);
  return { dir, git, write, commit, failures };
}

describe('a commit passes with a whole record', () => {
  it('passes Gate-1 lines that all exit 0 and a tree line naming its own tree', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', PASSING);
    r.commit('b.txt', 'b\n', PASSING);
    const { checked, failures } = gateRecordFailures(r.dir, 'origin-main', []);
    assert.equal(checked.length, 2);
    assert.deepEqual(failures, []);
  });

  it('passes a skipped section, with or without a reason after it', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', ['Gate-1: Lint exit 0', 'Gate-1: Build skipped', 'Gate-1: check skipped (no manifest)']);
    assert.deepEqual(r.failures(), []);
  });

  it('passes the user-commits record, which has no tree line', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', PASSING, false);
    assert.deepEqual(r.failures(), []);
  });

  it('passes an empty range', () => {
    const r = repo();
    const { checked, failures } = gateRecordFailures(r.dir, 'origin-main', []);
    assert.equal(checked.length, 0);
    assert.deepEqual(failures, []);
  });
});

describe('a commit fails, and is named', () => {
  it('fails a commit made by hand, with no Gate-1 lines', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', PASSING);
    const hand = r.commit('b.txt', 'b\n', [], false);
    assert.deepEqual(r.failures(), [hand]);
  });

  it('fails a section that exited non-zero', () => {
    const r = repo();
    const bad = r.commit('a.txt', 'a\n', ['Gate-1: Lint exit 0', 'Gate-1: Test exit 1']);
    assert.deepEqual(r.failures(), [bad]);
    assert.match(recordProblems('Gate-1: Test exit 1', '0'.repeat(40)).join('\n'), /Test exit 1/);
  });

  it('fails a Gate-1 line it cannot read', () => {
    assert.match(recordProblems('Gate-1: Test passed', '0'.repeat(40)).join('\n'), /neither/);
  });

  it('fails a skip that carries an exit code', () => {
    assert.match(recordProblems('Gate-1: Test exit 1, rest skipped', '0'.repeat(40)).join('\n'), /neither/);
  });

  it('fails a Gate-1-Tree line it cannot read, rather than treating it as absent', () => {
    const tree = 'a'.repeat(40);
    for (const line of ['Gate-1-Tree: `aaaaaaaa`', 'Gate-1-Tree: aaaaaaaa (staged)', 'Gate-1-Tree: zzzzzzz']) {
      assert.match(recordProblems(`Gate-1: Lint exit 0\n${line}`, tree).join('\n'), /not a tree hash/, line);
    }
    assert.deepEqual(recordProblems('Gate-1: Lint exit 0\nGate-1-Tree: aaaaaaaa', tree), []);
  });

  it('fails an amend that changed what the commit holds', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', PASSING);
    r.write('a.txt', 'amended\n');
    r.git('add', '-A');
    r.git('commit', '-q', '--amend', '--no-edit');
    assert.deepEqual(r.failures(), [r.git('rev-parse', 'HEAD')]);
  });

  it('fails every commit a rebase onto a moved base rewrote, and names them', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', PASSING);
    r.commit('b.txt', 'b\n', PASSING);
    r.git('checkout', '-q', 'origin-main');
    r.write('moved.txt', 'moved\n');
    r.git('add', '-A');
    r.git('commit', '-q', '-m', 'the base moved');
    r.git('checkout', '-q', 'feature');
    r.git('rebase', '-q', 'origin-main');
    const rewritten = r.git('rev-list', '--reverse', 'origin-main..HEAD').split('\n');
    assert.deepEqual(r.failures(), rewritten);
  });
});

describe('what the rule leaves out', () => {
  it('passes an in-place squash, which keeps every line and the last tree', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', PASSING);
    r.commit('b.txt', 'b\n', PASSING);
    const message = r.git('log', '--format=%B', 'origin-main..HEAD');
    r.git('reset', '-q', '--soft', 'origin-main');
    r.git('commit', '-q', '-m', message);
    assert.deepEqual(r.failures(), []);
  });

  it('leaves out a merge of the default branch, and keeps every record whole', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', PASSING);
    r.git('checkout', '-q', 'origin-main');
    r.write('moved.txt', 'moved\n');
    r.git('add', '-A');
    r.git('commit', '-q', '-m', 'the base moved');
    r.git('checkout', '-q', 'feature');
    r.git('merge', '-q', '--no-edit', 'origin-main');
    r.git('branch', '-f', 'origin-main', 'HEAD^2');
    assert.deepEqual(r.failures(), []);
  });

  it('leaves out a commit named with --exempt, and only that one', () => {
    const r = repo();
    r.commit('a.txt', 'a\n', PASSING);
    const retirement = r.commit('b.txt', 'b\n', [], false);
    const bump = r.commit('c.txt', 'c\n', [], false);
    assert.deepEqual(r.failures([retirement]), [bump]);
    assert.deepEqual(r.failures([retirement, bump]), []);
  });

  it('reads only commits not on the base', () => {
    const r = repo();
    r.git('checkout', '-q', 'origin-main');
    r.commit('upstream.txt', 'u\n', [], false);
    r.git('checkout', '-q', 'feature');
    r.git('rebase', '-q', 'origin-main');
    r.commit('a.txt', 'a\n', PASSING);
    assert.deepEqual(r.failures(), []);
  });
});

describe('the command', () => {
  it('exits 1 naming the failing commit, and 0 once it passes', () => {
    const r = repo();
    const hand = r.commit('a.txt', 'a\n', [], false);
    assert.equal(checkGateRecord(r.dir, 'origin-main', []), 1);
    assert.equal(checkGateRecord(r.dir, 'origin-main', [hand]), 0);
  });

  it('refuses a base that is not a commit, saying to fetch', () => {
    const r = repo();
    assert.throws(() => checkGateRecord(r.dir, 'origin/main', []), (e: unknown) =>
      e instanceof UserError && /Fetch the remote/.test(e.message),
    );
  });

  it('parses --gate-record and a repeated --exempt', () => {
    const args = parseArgs(['check', '--gate-record', 'origin/main', '--exempt', 'HEAD', '--exempt', 'HEAD~1']);
    assert.equal(args.command, 'check');
    assert.equal(args.gateRecord, 'origin/main');
    assert.deepEqual(args.exempt, ['HEAD', 'HEAD~1']);
  });

  it('refuses --gate-record with no base, and --exempt without --gate-record', async () => {
    assert.throws(() => parseArgs(['check', '--gate-record']), UserError);
    assert.throws(() => parseArgs(['check', '--gate-record', '--exempt']), UserError);
    await assert.rejects(main(['check', '--exempt', 'HEAD', '--dir', scratch]), UserError);
  });
});
