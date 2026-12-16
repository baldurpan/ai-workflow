/**
 * The prose budget — DESIGN-RECORD §24.5.
 *
 *   npm run budget:report   what every command loads, every file against its limit, and every skill's
 *                           instructions against §52's
 *   npm run budget:relock   write back the limits that have fallen, and only those
 *   npm run budget:report -- --since <ref>
 *                           bytes and instructions per file and per area, at <ref> and now, for every
 *                           markdown file the package ships, `standards/` included (§57)
 *
 * `--relock` lowers a limit and can never raise one. A raise is typed by hand, with a `why` naming the
 * section of DESIGN-RECORD.md that justifies it — a budget a script can raise is a budget that
 * regenerates itself out of existence, which is what §24.2 watched happen to §17.2's cut.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const packageRoot = path.resolve(fileURLToPath(import.meta.url), '..', '..');
export const templatesDir = path.join(packageRoot, 'templates');
export const budgetPath = path.join(packageRoot, 'templates.budget.json');
export const designRecordPath = path.join(packageRoot, '..', '..', 'DESIGN-RECORD.md');

export interface Entry {
  limit: number;
  why: string;
}

export interface Budget {
  note: string;
  slack: number;
  /**
   * `always-loaded` also carries `instructions` (§53): the instructions its files put in front of every
   * command, ratcheted like a skill body's count — it may only fall, and only by relock.
   */
  ceilings: Record<string, Entry & { files?: string[]; instructions?: number }>;
  /**
   * §52: a limit on the instructions in each file a skill can load — the body, which every invocation reads,
   * and each branch file beside it (§54). `over` holds the files that were past it when it was set, each at
   * its count then: those may only fall, and leave the list once they are under.
   */
  instructions: Entry & { slack: number; over: Record<string, number> };
  files: Record<string, Entry>;
}

/** Round up to the next 512 bytes. A limit is the line a file is already at, not a target. */
export const lock = (size: number): number => Math.ceil(size / 512) * 512;

/**
 * Files whose prose a command reads. `standards/` is left out: it is reference content a phase loads row by row
 * through the conditional table, and §25 leaves budgeting it as a separate decision.
 */
export function ourTemplates(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(templatesDir, full).split(path.sep).join('/'));
    }
  };
  walk(templatesDir);
  return out.filter((rel) => rel.endsWith('.md') && !rel.startsWith('standards/')).sort();
}

export const sizeOf = (rel: string): number => statSync(path.join(templatesDir, rel)).size;

export const readBudget = (): Budget => JSON.parse(readFileSync(budgetPath, 'utf8')) as Budget;

