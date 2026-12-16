import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { render } from '../src/agents-block.ts';
import { install } from '../src/commands/install.ts';
import { update } from '../src/commands/update.ts';
import {
  AGENT_INVOCABLE,
  AGENTS_BLOCK_KEY,
  CLAUDE_ONLY_KEYS,
  claudeFrontmatterLines,
  SKILL_NAMES,
  STANDARDS_PREFIX,
} from '../src/layout.ts';
import { UserError } from '../src/log.ts';
import { readManifest, writeManifest } from '../src/manifest.ts';
import { exists, hash } from '../src/paths.ts';

function scratch(): string {
  return mkdtempSync(path.join(tmpdir(), 'aiw-install-'));
}

/** Rewind an install to what v1 wrote: the Claude tree only, and a manifest that says so. */
function rewindToClaudeOnly(root: string): void {
  const manifest = readManifest(root);
  for (const key of Object.keys(manifest.managedFiles)) {
    if (key.startsWith('.agents/')) delete manifest.managedFiles[key];
  }
  manifest.adapters = ['claude'];
  writeManifest(root, manifest);
  rmSync(path.join(root, '.agents'), { recursive: true, force: true });
}

const captured = (fn: () => unknown): string => {
  const write = process.stdout.write.bind(process.stdout);
  let out = '';
  process.stdout.write = (chunk: string | Uint8Array) => {
    out += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return true;
  };
  try {
    fn();
  } finally {
    process.stdout.write = write;
  }
  return out.replace(/\u001b\[[0-9;]*m/g, '');
};

const quiet = <T>(fn: () => T): T => {
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = () => true;
  try {
    return fn();
  } finally {
    process.stdout.write = write;
  }
};

describe('install', () => {
  it('writes both trees, the block, and a manifest that draws the ownership boundary', () => {
    const root = scratch();
    quiet(() => install(root));

    for (const name of SKILL_NAMES) {
      const skill = readFileSync(path.join(root, `.claude/skills/${name}/SKILL.md`), 'utf8');
      assert.match(skill, /^---\n/);
      if (AGENT_INVOCABLE.has(name)) {
        assert.doesNotMatch(skill, /^disable-model-invocation:/m, `${name} is the one an agent may run`);
      } else {
        assert.match(skill, /^disable-model-invocation: true$/m);
      }
    }

    const manifest = readManifest(root);
    for (const owned of [
      'context/stack.md',
      'context/verify.md',
      'context/executors.md',
      'context/git.md',
      'context/roadmap.md',
      'context/history.md',
      'CLAUDE.md',
    ]) {
      assert.ok(exists(path.join(root, owned)), `${owned} was written`);
      assert.equal(manifest.managedFiles[owned], undefined, `${owned} is not in the manifest`);
    }
    assert.ok(manifest.managedFiles['context/workflow.md']);
    assert.ok(manifest.managedFiles[AGENTS_BLOCK_KEY]);
    rmSync(root, { recursive: true, force: true });
  });

  it('writes the second tree from the same body, differing by exactly the Claude-only frontmatter', () => {
    const root = scratch();
    quiet(() => install(root));
    const manifest = readManifest(root);
    const claudeOnly = new RegExp(`^(${CLAUDE_ONLY_KEYS.join('|')}): `);

    for (const name of SKILL_NAMES) {
      const claude = readFileSync(path.join(root, `.claude/skills/${name}/SKILL.md`), 'utf8');
      const agents = readFileSync(path.join(root, `.agents/skills/${name}/SKILL.md`), 'utf8');

      for (const key of CLAUDE_ONLY_KEYS) {
        assert.doesNotMatch(agents, new RegExp(`^${key}:`, 'm'), `${name}: ${key} is Claude Code's`);
      }
      if (AGENT_INVOCABLE.has(name)) {
        assert.equal(claude, agents, `${name}: pins no tier and keeps no flag, so the two copies are one file`);
      } else {
        assert.match(claude, /^model: /m, `${name}: the Claude copy names its model`);
      }
      const added = new Set(claudeFrontmatterLines(name));
      assert.equal(
        claude
          .split('\n')
          .filter((line) => !claudeOnly.test(line) && !added.has(line))
          .join('\n'),
        agents,
        `${name}: one body, two trees`,
      );
      assert.ok(manifest.managedFiles[`.agents/skills/${name}/SKILL.md`], `${name} is hashed`);
    }
    assert.deepEqual(manifest.adapters, ['claude', 'agents']);
    rmSync(root, { recursive: true, force: true });
  });

  it('a supporting file beside a skill body lands in both trees and is hashed like the body', () => {
    const root = scratch();
    quiet(() => install(root));
    const manifest = readManifest(root);
    for (const tree of ['.claude', '.agents']) {
      const dest = `${tree}/skills/feature-plan/tracker.md`;
      assert.ok(exists(path.join(root, dest)), `${dest} was written`);
      assert.ok(manifest.managedFiles[dest], `${dest} is in the manifest`);
    }
    for (const notes of ['workflow', 'executors', 'git', 'release', 'verify', 'stack', 'tracking']) {
      assert.ok(manifest.managedFiles[`context/${notes}.notes.md`], `${notes}.notes.md is tool-owned`);
    }
    rmSync(root, { recursive: true, force: true });
  });

  it('leaves the stubs empty of commands — no detection, no guessing', () => {
    const root = scratch();
    quiet(() => install(root));
    const verify = readFileSync(path.join(root, 'context/verify.md'), 'utf8');
    assert.match(verify, /## Lint\n\n```bash\n```/);
    assert.match(verify, /## Test\n\n```bash\n```/);
    rmSync(root, { recursive: true, force: true });
  });

  it('refuses when context/ already exists rather than merging', () => {
    const root = scratch();
    quiet(() => install(root));
    assert.throws(() => quiet(() => install(root)), UserError);
    rmSync(root, { recursive: true, force: true });
  });

  it('merges into an existing AGENTS.md instead of owning it', () => {
    const root = scratch();
    writeFileSync(path.join(root, 'AGENTS.md'), '# AGENTS.md\n\nMy standing rules.\n', 'utf8');
    quiet(() => install(root));
    const text = readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
    assert.ok(text.includes('My standing rules.'));
    assert.ok(text.includes('<!-- ai-workflow:start -->'));
    rmSync(root, { recursive: true, force: true });
  });

  it('leaves an existing CLAUDE.md alone', () => {
    const root = scratch();
    writeFileSync(path.join(root, 'CLAUDE.md'), '# Mine\n', 'utf8');
    quiet(() => install(root));
    assert.equal(readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), '# Mine\n');
    rmSync(root, { recursive: true, force: true });
  });
});

describe('/vision', () => {
  // §63. The command ships in both trees, guarded to context/ in the Claude copy, and its file is never
  // written by the installer: a missing vision is a valid answer, so neither install nor update names it.
  it('installs in both trees, guarded in the Claude copy, and writes no vision', () => {
    const root = scratch();
    const out = captured(() => install(root));
    const claude = readFileSync(path.join(root, '.claude/skills/vision/SKILL.md'), 'utf8');
    const agents = readFileSync(path.join(root, '.agents/skills/vision/SKILL.md'), 'utf8');
    assert.match(claude, /^disable-model-invocation: true$/m);
    assert.match(claude, /^model: opus$/m);
    assert.ok(claude.includes('skill-write-guard.sh" vision context'), 'the guard keeps it to context/');
    assert.doesNotMatch(agents, /^(disable-model-invocation|hooks):/m);
    assert.ok(!exists(path.join(root, 'context/vision.md')), 'no stub');
    assert.doesNotMatch(out, /vision\.md/);
    assert.match(out, /Optional: \/vision writes down what the project is for/, 'Next names it, as optional');
    assert.doesNotMatch(captured(() => update(root, { dryRun: true, force: false })), /vision\.md/);
    rmSync(root, { recursive: true, force: true });
  });
});

describe('update', () => {
  it('restores a deleted managed file and never touches a project-owned one', () => {
    const root = scratch();
    quiet(() => install(root));

    rmSync(path.join(root, 'context/workflow.md'));
    writeFileSync(path.join(root, 'context/verify.md'), 'MY COMMANDS\n', 'utf8');
    writeFileSync(path.join(root, 'context/decisions.md'), 'mine\n', 'utf8');

    const code = quiet(() => update(root, { dryRun: false, force: false }));
    assert.equal(code, 0);
    assert.ok(exists(path.join(root, 'context/workflow.md')));
    assert.equal(readFileSync(path.join(root, 'context/verify.md'), 'utf8'), 'MY COMMANDS\n');
    assert.equal(readFileSync(path.join(root, 'context/decisions.md'), 'utf8'), 'mine\n');
    rmSync(root, { recursive: true, force: true });
  });

  it('reports a conflict on an edited managed file and writes nothing', () => {
    const root = scratch();
    quiet(() => install(root));
    const workflow = path.join(root, 'context/workflow.md');
    writeFileSync(workflow, 'edited\n', 'utf8');
    rmSync(path.join(root, 'context/plan-template.md'));

    assert.throws(() => quiet(() => update(root, { dryRun: false, force: false })), UserError);
    assert.equal(readFileSync(workflow, 'utf8'), 'edited\n');
    assert.ok(!exists(path.join(root, 'context/plan-template.md')), 'nothing was written at all');
    rmSync(root, { recursive: true, force: true });
  });

  it('--force backs the edited copy up and takes ours', () => {
    const root = scratch();
    quiet(() => install(root));
    const workflow = path.join(root, 'context/workflow.md');
    writeFileSync(workflow, 'edited\n', 'utf8');

    quiet(() => update(root, { dryRun: false, force: true }));
    assert.equal(readFileSync(`${workflow}.bak`, 'utf8'), 'edited\n');
    assert.match(readFileSync(workflow, 'utf8'), /# The planning workflow/);
    rmSync(root, { recursive: true, force: true });
  });

  it('--dry-run changes nothing', () => {
    const root = scratch();
    quiet(() => install(root));
    rmSync(path.join(root, 'context/workflow.md'));
    quiet(() => update(root, { dryRun: true, force: false }));
    assert.ok(!exists(path.join(root, 'context/workflow.md')));
    rmSync(root, { recursive: true, force: true });
  });

  it('replaces the block in AGENTS.md without disturbing what surrounds it', () => {
    const root = scratch();
    writeFileSync(path.join(root, 'AGENTS.md'), '# Head\n\nkeep me\n', 'utf8');
    quiet(() => install(root));
    writeFileSync(
      path.join(root, 'AGENTS.md'),
      `# Head\n\nkeep me\n\n${render('stale')}\n\n## Tail\n\nalso keep me\n`,
      'utf8',
    );
    quiet(() => update(root, { dryRun: false, force: true }));
    const text = readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
    assert.ok(text.includes('keep me'));
    assert.ok(text.includes('also keep me'));
    assert.ok(!text.includes('stale'));
    assert.equal(text.match(/ai-workflow:start/g)?.length, 1);
    rmSync(root, { recursive: true, force: true });
  });

  it('adds a tree to an install made before that tree existed', () => {
    const root = scratch();
    quiet(() => install(root));
    rewindToClaudeOnly(root);

    const code = quiet(() => update(root, { dryRun: false, force: false }));
    assert.equal(code, 0);
    for (const name of SKILL_NAMES) {
      assert.ok(exists(path.join(root, `.agents/skills/${name}/SKILL.md`)), `${name} arrived`);
    }
    assert.deepEqual(readManifest(root).adapters, ['claude', 'agents']);
    rmSync(root, { recursive: true, force: true });
  });

  it('refuses a skill directory this tool did not write, rather than adopting it', () => {
    const root = scratch();
    quiet(() => install(root));
    rewindToClaudeOnly(root);
    const mine = path.join(root, '.agents/skills/roadmap/SKILL.md');
    mkdirSync(path.dirname(mine), { recursive: true });
    writeFileSync(mine, 'mine\n', 'utf8');

    assert.throws(() => quiet(() => update(root, { dryRun: false, force: false })), UserError);
    assert.equal(readFileSync(mine, 'utf8'), 'mine\n');
    assert.ok(
      !exists(path.join(root, '.agents/skills/orchestrate/SKILL.md')),
      'nothing was written at all',
    );
    rmSync(root, { recursive: true, force: true });
  });

  it('hands the standards tree over once it is edited, and stops reaching it', () => {
    const root = scratch();
    quiet(() => install(root));
    const readme = path.join(root, `${STANDARDS_PREFIX}README.md`);
    writeFileSync(readme, '# Ours now\n', 'utf8');

    const code = quiet(() => update(root, { dryRun: false, force: false }));
    assert.equal(code, 0, 'an edited standards tree is an adoption, not a conflict');
    assert.equal(readFileSync(readme, 'utf8'), '# Ours now\n');
    const after = readManifest(root);
    assert.equal(
      Object.keys(after.managedFiles).filter((k) => k.startsWith(STANDARDS_PREFIX)).length,
      0,
    );

    quiet(() => update(root, { dryRun: false, force: true }));
    assert.equal(readFileSync(readme, 'utf8'), '# Ours now\n', 'even --force cannot reach it now');
    rmSync(root, { recursive: true, force: true });
  });

  // §25: up to 0.25.0 the bundled tree carried a `.source` naming the repository it was copied from. That
  // repository is retired, so an older install loses the marker on update — and only the marker: the rest
  // of the tree stays managed, rather than being read as an edit that hands it over.
  it('removes the upstream marker an older version installed, and keeps managing the tree', () => {
    const root = scratch();
    quiet(() => install(root));
    const marker = path.join(root, `${STANDARDS_PREFIX}.source`);
    const old = 'origin=https://github.com/baldurpan/ai-engineering-standards\nref=f6feda355ccd2933874a21c36017ac79bea91680\n';
    writeFileSync(marker, old, 'utf8');
    const manifest = readManifest(root);
    manifest.managedFiles[`${STANDARDS_PREFIX}.source`] = hash(old);
    writeManifest(root, manifest);

    const code = quiet(() => update(root, { dryRun: false, force: false }));
    assert.equal(code, 0);
    assert.ok(!exists(marker), 'the marker is gone');
    const after = readManifest(root);
    assert.ok(!(`${STANDARDS_PREFIX}.source` in after.managedFiles));
    assert.ok(`${STANDARDS_PREFIX}README.md` in after.managedFiles, 'the tree is still the tool’s to update');
    rmSync(root, { recursive: true, force: true });
  });

  // `findings.md` is project-owned, so it is outside the manifest and no code path here may delete it.
  // What this version dropped is the file's *role* — nothing reads it any more — and whatever is already
  // written in one is a person's to triage, because no release can decide that retrospectively.
  it('says a dropped file is no longer read, and does not touch it', () => {
    const root = scratch();
    quiet(() => install(root));
    const findings =
      '# Findings\n\n## Open\n\n' +
      '### F-001 — P2 — a defect\n\n**Tied to:** retired Phase 3\n\n' +
      '### F-002 — P1 — another\n\n**Tied to:** live Phase 1\n\n## Closed\n';
    writeFileSync(path.join(root, 'context/findings.md'), findings, 'utf8');

    const out = captured(() => update(root, { dryRun: false, force: false }));
    assert.match(out, /Next/, 'reported where the rest of the project-owned work is');
    assert.match(out, /context\/findings\.md is no longer part of the workflow/);
    assert.match(out, /2 entries are still in it/, 'it says how much triage is owed');
    assert.match(out, /ledger row/, 'and where the rule went instead');
    assert.equal(
      readFileSync(path.join(root, 'context/findings.md'), 'utf8'),
      findings,
      'reported, never touched — it is outside the manifest by design',
    );
    rmSync(root, { recursive: true, force: true });
  });

  it('says nothing about a dropped file an install never had', () => {
    const root = scratch();
    quiet(() => install(root));
    const out = captured(() => update(root, { dryRun: false, force: false }));
    assert.doesNotMatch(out, /findings/, 'a fresh install has no such file and hears nothing about one');
    rmSync(root, { recursive: true, force: true });
  });
});
