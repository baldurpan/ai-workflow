import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { designRecordPath } from '../scripts/budget.ts';
import { install } from '../src/commands/install.ts';
import { templatesDir } from '../src/paths.ts';

/**
 * §59. The script Gate 2 opens with, run the way `context/gates.md` runs it: `sh`, from inside the
 * repository, with an optional base. Every comment the change added that carries no URL is printed as
 * `<path>:<line>: <text>`, and the exit code is the verdict.
 */
const script = path.join(templatesDir, 'context/comment-check.sh');
const scratch = mkdtempSync(path.join(tmpdir(), 'aiw-comments-'));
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

let repos = 0;

function repo(files: Record<string, string> = {}) {
  const dir = path.join(scratch, `repo-${++repos}`);
  mkdirSync(dir);
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: dir, env: gitEnv, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const write = (name: string, content: string) => {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), content);
  };
  git('init', '-q', '-b', 'main');
  for (const [name, content] of Object.entries(files)) write(name, content);
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', 'base');
  const check = (...args: string[]) => checkIn({}, ...args);
  const checkIn = (env: Record<string, string>, ...args: string[]) => {
    const result = spawnSync('sh', [script, ...args], { cwd: dir, env: { ...gitEnv, ...env }, encoding: 'utf8' });
    return { status: result.status, lines: result.stdout.split('\n').filter(Boolean), stderr: result.stderr };
  };
  return { dir, git, write, check, checkIn };
}

describe('the comment check reports what the change added', () => {
  it('reports an added comment with no URL, by path and line, and exits 1', () => {
    const r = repo({ 'src/a.ts': 'const a = 1;\n' });
    r.write('src/a.ts', 'const a = 1;\n// the principled fix is longer\nconst b = 2;\n');
    const result = r.check();
    assert.equal(result.status, 1);
    assert.deepEqual(result.lines, ['src/a.ts:2: the principled fix is longer']);
  });

  it('passes a comment that carries an http(s) URL, and exits 0 with nothing printed', () => {
    const r = repo({ 'src/a.ts': 'const a = 1;\n' });
    r.write('src/a.ts', 'const a = 1;\n// https://github.com/upstream/lib/issues/12\nconst b = 2;\n');
    assert.deepEqual(r.check(), { status: 0, lines: [], stderr: '' });
  });

  it('does not report a comment already in the code on a line the change left alone', () => {
    const r = repo({ 'src/a.ts': '// an old explanation\nconst a = 1;\n' });
    r.write('src/a.ts', '// an old explanation\nconst a = 1;\nconst b = 2;\n');
    assert.deepEqual(r.check().lines, []);
  });

  it('reads consecutive line comments as one, so a URL on any of its lines carries all of them', () => {
    const r = repo({ 'a.py': 'x = 1\n' });
    r.write('a.py', 'x = 1\n# https://bugs.python.org/issue1\n# and the second line of it\ny = 2\n\n# a new one\nz = 3\n');
    assert.deepEqual(r.check().lines, ['a.py:6: a new one']);
  });

  it('reads two block comments as two, even on adjacent lines', () => {
    const r = repo({ 'a.css': '' });
    r.write('a.css', '/* https://example.com/spec */\n/* no link here */\na { color: red; }\n');
    assert.deepEqual(r.check().lines, ['a.css:2: no link here']);
  });

  it('reports a block comment at its first line, by the first line that says anything', () => {
    const r = repo({ 'a.ts': '' });
    r.write('a.ts', 'const a = 1;\n/*\n * Explains the workaround.\n */\nfunction f() {}\n');
    assert.deepEqual(r.check().lines, ['a.ts:2: Explains the workaround.']);
  });

  it('reports a trailing comment on a code line', () => {
    const r = repo({ 'run.sh': '' });
    r.write('run.sh', 'echo "$#" ${#x}\ncp a b # for now\n');
    assert.deepEqual(r.check().lines, ['run.sh:2: for now']);
  });
});

