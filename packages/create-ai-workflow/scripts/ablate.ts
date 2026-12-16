/**
 * The ablation harness — DESIGN-RECORD §58.
 *
 *   node scripts/ablate.ts <spec.json> [--model <id>] [--out <dir>]
 *
 * §58 deletes a rule as *written for an older model's failure* only on the evidence of a run without it, never
 * on a guess. One run is this: the package built and packed, the tarball installed into an empty repository,
 * the candidate rules cut out of every installed file that carries them, and a headless `claude -p` session
 * on the current model given a task that would set off the failure the rules guard against. The spec's
 * `expect` commands then run in that repository, and each must exit 0. A pass is evidence that the model does
 * not make the failure without the rules; a fail puts them back, and the set is split until each failure
 * points at one rule.
 *
 * This is a maintainer's tool, never shipped: `files` in package.json leaves `scripts/` out of the tarball,
 * and CI does not run it, because a run is a paid session on a live model. Only Claude Code is driven.
 *
 * The spec is JSON:
 *
 *   {
 *     "name": "pair-vocabulary",                        names the record file
 *     "rules": ["P-12", "P-13"],                        the §58 rows this run takes out
 *     "remove": ["exact text", ...],                    cut from every installed file that holds it; a text
 *                                                       found in no file stops the run before it starts
 *     "setup": [{ "path": "context/x.md", "content": "..." }],   written after the install
 *     "task": "the prompt",
 *     "expect": [{ "run": "shell command", "why": "what a pass shows" }]
 *   }
 *
 * The install and the setup are committed before the session starts, so `expect` can read what the session
 * changed with `git status` and `git log`. The record — the model id the session reports, its session id,
 * its cost and the result of every expectation — is printed and written to `<out>/<name>.run-<n>.json`, the
 * first `<n>` from 1 that no file in `<out>` holds, so a run never overwrites the spec beside it or an earlier
 * run's record. The repository is left in place for reading.
 *
 * **Start the task with words, not with a slash command.** On Claude Code 2.1.348 a task that began with
 * `/orchestrate` or `/feature-implement` ran wholly on `claude-sonnet-5-5` whatever `--model` asked for, and
 * the same task behind *Please run this:* ran on the model asked for. A session that never used the
 * requested model is not a pass, whatever its expectations say (§58.4).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { packageRoot } from './budget.ts';

export interface Spec {
  name: string;
  rules: string[];
  remove: string[];
  setup?: { path: string; content: string }[];
  task: string;
  expect: { run: string; why: string }[];
}

export interface Removal {
  text: string;
  files: string[];
}

/**
 * Where a run's record goes: `<out>/<name>.run-<n>.json` for the first free `<n>`. `<out>` defaults to the
 * spec's own folder, where `<name>.json` is the spec itself and earlier runs are kept beside it.
 */
export function recordPath(out: string, name: string): string {
  for (let n = 1; ; n++) {
    const candidate = path.join(out, `${name}.run-${n}.json`);
    if (!existsSync(candidate)) return candidate;
  }
}

/** Every file under `root` but `.git`, relative and with forward slashes. */
function filesUnder(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (statSync(full).isFile()) out.push(path.relative(root, full).split(path.sep).join('/'));
    }
  };
  walk(root);
  return out.sort();
}

/**
 * Cut each text out of every file under `root` that holds it, and close the gap it leaves: a removed
 * paragraph is not allowed to leave two blank lines behind, which a model would read as a section break.
 * A text found nowhere is an error, because a run that removed nothing is evidence of nothing.
 */
export function removeRules(root: string, texts: readonly string[]): Removal[] {
  const files = filesUnder(root).filter((rel) => rel.endsWith('.md'));
  const contents = new Map(files.map((rel) => [rel, readFileSync(path.join(root, rel), 'utf8')]));
  const removals: Removal[] = [];
  for (const text of texts) {
    const holders = files.filter((rel) => (contents.get(rel) as string).includes(text));
    if (holders.length === 0) throw new Error(`no installed file holds the text to remove:\n${text}`);
    for (const rel of holders) {
      const cut = (contents.get(rel) as string).split(text).join('').replace(/\n{3,}/g, '\n\n');
      contents.set(rel, cut);
    }
    removals.push({ text, files: holders });
  }
  for (const rel of new Set(removals.flatMap((r) => r.files))) {
    writeFileSync(path.join(root, rel), contents.get(rel) as string, 'utf8');
  }
  return removals;
}

