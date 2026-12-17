import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import ts from 'typescript';
import { findIndexTable, generateIndexTable } from '../src/commands/standards-add.ts';
import { parseTables } from '../src/check/markdown.ts';
import { managedFiles, readTemplate, undotted } from '../src/layout.ts';
import { exists, templatesDir, toPosix, walk } from '../src/paths.ts';

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'aiw-standards-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  return root;
}

// Whether line `at` of a code block sits in the example a `// BAD` marker heads (`// ❌ BAD` too). The marker
// covers that example and nothing after it: the example ends where the next one starts, at a blank line before
// an unindented line, or at an unindented comment that follows code. So whatever heads the corrected half — a
// `// GOOD`, some other word, or no comment at all — the code after a BAD example is judged. A `// GOOD` marker
// ends it at any indent, so two members of one class body can be contrasted.
function underBadMarker(lines: string[], at: number): boolean {
  for (let i = at; i >= 0; i--) {
    const line = lines[i] ?? '';
    if (/^\s*\/\/[^\w\n]*BAD\b/.test(line)) return true;
    if (/^\s*\/\/[^\w\n]*GOOD\b/.test(line)) return false;
    if (i < at && line.trim() === '' && /^\S/.test(lines[i + 1] ?? '')) return false;
    const prev = lines[i - 1];
    if (line.startsWith('//') && prev !== undefined && prev.trim() !== '' && !/^\s*\/\//.test(prev)) return false;
  }
  return false;
}

const CONFORMING = `# Standards

| If the task involves… | Load… |
|---|---|
| Any task | [\`philosophy/core.md\`](philosophy/core.md) |
| TypeScript | [\`typescript/rules.md\`](typescript/rules.md) |
`;

describe('the conditional-loading table is the interface', () => {
  it('accepts a table whose every target resolves', () => {
    const root = tree({
      'README.md': CONFORMING,
      'philosophy/core.md': '#\n',
      'typescript/rules.md': '#\n',
    });
    const found = findIndexTable(CONFORMING, root);
    assert.deepEqual(found, { rows: 2, missing: [] });
    rmSync(root, { recursive: true, force: true });
  });

  it('reports targets the table names but the tree does not have', () => {
    const root = tree({ 'README.md': CONFORMING, 'philosophy/core.md': '#\n' });
    assert.deepEqual(findIndexTable(CONFORMING, root)?.missing, ['typescript/rules.md']);
    rmSync(root, { recursive: true, force: true });
  });

  it('finds no table in a README that has none — the caller then refuses or generates', () => {
    const root = tree({ 'README.md': '# Standards\n\nJust prose.\n' });
    assert.equal(findIndexTable('# Standards\n\nJust prose.\n', root), null);
    rmSync(root, { recursive: true, force: true });
  });

  it('ignores a table that carries no links, so a prose table is not mistaken for the index', () => {
    const readme = '| A | B |\n|---|---|\n| one | two |\n| three | four |\n';
    const root = tree({ 'README.md': readme });
    assert.equal(findIndexTable(readme, root), null);
    rmSync(root, { recursive: true, force: true });
  });

  it('generates a navigable table from a directory structure', () => {
    const root = tree({
      'README.md': '# S\n',
      'php/rules.md': '#\n',
      'typescript/rules.md': '#\n',
      'typescript/naming.md': '#\n',
    });
    const generated = generateIndexTable(root);
    const table = parseTables(generated)[0];
    assert.ok(table);
    assert.deepEqual(table.header, ['If the task involves…', 'Load…']);
    assert.deepEqual(
      table.rows.map((r) => r.cells[0]),
      ['php', 'typescript'],
    );
    assert.equal(findIndexTable(generated, root)?.missing.length, 0);
    rmSync(root, { recursive: true, force: true });
  });

  it("the bundled default's own table resolves — the skills point at it by name", () => {
    const readme = readTemplate('standards/README.md');
    const found = findIndexTable(readme, path.join(templatesDir, 'standards'));
    assert.ok(found, 'the bundled README has a conditional-loading table');
    assert.deepEqual(found.missing, [], 'every file it names ships');
    assert.ok(found.rows > 10);
  });

  it('restores the dotfile npm cannot publish, so the tree matches the ref it claims', () => {
    const dests = managedFiles(['claude']).map((f) => f.dest);
    assert.ok(dests.includes('context/standards/templates/.gitignore'));
    assert.ok(!dests.some((d) => d.includes('_dot_')));
    assert.equal(undotted('templates/_dot_gitignore'), 'templates/.gitignore');
    assert.equal(undotted('typescript/rules.md'), 'typescript/rules.md');
  });

  it('installs no file a tool would auto-discover as its own config', () => {
    const dests = managedFiles(['claude']).map((f) => f.dest);
    assert.ok(dests.includes('context/standards/templates/biome-example.json'));
    assert.ok(
      !dests.some((d) => path.basename(d) === 'biome.json'),
      'a vendored biome.json configures Biome for the files beside it, in every project this installs into',
    );
  });

  // §25: this tree is edited here and has no upstream. A `.source` marker would claim a ref nothing moves,
  // and a link to the retired repository sends an agent to a copy that is behind this one.
  it('has no upstream — no origin marker, and no link to the repository it used to be copied from', () => {
    assert.ok(!exists(path.join(templatesDir, 'standards', '.source')));
    const pointing = walk(templatesDir)
      .map(toPosix)
      .filter((rel) => readTemplate(rel).includes('github.com/baldurpan/ai-engineering-standards'));
    assert.deepEqual(pointing, []);
  });

  // 0.20.1 corrected ten references to a scope that no longer exists — `@northguild/gmt` and
  // `@northguild/worktree` were still written as `@burglekitt/*`, so every link and import in
  // `tooling/dates.md`, `tooling/ci.md` and `docs/SPEC.md` was dead. Upstream kept the old name for two
  // further releases, which made this the one correction a faithful re-vendor would silently undo: copy the
  // tree over, and the dead scope is back in every install with nothing to catch it. Upstream is fixed as
  // of c39e58b, so this now asserts agreement rather than a divergence — and it is the assertion, not the
  // agreement, that keeps the next re-vendor honest.
  it('names no package scope that was renamed away, however the tree was last vendored', () => {
    const stale = walk(path.join(templatesDir, 'standards'))
      .filter((rel) => /\.(md|json|ts|tsx|js)$/.test(rel))
      .filter((rel) => readTemplate(`standards/${toPosix(rel)}`).includes('burglekitt'));
    assert.deepEqual(stale, [], 'the standards tree points at @northguild, not the old @burglekitt scope');
  });

  // `tooling/dates.md` bans the `Date` object outright and names the lint plugin that enforces it. The ban
  // held in that one file while six others handed a `Date` out — `z.coerce.date()` in three schema docs and
  // the good example, `Date` as a type in `typescript/rules.md` — and the conditional-loading table sent a
  // forms or validation task to every one of them except `dates.md`. A doc that contradicts the rule is
  // worse than a missing doc, because the examples are what gets copied.
  it('contradicts its own Date ban in no code example — prose may name the banned forms, code may not', () => {
    const offenders: string[] = [];
    for (const rel of walk(path.join(templatesDir, 'standards'))) {
      const posix = toPosix(rel);
      if (!/\.(md|ts|tsx|js)$/.test(posix)) continue;
      // dates.md states the ban, so it is the one file that may write the banned forms out in full.
      if (posix === 'tooling/dates.md') continue;
      const text = readTemplate(`standards/${posix}`);
      // Only what an agent would copy counts: fenced blocks in markdown, the whole of a code file. Prose
      // that forbids `z.coerce.date()` has to be able to say `z.coerce.date()`.
      const code = posix.endsWith('.md')
        ? [...text.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((m) => m[1]).join('\n')
        : text;
      for (const [pattern, label] of [
        [/z\.coerce\.date\(/, 'z.coerce.date()'],
        [/z\.date\(/, 'z.date()'],
        [/new Date\(/, 'new Date()'],
        [/\bDate\.(now|parse|UTC)\(/, 'a Date static'],
        [/:\s*Date[;,\s)\]}]/, 'Date as a type'],
      ] as const) {
        if (pattern.test(code)) offenders.push(`${posix} — ${label}`);
      }
    }
    assert.deepEqual(offenders, [], 'no code example outside tooling/dates.md writes a banned Date form');
  });

  // Re-vendoring is a copy, and a copy silently reverts whatever this repository changed downstream. It
  // happened: `tooling/biome.md` points at `templates/biome-example.json` because a vendored `biome.json`
  // would configure Biome for every file beside it, and copying upstream's file back over put three links
  // to a name that does not exist here. Nothing noticed, because `links.test.ts` excludes this tree as
  // third-party. Resolving the links is the cheapest check that would have.
  it('has no relative link pointing at a file the bundled tree does not have', () => {
    const standards = path.join(templatesDir, 'standards');
    const broken: string[] = [];
    for (const rel of walk(standards)) {
      const posix = toPosix(rel);
      if (!/\.(md|tsx?|js)$/.test(posix)) continue;
      const dir = path.posix.dirname(posix);
      for (const [, target] of readTemplate(`standards/${posix}`).matchAll(/\]\(([^)]+)\)/g)) {
        const [file] = (target ?? '').split('#');
        if (!file || /^(https?:|mailto:)/.test(file)) continue;
        const resolved = path.posix.normalize(path.posix.join(dir, file));
        if (!exists(path.join(standards, resolved))) broken.push(`${posix} → ${target}`);
      }
    }
    assert.deepEqual(broken, [], 'every relative link inside the bundled standards resolves');
  });

  // Both shipped tsconfigs set `erasableSyntaxOnly`, and `typescript/error-handling.md` still recommended
  // error classes with parameter properties (`constructor(message: string, readonly statusCode: number)`),
  // which that flag rejects — the tree's own example did not compile under the tree's own config (AIW-34).
  // Reading for it is how it was missed, so this compiles every TypeScript block with the flag on. A block
  // may show the rejected syntax only in the example a `// BAD` marker heads, which is how `rules.md` shows `enum`.
  it('recommends no syntax its own tsconfig rejects under erasableSyntaxOnly', () => {
    const NOT_ERASABLE = 1294; // "This syntax is not allowed when 'erasableSyntaxOnly' is enabled."
    const dir = mkdtempSync(path.join(tmpdir(), 'aiw-erasable-'));
    // A `ts` fence is written both ways, because fences say `ts` over JSX often enough, and read as TypeScript
    // a JSX tag is an angle-bracket assertion, which this flag rejects too. Such a block is judged as TSX
    // when it does not parse as TypeScript; one that does is judged as what its fence says.
    const blocks: { origin: string; lines: string[]; variants: string[] }[] = [];
    try {
      for (const rel of walk(path.join(templatesDir, 'standards'))) {
        const posix = toPosix(rel);
        if (!/\.(md|tsx?)$/.test(posix)) continue;
        const text = readTemplate(`standards/${posix}`);
        const found = posix.endsWith('.md')
          ? [...text.matchAll(/^```(ts|tsx|typescript)\b[^\n]*\n([\s\S]*?)^```/gm)].map((m) => ({
              code: m[2] ?? '',
              line: text.slice(0, m.index).split('\n').length + 1,
              exts: m[1] === 'tsx' ? ['tsx'] : ['ts', 'tsx'],
            }))
          : [{ code: text, line: 1, exts: [posix.endsWith('.tsx') ? 'tsx' : 'ts'] }];
        for (const { code, line, exts } of found) {
          const variants = exts.map((ext) => path.join(dir, `b${blocks.length}.${ext}`));
          for (const file of variants) writeFileSync(file, code, 'utf8');
          blocks.push({ origin: `${posix}:${line}`, lines: code.split('\n'), variants });
        }
      }
      const program = ts.createProgram(
        blocks.flatMap((b) => b.variants),
        {
          erasableSyntaxOnly: true,
          noEmit: true,
          noResolve: true,
          skipLibCheck: true,
          types: [],
          jsx: ts.JsxEmit.Preserve,
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          moduleDetection: ts.ModuleDetectionKind.Force,
        },
      );
      const offenders: string[] = [];
      for (const block of blocks) {
        const sources = block.variants.map((file) => program.getSourceFile(file)).filter((s) => s !== undefined);
        const source = sources.find((s) => program.getSyntacticDiagnostics(s).length === 0) ?? sources.at(-1);
        assert.ok(source, `${block.origin} was compiled`);
        for (const diagnostic of program.getSemanticDiagnostics(source)) {
          if (diagnostic.code !== NOT_ERASABLE || diagnostic.start === undefined) continue;
          const at = source.getLineAndCharacterOfPosition(diagnostic.start).line;
          if (underBadMarker(block.lines, at)) continue;
          offenders.push(`${block.origin} (block line ${at + 1}): ${block.lines[at]?.trim()}`);
        }
      }
      assert.deepEqual([...offenders], [], 'no code example outside a // BAD marker uses non-erasable syntax');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // `typescript/error-handling.md` declares `ValidationError(message, fields)` under Custom Error Classes, and
  // its Result Pattern called it with the message alone (AIW-37). Each block was valid on its own, so the
  // syntax check above could not see it; copied together they did not compile. This compiles the two blocks
  // as one file, with what they leave undeclared stubbed as `any`, so only the blocks' own disagreements count.
  it('error-handling.md uses its error classes the way it declares them', () => {
    const text = readTemplate('standards/typescript/error-handling.md');
    const block = (heading: string): string => {
      const match = new RegExp(`^## ${heading}\\n[\\s\\S]*?^\`\`\`ts\\n([\\s\\S]*?)^\`\`\``, 'm').exec(text);
      assert.ok(match?.[1], `error-handling.md has a ts block under "## ${heading}"`);
      return match[1];
    };
    const code = [
      'declare const z: any;',
      'declare const userSchema: any;',
      'type User = unknown;',
      block('Custom Error Classes'),
      block('Result Pattern \\(Optional\\)'),
    ].join('\n');
    const dir = mkdtempSync(path.join(tmpdir(), 'aiw-error-handling-'));
    try {
      const file = path.join(dir, 'error-handling.ts');
      writeFileSync(file, code, 'utf8');
      const program = ts.createProgram([file], {
        strict: true,
        noEmit: true,
        noResolve: true,
        skipLibCheck: true,
        types: [],
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleDetection: ts.ModuleDetectionKind.Force,
      });
      const diagnostics = ts
        .getPreEmitDiagnostics(program)
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
      assert.deepEqual(diagnostics, [], 'the Custom Error Classes and Result Pattern blocks compile together');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exempts only the example a // BAD marker heads, however the next one is introduced', () => {
    const cases: [string, boolean][] = [
      ['// BAD\nenum A {}', true],
      ['// ❌ BAD — old style\nenum A {}', true],
      ['// BAD\nclass X {\n  a = 1;\n\n  constructor(public x: number) {}\n}', true],
      ['// BAD\nenum A {}\n\nenum B {}', false],
      ['// BAD\nenum A {}\n\n// ✅ instead\nenum B {}', false],
      ['// BAD\nenum A {}\n// DO\nenum B {}', false],
      ['// BAD\n// @ts-ignore\nenum A {}', true],
      ['class X {\n  // BAD\n  constructor(public x: number) {}\n\n  // GOOD\n  constructor(y: number) {}\n}', false],
      ['class X {\n  // BAD\n  constructor(public x: number) {}\n  // ✅ GOOD\n  constructor(y: number) {}\n}', false],
      ['enum A {}', false],
    ];
    for (const [code, exempt] of cases) {
      const lines = code.split('\n');
      assert.equal(underBadMarker(lines, lines.findLastIndex((l) => /enum|constructor/.test(l))), exempt, code);
    }
  });
});
