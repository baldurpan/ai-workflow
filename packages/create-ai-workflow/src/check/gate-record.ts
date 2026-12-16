import { spawnSync } from 'node:child_process';
import { UserError } from '../log.ts';

/**
 * *Gate 1 leaves a record* in `context/gates.md`, read from git rather than by an agent reading `git log`
 * against the paragraph. Every commit in `<base>..HEAD` that is not a merge and not named as exempt carries
 * `Gate-1:` lines with every exit `0`, and any `Gate-1-Tree:` lines include the commit's own tree.
 */

export interface Commit {
  sha: string;
  tree: string;
  subject: string;
  message: string;
}

export interface Failure {
  commit: Commit;
  reasons: string[];
}

const GATE_LINE = /^\s*Gate-1:\s*(.*?)\s*$/;
const TREE_PREFIX = /^\s*Gate-1-Tree:/i;
const TREE_LINE = /^\s*Gate-1-Tree:\s*([0-9a-f]+)\s*$/i;
const EXIT = /^(.*?)\s+exit\s+(-?\d+)$/;
const SKIPPED = /^(.*?)\s+skipped\b/;
/** An exit code anywhere in a line that did not end in one: `Test exit 1, rest skipped` is not a skip. */
const ANY_EXIT = /\bexit\s+-?\d+/;

/** What is wrong with one commit's record; empty when it passes. */
export function recordProblems(message: string, tree: string): string[] {
  const reasons: string[] = [];
  let gateLines = 0;
  const trees: string[] = [];

  for (const line of message.split('\n')) {
    const gate = GATE_LINE.exec(line);
    if (gate) {
      gateLines += 1;
      const body = gate[1] as string;
      const exit = EXIT.exec(body);
      if (exit) {
        if (exit[2] !== '0') reasons.push(`\`Gate-1: ${body}\` — a section that did not exit 0`);
        continue;
      }
      if (SKIPPED.test(body) && !ANY_EXIT.test(body)) continue;
      reasons.push(`\`Gate-1: ${body}\` — neither \`exit <code>\` nor \`skipped\``);
      continue;
    }
    if (TREE_PREFIX.test(line)) {
      // An unreadable tree line must not pass as no tree line: that would turn off the rewrite check.
      const treeLine = TREE_LINE.exec(line);
      if (treeLine) trees.push((treeLine[1] as string).toLowerCase());
      else reasons.push(`\`${line.trim()}\` — not a tree hash`);
    }
  }

  if (gateLines === 0) reasons.push('no `Gate-1:` lines — Gate 1 left no record on it');
  if (trees.length > 0 && !trees.some((t) => tree.startsWith(t) && t.length >= 7)) {
    reasons.push(
      `its tree ${tree.slice(0, 12)} is not in its \`Gate-1-Tree:\` lines — rewritten since Gate 1 ran`,
    );
  }
  return reasons;
}

function git(root: string, args: string[]): string {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw new UserError(`could not run git: ${result.error.message}`);
  if (result.status !== 0) {
    throw new UserError(`\`git ${args.join(' ')}\` failed: ${result.stderr.trim() || `exit ${result.status}`}`);
  }
  return result.stdout;
}

function resolve(root: string, rev: string, what: string): string {
  const result = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${rev}^{commit}`], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new UserError(
      `${what} \`${rev}\` is not a commit here.` +
        (what === 'base' ? ' Fetch the remote first, and name its default branch, such as `origin/main`.' : ''),
    );
  }
  return result.stdout.trim();
}

const FIELD = '\x1f';
const RECORD = '\x1e';

/** The commits the push would publish, oldest first: `<base>..HEAD`, merges and the exempt left out. */
export function commitsToCheck(root: string, base: string, exempt: string[]): Commit[] {
  resolve(root, 'HEAD', 'HEAD');
  const baseSha = resolve(root, base, 'base');
  const skip = new Set(exempt.map((rev) => resolve(root, rev, 'exempt commit')));
  const out = git(root, [
    'log',
    '--no-merges',
    '--reverse',
    `--format=%H${FIELD}%T${FIELD}%s${FIELD}%B${RECORD}`,
    `${baseSha}..HEAD`,
  ]);
  return out
    .split(RECORD)
    .map((chunk) => chunk.replace(/^\n/, ''))
    .filter((chunk) => chunk.length > 0)
    .map((chunk) => {
      const [sha, tree, subject, message] = chunk.split(FIELD) as [string, string, string, string];
      return { sha, tree, subject, message };
    })
    .filter((commit) => !skip.has(commit.sha));
}

export function gateRecordFailures(root: string, base: string, exempt: string[]): {
  checked: Commit[];
  failures: Failure[];
} {
  const checked = commitsToCheck(root, base, exempt);
  const failures = checked
    .map((commit) => ({ commit, reasons: recordProblems(commit.message, commit.tree) }))
    .filter((f) => f.reasons.length > 0);
  return { checked, failures };
}
