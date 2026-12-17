import path from 'node:path';
import { gateRecordFailures } from '../check/gate-record.ts';
import { runChecks, trackingAnswer } from '../check/rules.ts';
import { CONTEXT_DIR } from '../layout.ts';
import { bold, dim, green, info, red, UserError, yellow } from '../log.ts';
import { exists } from '../paths.ts';

/**
 * Reports structural breakage and nothing else. It never writes — there is no `--fix`, because the moment
 * it can repair a ledger, a program's edit competes with a hand edit. Gate 1 runs it as a section (§58.3),
 * and every workflow answer is still read from the ledger, never from it.
 */
export function check(root: string): number {
  if (!exists(path.join(root, CONTEXT_DIR))) {
    throw new UserError(
      `no ${CONTEXT_DIR}/ in ${root} — nothing to check.\n` +
        '  Run `npx @baldurpan/create-ai-workflow` to install the overlay.',
    );
  }

  const problems = runChecks(root);
  const errors = problems.filter((p) => p.level === 'error');
  const notes = problems.filter((p) => p.level === 'note');

  if (problems.length === 0) {
    // Under the tracker answer the backlog and its plans are not files, but context/vision.md still is
    // (§64.1) and was checked when present.
    if (trackingAnswer(root) === 'tracker') {
      info(
        exists(path.join(root, CONTEXT_DIR, 'vision.md'))
          ? `${green('ok')} vision is structurally sound — the backlog and its plans are in the tracker`
          : `${green('ok')} nothing structural to check — the backlog and its plans are in the tracker`,
      );
      return 0;
    }
    info(`${green('ok')} roadmap, plans, history and vision are structurally sound`);
    return 0;
  }

  for (const problem of problems) {
    const marker = problem.level === 'error' ? red('error') : yellow('note ');
    const where = problem.line ? `${problem.file}:${problem.line}` : problem.file;
    info(`${marker} ${bold(where)}`);
    info(`      ${problem.message}`);
    info(`      ${dim(problem.rule)}`);
    info();
  }

  const parts: string[] = [];
  if (errors.length) parts.push(`${errors.length} error${errors.length === 1 ? '' : 's'}`);
  if (notes.length) parts.push(`${notes.length} note${notes.length === 1 ? '' : 's'}`);
  info(parts.join(', '));
  if (errors.length === 0) {
    info(dim('Notes do not fail the check — nothing here is structurally broken.'));
  }
  if (notes.length > 0) {
    info(dim('A note is a finding about the work, not about the documents. Nothing here is repaired by an edit.'));
  }

  return errors.length > 0 ? 1 : 0;
}

/**
 * *Gate 1 leaves a record* in `context/gates.md`, run before `/feature-close` or `/orchestrate --pr`
 * pushes. Reads only git, so it needs no `context/`. Exit 0 when every commit passes, 1 naming the ones
 * that do not; the override and the re-run after a rebase stay with the agent and the user.
 */
export function checkGateRecord(root: string, base: string, exempt: string[]): number {
  const { checked, failures } = gateRecordFailures(root, base, exempt);

  if (failures.length === 0) {
    const n = checked.length;
    info(
      n === 0
        ? `${green('ok')} no commits to check in ${base}..HEAD`
        : `${green('ok')} ${n} commit${n === 1 ? '' : 's'} in ${base}..HEAD carr${n === 1 ? 'ies' : 'y'} a passing Gate 1 record`,
    );
    return 0;
  }

  for (const { commit, reasons } of failures) {
    info(`${red('error')} ${bold(commit.sha.slice(0, 12))} ${commit.subject}`);
    for (const reason of reasons) info(`      ${reason}`);
    info();
  }
  const n = failures.length;
  info(`${n} of ${checked.length} commit${checked.length === 1 ? '' : 's'} in ${base}..HEAD without a passing Gate 1 record`);
  info(dim('Stop before pushing and name these commits; an override is the user\'s. See *Gate 1 leaves a record* in context/gates.md.'));
  return 1;
}
