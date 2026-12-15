import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { templatesDir } from '../src/paths.ts';

/**
 * §50. The script the Claude copy of /feature-plan and /prototype registers as a hook, run the way Claude
 * Code runs it: the event's JSON on stdin, the verdict in the exit code — 2 refuses the tool call, with
 * stderr as the reason the agent reads.
 */
const script = path.join(templatesDir, 'claude/hooks/skill-write-guard.sh');
const state = mkdtempSync(path.join(tmpdir(), 'aiw-guard-'));
after(() => rmSync(state, { recursive: true, force: true }));

const project = '/work/repo';
let sessions = 0;

/**
 * One conversation. `prompt` moves to a new prompt id, as each thing the user sends does; `typed` is a
 * typed command, which is a new prompt, an expansion event, and — once the host gets to it — a line in
 * the transcript, written the way Claude Code 2.1.348 writes one. `lagging` leaves that line out, since
 * the transcript is written asynchronously and may not have the current prompt yet.
 */
function session(command = 'feature-plan', folder = 'context') {
  const id = `session-${++sessions}`;
  const transcript = path.join(state, `${id}.jsonl`);
  let prompt = `${id}-prompt-0`;
  let prompts = 0;
  const lines: string[] = [];
  const run = (event: Record<string, unknown>) => {
    writeFileSync(transcript, lines.join(''));
    const result = spawnSync('sh', [script, command, folder], {
      input: JSON.stringify({ session_id: id, prompt_id: prompt, transcript_path: transcript, cwd: project, ...event }),
      env: { ...process.env, TMPDIR: state, CLAUDE_PROJECT_DIR: project },
      encoding: 'utf8',
    });
    return { status: result.status, stderr: result.stderr };
  };
  const self = {
    prompt: () => {
      prompt = `${id}-prompt-${++prompts}`;
      lines.push(`${JSON.stringify({ type: 'user', promptId: prompt, message: { role: 'user', content: 'go on' } })}\n`);
      return self;
    },
    /** A typed command whose own expansion this guard never hears — the skill's hooks are not yet registered. */
    invoked: (name: string) => {
      prompt = `${id}-prompt-${++prompts}`;
      const content = `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>`;
      lines.push(`${JSON.stringify({ type: 'user', promptId: prompt, message: { role: 'user', content } })}\n`);
      return self;
    },
    typed: (name: string, { lagging = false } = {}) => {
      const before = lines.length;
      self.invoked(name);
      if (lagging) lines.length = before;
      return run({ hook_event_name: 'UserPromptExpansion', expansion_type: 'slash_command', command_name: name });
    },
    write: (filePath: string, extra: Record<string, unknown> = {}) =>
      run({
        hook_event_name: 'PreToolUse',
        tool_name: 'Write',
        tool_input: { file_path: filePath, content: 'x', ...extra },
      }),
    notebook: (notebookPath: string) =>
      run({ hook_event_name: 'PreToolUse', tool_name: 'NotebookEdit', tool_input: { notebook_path: notebookPath } }),
    /** A tool call the transcript records, with whatever it wrote as its input. */
    tool: (input: Record<string, unknown>) => {
      const content = [{ type: 'tool_use', name: 'Write', input }];
      lines.push(`${JSON.stringify({ type: 'assistant', promptId: prompt, message: { role: 'assistant', content } })}\n`);
      return self;
    },
    /** The conversation resumed: same session, the hooks registered again by typing the command. */
    resumed: () => self,
  };
  return self;
}