/** The `§N` and `§N.M` sections DESIGN-RECORD.md actually has, so a `why` cannot cite a missing one. */
export function recordSections(): Set<string> {
  const text = readFileSync(designRecordPath, 'utf8');
  return new Set([...text.matchAll(/^#{2,3} (\d+(?:\.\d+)?)[.\s]/gm)].map((m) => m[1] as string));
}

/**
 * What a command loads before it opens a source file, derived from the links its body carries rather
 * than from a list somebody keeps. A tool-owned file a command tells you to read is a markdown link; one
 * it only names in passing — the project's own `roadmap.md`, or a path it hands to a subagent — is bare
 * backticks. §17.1's table went stale against the files it measured; a derived one cannot.
 */
export function readSets(): { command: string; files: string[] }[] {
  const ours = new Set(ourTemplates());
  const block = 'blocks/agents-block.md';
  return readdirSync(path.join(templatesDir, 'skills'))
    .sort()
    .map((name) => {
      const body = readFileSync(path.join(templatesDir, 'skills', name, 'SKILL.md'), 'utf8');
      const linked = [...body.matchAll(/]\(\.\.\/\.\.\/\.\.\/context\/([a-z-]+(?:\.notes)?\.md)\)/g)].map(
        (m) => m[1] as string,
      );
      // The block's first instruction is to read workflow.md before any command, so it is in every set
      // whether or not the body links it too (§57.5: a body's own *Read workflow.md* line went).
      const files = [block, `skills/${name}/SKILL.md`];
      for (const name of [...new Set(['workflow.md', ...linked])].sort()) {
        const stub = `stubs/${name}`;
        files.push(ours.has(stub) ? stub : `context/${name}`);
      }
      return { command: `/${name}`, files: files.filter((rel) => ours.has(rel)) };
    });
}

export const totalOf = (files: readonly string[]): number =>
  files.reduce((sum, rel) => sum + sizeOf(rel), 0);

/**
 * How many instructions a markdown file puts in front of a model — DESIGN-RECORD §52. One per sentence of
 * prose, one per list item and one per table row, with the frontmatter, headings, code fences and a
 * table's separator line left out. A sentence of reasoning counts as much as a sentence of command: both
 * compete for the same attention, and telling them apart is a judgement a test cannot make. So this is
 * an upper bound on the instructions in the sense Dex Horthy used, measured the same way every time.
 */
export function instructionsOf(text: string): number {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^```[\s\S]*?^```$/gm, '');
  const units: string[] = [];
  for (const block of body.split(/\n\s*\n/)) {
    let unit: string[] = [];
    const flush = (): void => {
      if (unit.length > 0) units.push(unit.join(' '));
      unit = [];
    };
    for (const line of block.split('\n')) {
      if (/^#{1,6} /.test(line)) flush();
      else if (/^\s*\|/.test(line)) {
        flush();
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(line)) units.push(line);
      } else if (/^\s*(?:[-*]|\d+\.) /.test(line)) {
        flush();
        unit.push(line);
      } else unit.push(line);
    }
    flush();
  }
  return units.reduce((sum, unit) => {
    const sentences = unit
      .replace(/`[^`]*`/g, 'code')
      .split(/[.!?](?=["*)_]*(?:\s|$))/)
      .filter((s) => /[A-Za-z]/.test(s));
    return sum + Math.max(sentences.length, /[A-Za-z]/.test(unit) ? 1 : 0);
  }, 0);
}

export const instructionsIn = (rel: string): number =>
  instructionsOf(readFileSync(path.join(templatesDir, rel), 'utf8'));

/** Every skill's files, the body first: what each command can load, and which of it loads every time. */
export function skillFiles(): { command: string; body: string; branches: string[] }[] {
  return readdirSync(path.join(templatesDir, 'skills'))
    .sort()
    .map((name) => ({
      command: `/${name}`,
      body: `skills/${name}/SKILL.md`,
      branches: ourTemplates().filter((rel) => rel.startsWith(`skills/${name}/`) && !rel.endsWith('/SKILL.md')),
    }));
}

function report(): void {
  const budget = readBudget();
  const rows = ourTemplates().map((rel) => ({
    rel,
    size: sizeOf(rel),
    limit: budget.files[rel]?.limit,
  }));
  const pad = Math.max(...rows.map((r) => r.rel.length));
  console.log('file'.padEnd(pad), '    bytes', '    limit', '  left');
  for (const { rel, size, limit } of rows.sort((a, b) => b.size - a.size)) {
    const left = limit === undefined ? 'UNBUDGETED' : String(limit - size);
    console.log(rel.padEnd(pad), String(size).padStart(9), String(limit ?? '—').padStart(9), left.padStart(7));
  }
  console.log('\nwhat a command loads before it opens a source file:\n');
  for (const { command, files } of readSets()) {
    console.log(`${command.padEnd(20)} ${String(totalOf(files)).padStart(8)}  ${files.length} files`);
  }
  console.log(
    `\nalways loaded: ${totalOf(budget.ceilings['always-loaded']?.files ?? [])}` +
      `  ·  our templates: ${totalOf(ourTemplates())} across ${ourTemplates().length} files`,
  );
  const { limit, over } = budget.instructions;
  console.log(
    `\ninstructions — every file a skill loads against ${limit}; the body loads every time, a branch file only` +
      ' where its branch applies:\n',
  );
  const mark = (rel: string, count: number): string =>
    count > limit ? `  OVER, may not pass ${over[rel] ?? limit}` : '';
  for (const { command, body, branches } of skillFiles()) {
    const count = instructionsIn(body);
    console.log(`${command.padEnd(20)} ${String(count).padStart(5)}${mark(body, count)}`);
    for (const rel of branches) {
      const count = instructionsIn(rel);
      console.log(`  ${path.basename(rel).padEnd(18)} ${String(count).padStart(5)}${mark(rel, count)}`);
    }
  }
  const always = budget.ceilings['always-loaded'];
  console.log(
    `\nalways loaded: ${alwaysLoadedInstructions(budget)} instructions, against a ceiling of ${always?.instructions ?? '—'}`,
  );
  for (const rel of always?.files ?? []) console.log(`  ${rel.padEnd(22)} ${String(instructionsIn(rel)).padStart(5)}`);
}

/** What every command reads before its own body, counted the way a body is — §53. */
export const alwaysLoadedInstructions = (budget: Budget): number =>
  (budget.ceilings['always-loaded']?.files ?? []).reduce((n, rel) => n + instructionsIn(rel), 0);

function relock(): void {
  const budget = readBudget();
  const refused: string[] = [];
  const lowered: string[] = [];
  for (const rel of ourTemplates()) {
    const size = sizeOf(rel);
    const entry = budget.files[rel];
    if (entry === undefined) {
      budget.files[rel] = { limit: lock(size), why: 'TODO — name the DESIGN-RECORD section' };
      lowered.push(`${rel} added at ${lock(size)}`);
      continue;
    }
    if (size > entry.limit) {
      refused.push(`${rel} is ${size - entry.limit} over its limit of ${entry.limit}`);
      continue;
    }
    if (lock(size) < entry.limit) {
      lowered.push(`${rel} ${entry.limit} → ${lock(size)}`);
      entry.limit = lock(size);
    }
  }
  const always = budget.ceilings['always-loaded'];
  if (always !== undefined) {
    const size = totalOf(always.files ?? []);
    if (size <= always.limit && lock(size) < always.limit) {
      lowered.push(`always-loaded ${always.limit} → ${lock(size)}`);
      always.limit = lock(size);
    }
    if (always.instructions !== undefined) {
      const count = alwaysLoadedInstructions(budget);
      if (count > always.instructions) {
        refused.push(`always-loaded has ${count} instructions, ${count - always.instructions} past its ${always.instructions}`);
      } else if (count < always.instructions) {
        lowered.push(`always-loaded ${always.instructions} → ${count} instructions`);
        always.instructions = count;
      }
    }
  }
  const all = budget.ceilings['our-templates'];
  if (all !== undefined) {
    const size = totalOf(ourTemplates());
    if (size <= all.limit && lock(size) < all.limit) {
      lowered.push(`our-templates ${all.limit} → ${lock(size)}`);
      all.limit = lock(size);
    }
  }
  const instructions = budget.instructions;
  for (const [rel, recorded] of Object.entries(instructions.over)) {
    const count = instructionsIn(rel);
    if (count > recorded) refused.push(`${rel} has ${count} instructions, ${count - recorded} past its ${recorded}`);
    else if (count <= instructions.limit) {
      lowered.push(`${rel} is under ${instructions.limit} instructions at ${count}, and leaves the over list`);
      delete instructions.over[rel];
    } else if (count < recorded) {
      lowered.push(`${rel} ${recorded} → ${count} instructions`);
      instructions.over[rel] = count;
    }
  }
  budget.files = Object.fromEntries(Object.entries(budget.files).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(budgetPath, `${JSON.stringify(budget, null, 2)}\n`, 'utf8');
  for (const line of lowered) console.log(`lowered  ${line}`);
  for (const line of refused) console.log(`REFUSED  ${line}`);
  if (refused.length > 0) {
    console.log(
      '\nThis script only lowers. Raising a limit is a decision: write the section of DESIGN-RECORD.md\n' +
        'that justifies it, then type the new number and name that section in the entry\'s `why`.',
    );
    process.exitCode = 1;
  }
  if (lowered.length === 0 && refused.length === 0) console.log('every limit is already at its floor');
}

/** One file's prose at two points: `null` where it did not exist at that point. */
export interface Change {
  rel: string;
  area: string;
  before: { bytes: number; instructions: number } | null;
  after: { bytes: number; instructions: number } | null;
}

/**
 * The area a template belongs to, as §57 reports it: the folder under `templates/`, with `claude/agents` and
 * `blocks/agents-block.md` named for what they are rather than for the folder that holds them.
 */
export function areaOf(rel: string): string {
  if (rel === 'blocks/agents-block.md') return 'AGENTS.md block';
  if (rel.startsWith('claude/agents/')) return 'claude/agents';
  return rel.split('/')[0] as string;
}

/** Every markdown file in two snapshots of `templates/`, measured the same way at both — §57. */
export function compare(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): Change[] {
  const measure = (text: string | undefined) =>
    text === undefined ? null : { bytes: Buffer.byteLength(text, 'utf8'), instructions: instructionsOf(text) };
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((rel) => rel.endsWith('.md'))
    .sort()
    .map((rel) => ({ rel, area: areaOf(rel), before: measure(before.get(rel)), after: measure(after.get(rel)) }));
}

/** The shipped markdown now, `standards/` included: `ourTemplates()` leaves it out, and §57 sorts it too. */
export function templatesNow(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.md')) {
        out.set(path.relative(templatesDir, full).split(path.sep).join('/'), readFileSync(full, 'utf8'));
      }
    }
  };
  walk(templatesDir);
  return out;
}

/** The same files as they were at a git ref, read with `git show`, so the working tree is never touched. */
export function templatesAt(ref: string): Map<string, string> {
  const git = (...args: string[]): string =>
    execFileSync('git', args, { cwd: packageRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  // `ls-tree` given a path prints names relative to the working directory, and `./` makes `show` read
  // them the same way, so this works from the package root whatever the repository around it is called.
  const out = new Map<string, string>();
  for (const line of git('ls-tree', '-r', '--name-only', ref, '--', 'templates').split('\n')) {
    if (line.endsWith('.md')) out.set(line.slice('templates/'.length), git('show', `${ref}:./${line}`));
  }
  return out;
}

function since(ref: string): void {
  const changes = compare(templatesAt(ref), templatesNow());
  const fmt = (m: Change['before']): string =>
    m === null ? '—'.padStart(16) : `${String(m.bytes).padStart(8)} ${String(m.instructions).padStart(6)}`;
  const delta = (c: Change): string => {
    const b = c.before ?? { bytes: 0, instructions: 0 };
    const a = c.after ?? { bytes: 0, instructions: 0 };
    const sign = (n: number): string => (n > 0 ? `+${n}` : String(n));
    return `${sign(a.bytes - b.bytes).padStart(8)} ${sign(a.instructions - b.instructions).padStart(6)}`;
  };
  const moved = changes.filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after));
  const pad = Math.max(4, ...moved.map((c) => c.rel.length));
  console.log(`since ${ref}: every shipped markdown file that changed — bytes and instructions, before and after\n`);
  console.log('file'.padEnd(pad), '  before   instr', '   after   instr', '  Δbytes  Δinstr');
  for (const c of moved) console.log(c.rel.padEnd(pad), fmt(c.before), fmt(c.after), delta(c));
  const sum = (rows: Change[], at: 'before' | 'after') =>
    rows.reduce(
      (t, c) => ({ bytes: t.bytes + (c[at]?.bytes ?? 0), instructions: t.instructions + (c[at]?.instructions ?? 0) }),
      { bytes: 0, instructions: 0 },
    );
  const areas = [...new Set(changes.map((c) => c.area))].sort();
  const apad = Math.max(...areas.map((a) => a.length), 'always-loaded pair'.length, 'all'.length);
  console.log('\nper area\n');
  console.log('area'.padEnd(apad), '  before   instr', '   after   instr', '  Δbytes  Δinstr');
  const row = (name: string, rows: Change[]): void => {
    const c: Change = { rel: name, area: name, before: sum(rows, 'before'), after: sum(rows, 'after') };
    console.log(name.padEnd(apad), fmt(c.before), fmt(c.after), delta(c));
  };
  for (const area of areas) row(area, changes.filter((c) => c.area === area));
  const pair = new Set(readBudget().ceilings['always-loaded']?.files ?? []);
  row('always-loaded pair', changes.filter((c) => pair.has(c.rel)));
  row('all', changes);
}

if (process.argv[1] !== undefined && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const at = process.argv.indexOf('--since');
  if (process.argv.includes('--relock')) relock();
  else if (at !== -1) {
    const ref = process.argv[at + 1];
    if (ref === undefined || ref.startsWith('--')) {
      console.error('--since needs a git ref, such as a commit or a tag');
      process.exitCode = 2;
    } else since(ref);
  } else report();
}