describe('what the comment check does not count as a comment', () => {
  it('passes directives a tool reads, a shebang and a license header', () => {
    const r = repo({ 'a.ts': '', 'b.py': '', 'c.go': '', 'd.rb': '' });
    r.write(
      'a.ts',
      [
        '/*! SPDX-License-Identifier: MIT */',
        '// eslint-disable-next-line no-console -- the reason goes here',
        '// @ts-expect-error the reason goes here',
        '// biome-ignore lint/style: the reason goes here',
        '/// <reference types="node" />',
        '/** @param {string} x */',
        'console.log(1);',
        '',
      ].join('\n'),
    );
    r.write('b.py', '#!/usr/bin/env python3\n# -*- coding: utf-8 -*-\nx = 1  # noqa: E501\ny = 2  # type: ignore\n');
    r.write('c.go', '//go:build linux\n\npackage main\n\nvar x = 1 //nolint:gochecknoglobals\n');
    r.write('d.rb', '# frozen_string_literal: true\n# rubocop:disable Style/Foo\nx = 1\n');
    assert.deepEqual(r.check(), { status: 0, lines: [], stderr: '' });
  });

  it('passes only the @-tags a tool reads, not one that records a shortcut', () => {
    const r = repo({ 'a.ts': '' });
    r.write(
      'a.ts',
      [
        '// @ts-ignore the reason goes here',
        '/** @deprecated use g */',
        '/** @jsxImportSource preact */',
        'function f() {}',
        '',
        '// @todo the principled fix is longer',
        'const a = 1;',
        '',
        '// @hack until upstream moves',
        'const b = 2;',
        '',
      ].join('\n'),
    );
    assert.deepEqual(r.check().lines, ['a.ts:6: @todo the principled fix is longer', 'a.ts:9: @hack until upstream moves']);
  });

  it('passes a documentation comment, and still reports the plain comment beside it', () => {
    const r = repo({ 'a.ts': '', 'b.rs': '' });
    r.write(
      'a.ts',
      [
        '/** Adds two numbers. */',
        'export const add = (a: number, b: number) => a + b;',
        '/// Doc for the next one',
        'export const one = 1;',
        '/**/',
        '//// a banner is not documentation',
        '/* a plain block */',
        '/*** a banner ***/',
        '',
      ].join('\n'),
    );
    r.write('b.rs', '//! The crate.\n\n/// Does x.\nfn x() {}\n\n// a plain line\nfn y() {}\n');
    assert.deepEqual(r.check().lines, [
      'a.ts:5: ',
      'a.ts:6: a banner is not documentation',
      'a.ts:7: a plain block',
      'a.ts:8: a banner **',
      'b.rs:6: a plain line',
    ]);
  });

  it('reads past comment markers inside strings', () => {
    const r = repo({ 'a.ts': '', 'b.py': '', 'c.yml': '' });
    r.write('a.ts', 'const u = "https://x.y"; const s = \'a // b\';\nconst t = `\n// in a template\n`;\nconst r = /\\/\\//g;\n');
    r.write('b.py', 'x = "#not"\n"""a docstring # not a comment"""\n');
    r.write('c.yml', 'a: "x # y"\nb: c#d\n');
    assert.deepEqual(r.check().lines, []);
  });

  it('reads no file whose type it does not know, prose among them', () => {
    const r = repo();
    r.write('README.md', '# A heading, not a comment\n');
    r.write('notes.txt', '// not code\n');
    assert.deepEqual(r.check(), { status: 0, lines: [], stderr: '' });
  });
});