describe('the skill write guard', () => {
  it('lets a write into its folder through', () => {
    assert.equal(session().write(`${project}/context/plans/X-PLAN.md`).status, 0);
    assert.equal(session('prototype', 'prototypes').write(`${project}/prototypes/a/theme.css`).status, 0);
  });

  it('refuses a write elsewhere in the project, and says where the command may write', () => {
    const { status, stderr } = session().write(`${project}/src/app.ts`);
    assert.equal(status, 2);
    assert.match(stderr, /\/feature-plan writes only under context\/ in this repository/);
    assert.match(stderr, /lifts when another command is typed/);
    assert.equal(session('prototype', 'prototypes').write(`${project}/context/roadmap.md`).status, 2);
    assert.equal(session().notebook(`${project}/notebooks/a.ipynb`).status, 2, 'a notebook edit is a write');
  });

  it('does not take a folder that only starts with the same name', () => {
    assert.equal(session().write(`${project}/context-old/a.md`).status, 2);
    assert.equal(session().write(`${project}/context`).status, 2);
  });

  it('leaves a path outside the project alone — the draft /feature-plan measures is one', () => {
    assert.equal(session().write('/tmp/draft-PLAN.md').status, 0);
    assert.equal(session().write('/work/repo-other/src/a.ts').status, 0);
  });

  it('reads a relative path against the working directory, and refuses one it cannot read plainly', () => {
    assert.equal(session().write('context/a.md').status, 0);
    assert.equal(session().write('src/a.ts').status, 2);
    assert.equal(session().write(`${project}/context/../src/a.ts`).status, 2);
  });

  it('is not fooled by a path written inside the content', () => {
    const decoy = JSON.stringify({ file_path: `${project}/context/a.md` });
    assert.equal(session().write(`${project}/src/a.ts`, { content: decoy }).status, 2);
  });

  it('lifts when another command is typed, and arms again when its own is', () => {
    // A skill's hooks stay registered until the conversation is cleared (verified against Claude Code
    // 2.1.348): without this, /feature-implement after /feature-plan could not write a source file.
    const s = session().invoked('feature-plan');
    assert.equal(s.write(`${project}/src/a.ts`).status, 2);
    assert.equal(s.typed('feature-implement').status, 0, 'a typed command is never blocked');
    assert.equal(s.write(`${project}/src/a.ts`).status, 0);
    assert.equal(s.typed('feature-plan').status, 0);
    assert.equal(s.write(`${project}/src/a.ts`).status, 2);
  });

  it('stays lifted in the prompt that lifted it, before the transcript has that prompt', () => {
    const s = session().invoked('feature-plan');
    s.typed('feature-implement', { lagging: true });
    assert.equal(s.write(`${project}/src/a.ts`).status, 0);
  });

  it('stays lifted in a later plain prompt, while the last command typed is another one', () => {
    const s = session().invoked('feature-plan');
    s.typed('orchestrate');
    s.prompt();
    assert.equal(s.write(`${project}/src/a.ts`).status, 0);
  });

  it('arms again when the command is typed into a resumed conversation, whatever an old lift says', () => {
    // verk-dude on #24: --resume keeps the session id, so a lift written before it outlives the hooks
    // that wrote it, and the command typed again registers its hooks without its own expansion firing.
    // Seen on 2.1.348: before this, the re-run wrote outside its folder with no refusal.
    const s = session().invoked('feature-plan');
    s.typed('feature-implement');
    s.resumed().invoked('feature-plan');
    const { status, stderr } = s.write(`${project}/src/a.ts`);
    assert.equal(status, 2);
    assert.match(stderr, /writes only under context\//);
    s.prompt();
    assert.equal(s.write(`${project}/src/a.ts`).status, 2, 'and stays armed, the old lift gone');
  });

  it('is not fooled by a command name written inside a tool call', () => {
    const s = session().invoked('feature-plan');
    s.typed('feature-implement');
    s.prompt();
    const quoted = '"role":"user","content":"<command-message>feature-plan</command-message>\\n<command-name>/feature-plan</command-name>"';
    s.tool({ file_path: `${project}/notes.md`, content: quoted });
    assert.equal(s.write(`${project}/src/a.ts`, { content: quoted }).status, 0);
  });

  it('keeps one conversation apart from another', () => {
    const plan = session();
    plan.typed('orchestrate');
    assert.equal(session().write(`${project}/src/a.ts`).status, 2, 'another conversation is still guarded');
    assert.equal(plan.write(`${project}/src/a.ts`).status, 0);
  });
});