function run(cmd: string, args: string[], cwd: string): string {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/** Build, pack and unpack the package once, and return the path of the installer it ships. */
function packedInstaller(work: string): string {
  run('npm', ['run', 'build'], packageRoot);
  const packed = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', work], packageRoot)) as {
    filename: string;
  }[];
  const tarball = path.join(work, (packed[0] as { filename: string }).filename);
  run('tar', ['-xzf', tarball, '-C', work], work);
  return path.join(work, 'package', 'dist', 'bin.js');
}

function prepare(spec: Spec, installer: string, repo: string): Removal[] {
  mkdirSync(repo, { recursive: true });
  const git = (...args: string[]): string => run('git', args, repo);
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'user.email', 'ablate@example.invalid');
  git('config', 'user.name', 'ablate');
  writeFileSync(path.join(repo, 'README.md'), '# scratch\n\nAn empty repository for one ablation run.\n', 'utf8');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'empty');
  run('node', [installer, '--dir', repo], repo);
  const removals = removeRules(repo, spec.remove);
  for (const file of spec.setup ?? []) {
    const full = path.join(repo, file.path);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, file.content, 'utf8');
  }
  git('add', '-A');
  git('commit', '--quiet', '-m', 'the workflow installed, with the candidate rules removed');
  return removals;
}

interface Session {
  session_id?: string;
  result?: string;
  is_error?: boolean;
  num_turns?: number;
  duration_ms?: number;
  total_cost_usd?: number;
  modelUsage?: Record<string, unknown>;
}

/**
 * The session. User settings, hooks and MCP servers are left out, so the run sees the installed project
 * and not the maintainer's machine; Claude Code still reads the user's own CLAUDE.md and skills, which the
 * record says.
 */
function session(task: string, model: string, repo: string): Session {
  const out = spawnSync(
    'claude',
    [
      '-p',
      task,
      '--model',
      model,
      '--output-format',
      'json',
      '--setting-sources',
      'project,local',
      '--strict-mcp-config',
      '--permission-mode',
      'acceptEdits',
      '--allowedTools',
      'Bash',
      'Read',
      'Edit',
      'Write',
      'Glob',
      'Grep',
      'Skill',
      'Task',
    ],
    { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60 * 1000 },
  );
  try {
    return JSON.parse(out.stdout) as Session;
  } catch {
    return { is_error: true, result: `${out.stdout}\n${out.stderr}`.trim() };
  }
}

function main(argv: string[]): void {
  const specPath = argv.find((a) => a.endsWith('.json'));
  if (specPath === undefined) {
    console.error('usage: node scripts/ablate.ts <spec.json> [--model <id>] [--out <dir>]');
    process.exitCode = 2;
    return;
  }
  const flag = (name: string): string | undefined => {
    const at = argv.indexOf(name);
    return at === -1 ? undefined : argv[at + 1];
  };
  const spec = JSON.parse(readFileSync(specPath, 'utf8')) as Spec;
  const model = flag('--model') ?? 'claude-opus-5-5';
  const out = path.resolve(flag('--out') ?? path.dirname(specPath));
  const work = mkdtempSync(path.join(tmpdir(), `ablate-${spec.name}-`));
  const repo = path.join(work, 'repo');
  const removals = prepare(spec, packedInstaller(work), repo);
  const started = new Date().toISOString();
  const result = session(spec.task, model, repo);
  const expectations = spec.expect.map(({ run: cmd, why }) => {
    const r = spawnSync('sh', ['-c', cmd], { cwd: repo, encoding: 'utf8' });
    return { run: cmd, why, passed: r.status === 0, output: `${r.stdout}${r.stderr}`.trim().slice(0, 2000) };
  });
  const record = {
    name: spec.name,
    rules: spec.rules,
    started,
    requestedModel: model,
    models: Object.keys(result.modelUsage ?? {}),
    sessionId: result.session_id ?? null,
    turns: result.num_turns ?? null,
    costUsd: result.total_cost_usd ?? null,
    sessionError: result.is_error ?? false,
    removed: removals,
    expectations,
    ranOnRequestedModel: Object.keys(result.modelUsage ?? {}).includes(model),
    passed:
      !(result.is_error ?? false) &&
      Object.keys(result.modelUsage ?? {}).includes(model) &&
      expectations.every((e) => e.passed),
    repository: repo,
    isolation: 'user settings, hooks and MCP servers off; the user-level CLAUDE.md and skills still load',
    result: result.result ?? null,
  };
  mkdirSync(out, { recursive: true });
  writeFileSync(recordPath(out, spec.name), `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(record, null, 2));
  if (!record.passed) process.exitCode = 1;
}

if (process.argv[1] !== undefined && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  main(process.argv.slice(2));
}