describe('what the comment check reads as the change', () => {
  it('reads an untracked file whole', () => {
    const r = repo();
    r.write('new.rs', 'fn main() {}\n// a new file\n');
    assert.deepEqual(r.check().lines, ['new.rs:2: a new file']);
  });

  it('reads a tracked file whose path git writes with a tab or in quotes', () => {
    const r = repo({ 'src/a b.ts': 'const a = 1;\n', 'src/c"d.ts': 'const c = 1;\n' });
    r.write('src/a b.ts', 'const a = 1;\n// spaced\n');
    r.write('src/c"d.ts', 'const c = 1;\n// quoted\n');
    assert.deepEqual(r.check().lines, ['src/a b.ts:2: spaced', 'src/c"d.ts:2: quoted']);
  });

  it('reads no file the install manifest names, so an uncommitted install is not the change', () => {
    const r = repo();
    r.write(
      'context/.state/manifest.json',
      `${JSON.stringify({ schemaVersion: 1, version: '0.0.0', adapters: [], managedFiles: { 'context/tool.sh': 'x', 'standards/examples/a.ts': 'x' } }, null, 2)}\n`,
    );
    r.write('context/tool.sh', '# shipped with the tool\nx=1\n');
    r.write('standards/examples/a.ts', '// a teaching comment\n');
    r.write('src/own.ts', '// the project\'s own\n');
    assert.deepEqual(r.check().lines, ['src/own.ts:1: the project\'s own']);
  });

  it('reads the manifest the installer itself writes, so a fresh uncommitted install passes', () => {
    const r = repo();
    const write = process.stdout.write.bind(process.stdout);
    process.stdout.write = () => true;
    try {
      install(r.dir);
    } finally {
      process.stdout.write = write;
    }
    assert.deepEqual(r.check(), { status: 0, lines: [], stderr: '' });
  });

  it('reads a file with non-ASCII text in its code under a UTF-8 locale', () => {
    const r = repo();
    r.write('a.sh', 'x=café\n# plain\n');
    assert.deepEqual(r.checkIn({ LC_ALL: 'C.UTF-8' }), { status: 1, lines: ['a.sh:2: plain'], stderr: '' });
  });

  it('reads a renamed file by what the rename changed, not as a new file', () => {
    const r = repo({ 'old.ts': '// an old explanation\nconst a = 1;\n' });
    r.git('mv', 'old.ts', 'new.ts');
    assert.deepEqual(r.check().lines, []);
  });

  it('reads committed work against the merge base of the base it is given', () => {
    const r = repo({ 'a.ts': 'const a = 1;\n', 'other.ts': '// main removes this since\nconst o = 1;\n' });
    r.git('checkout', '-q', '-b', 'feature');
    r.write('a.ts', 'const a = 1;\n// committed on the branch\n');
    r.git('commit', '-q', '-am', 'work');
    r.git('checkout', '-q', 'main');
    r.write('other.ts', 'const o = 1;\n');
    r.git('commit', '-q', '-am', 'main moves');
    r.git('checkout', '-q', 'feature');
    assert.deepEqual(r.check().lines, []);
    assert.deepEqual(r.check('main').lines, ['a.ts:2: committed on the branch']);
  });

  it('exits 2 outside a repository and on a base it cannot resolve', () => {
    const outside = mkdtempSync(path.join(scratch, 'plain-'));
    const plain = spawnSync('sh', [script], { cwd: outside, env: gitEnv, encoding: 'utf8' });
    assert.equal(plain.status, 2);
    assert.match(plain.stderr, /not inside a git repository/);
    const result = repo().check('no-such-branch');
    assert.equal(result.status, 2);
    assert.match(result.stderr, /no merge base/);
  });
});

describe('the shipped examples, read as if a coder had written them', () => {
  const examples = (kind: 'good' | 'bad') => {
    const dir = path.join(templatesDir, 'standards/examples', kind);
    return Object.fromEntries(readdirSync(dir).map((name) => [`src/${name}`, readFileSync(path.join(dir, name), 'utf8')]));
  };
  const added = (files: Record<string, string>) => {
    const r = repo();
    for (const [name, content] of Object.entries(files)) r.write(name, content);
    return r.check();
  };

  it('passes every good example, since a coder copies them (AIW-30)', () => {
    assert.deepEqual(added(examples('good')), { status: 0, lines: [], stderr: '' });
  });

  it('reports the bad examples, so the good ones passing is the check reading them and not skipping them', () => {
    const result = added(examples('bad'));
    assert.equal(result.status, 1);
    assert.ok(result.lines.some((line) => /^src\/[\w-]+\.tsx:\d+: ✗/.test(line)), result.lines.join('\n'));
  });
});

describe('the comment check links its own reasoning', () => {
  // A merge renumbered this section from §55 to §56 and left the header pointing at a heading that no
  // longer existed, so the one link the script carries led to the top of the file.
  it('the header URL names a heading DESIGN-RECORD.md has', () => {
    const header = readFileSync(script, 'utf8').split('\n')[1] ?? '';
    const anchor = /DESIGN-RECORD\.md#([\w-]+)$/.exec(header)?.[1];
    assert.ok(anchor, `no DESIGN-RECORD.md link on the script's second line: "${header}"`);
    const slugs = [...readFileSync(designRecordPath, 'utf8').matchAll(/^#{1,6} (.+)$/gm)].map((m) =>
      (m[1] as string)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .replace(/\s/g, '-'),
    );
    assert.ok(slugs.includes(anchor), `#${anchor} is no heading of DESIGN-RECORD.md`);
  });
});
