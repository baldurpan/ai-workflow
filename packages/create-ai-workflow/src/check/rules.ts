import { readFileSync } from 'node:fs';
import path from 'node:path';
import { exists, walk } from '../paths.ts';
import { stripComments } from './markdown.ts';
import {
  FEATURE_MARKERS,
  PHASE_STATUSES,
  parseHistory,
  parseLedgers,
  parseRoadmap,
  parseVision,
  statusHeaderLines,
  VISION_MARKERS,
  type Ledger,
} from './parse.ts';

export interface Problem {
  level: 'error' | 'note';
  file: string;
  line?: number;
  message: string;
  /** The rule this enforces, and where it is written down. A false positive points at the stale doc. */
  rule: string;
}

/** Used only when `context/plan-template.md` is missing — the template is the source of truth. */
const FALLBACK_COLUMNS = ['#', 'Phase', 'Status', 'Depends on', 'Note'];

/**
 * Used only when `context/tracking.md` is missing or has had the fields edited out — that file is the
 * source of truth, the same way the template is for the column set. These are what the stub ships.
 */
const FALLBACK_BUDGET = { ceiling: 65_536, reserve: 500 };

/** The two fields, in the order `tracking.md` states them. */
const BUDGET_FIELDS = ['Plan size ceiling', 'Ledger reserve'] as const;

/**
 * `fellBack` names the fields this run could not read out of `tracking.md` and had to take from the
 * shipped pair. The numbers are usable either way — that is the point of the fallback — but a run that
 * measured against a number the project never chose says which, or an edited field reads as an answer.
 */
export interface Budget {
  ceiling: number;
  reserve: number;
  fellBack: string[];
}

export const RULES = {
  columns:
    'context/plan-template.notes.md — "the ledger\'s column set is fixed — `check` compares every plan\'s ledger against the template\'s"',
  status:
    'context/workflow.md — "Phase | the plan\'s ledger, Status column | `not started`, `in progress`, `blocked`, `done`"',
  depends:
    'context/workflow.md — "take the lowest-numbered phase that is not `done` and whose `Depends on` entries are all `done`"',
  active: 'context/workflow.md — "At most one roadmap entry is `active`."',
  marker:
    'context/workflow.md — "Feature | `roadmap.md`, in the entry heading | `pending`, `active`"',
  statusHeader:
    'context/README.md — "No document states its own status. There is no `**Status:**` header anywhere under `context/`."',
  oneTable:
    'context/plan-template.md §6.1 — "Exactly one table in this document has these columns. Do not add a second phase table"',
  orphanPlan:
    'context/workflow.md — "whether a feature has a plan | whether its **Doc** field points into `plans/`"',
  deadLink:
    'context/roadmap.md — "Each entry\'s **Doc** field points at its document" · skills/feature-close/SKILL.md — "a link into `context/archive/`"',
  unmigrated:
    'context/tracking.md — "Setting the answer is not moving the work." · context/workflow.md — "Changing the answer is not moving the work."',
  budget:
    'context/tracking.md — "the plan\'s own size plus the reserve times its phase count has to come in under the line"',
  visionMarker:
    'skills/vision/SKILL.md — "Every `###` entry heading ends in exactly one marker, `settled` or `exploring`"',
} as const;

function read(root: string, rel: string): string | null {
  const full = path.join(root, rel);
  return exists(full) ? readFileSync(full, 'utf8') : null;
}

/**
 * A bold run that opens with *In an issue tracker*, whatever follows it inside the bold. The run may wrap
 * onto further lines, since prose here is hard-wrapped and Markdown bold spans a soft break, and may hold a
 * single `*` (an italic name inside it); it may not cross a blank line, so it cannot run on into the next
 * paragraph to find a closing `**` there. A blank line may carry a `\r`, so a file saved with CRLF endings
 * is held to the same paragraph.
 */
const TRACKER_LEAD_IN = /\*\*In an issue tracker\b(?:[^*\n]|\*(?!\*)|\n(?![ \t\r]*\n))*\*\*/i;

/**
 * Which answer `context/tracking.md` carries. The stub ships both, one of them commented out, and
 * `/onboard` keeps one and deletes the other — so the surviving lead-in is the answer, and comments are
 * stripped first because the alternative is still in the file as one.
 *
 * A missing file is the working-tree answer, which is the rule the stub itself states and the same shape
 * as `git.md`'s: absence is a defined state, not an error.
 *
 * The lead-in is matched by how it opens, not character for character. `/onboard` and people extend it with
 * the tracker's name — `**In an issue tracker — verk, project x.**`, `**In an issue tracker: verk.**` — and
 * an exact match read every such file as the working tree, so `check` failed each change on a missing
 * `roadmap.md` (AIW-41). Any bold run that opens with *In an issue tracker* and closes within its paragraph
 * is the tracker answer. The shipped stub has none outside a comment, so it still reads as the working tree.
 *
 * This reads a shape, not a workflow question (§2.4). It decides which files this command should expect to
 * exist — nothing about what any of them mean.
 */
export function trackingAnswer(root: string): 'tree' | 'tracker' {
  const text = read(root, 'context/tracking.md');
  if (text === null) return 'tree';
  return TRACKER_LEAD_IN.test(stripComments(text)) ? 'tracker' : 'tree';
}

/**
 * The plan size budget `context/tracking.md` records — a ceiling and a per-phase reserve, both in
 * characters. The fields are the same shape as that file's `**Repository:**` line, so a project changes
 * the numbers by editing them there and this reads whatever it finds.
 *
 * Shape, not a workflow question (§2.4): this reads two numbers out of the file that states them and
 * compares a file's length to them. It does not decide what to do about an overrun — `/feature-plan`
 * proposes the split, and a plan over the line is reported as a note that fails nothing.
 */
export function planBudget(root: string): Budget {
  const text = read(root, 'context/tracking.md');
  if (text === null) return { ...FALLBACK_BUDGET, fellBack: BUDGET_FIELDS.slice() };
  const clean = stripComments(text);
  const fellBack: string[] = [];
  const field = (label: string, shipped: number): number => {
    const match = new RegExp(`\\*\\*${label}:\\*\\*\\s*([\\d,_]+)`).exec(clean);
    const value = match ? Number(match[1]?.replace(/[,_]/g, '')) : NaN;
    if (Number.isFinite(value) && value > 0) return value;
    fellBack.push(label);
    return shipped;
  };
  // Order matters only for the message: it reads them in the order the stub states them.
  const ceiling = field(BUDGET_FIELDS[0], FALLBACK_BUDGET.ceiling);
  const reserve = field(BUDGET_FIELDS[1], FALLBACK_BUDGET.reserve);
  return { ceiling, reserve, fellBack };
}

export function expectedColumns(root: string): string[] {
  const template = read(root, 'context/plan-template.md');
  const ledger = template ? parseLedgers(template)[0] : undefined;
  return ledger ? ledger.columns : FALLBACK_COLUMNS;
}

/**
 * Reads `roadmap.md`, `plans/`, `history.md` and `vision.md` — never `archive/`. A retired plan encodes
 * whatever format was current when it was written, and validating historical records against current rules
 * is the false-positive machine that makes validators get ignored.
 */
export function runChecks(root: string): Problem[] {
  const problems: Problem[] = [];
  const columns = expectedColumns(root);
  const budget = planBudget(root);

  const roadmapText = read(root, 'context/roadmap.md');
  const roadmap = roadmapText ? parseRoadmap(roadmapText) : [];

  // Under the tracker answer the backlog is a set of issues and this file is expected to be gone, so its
  // absence is the normal state rather than a broken install. Every rule below already degrades to nothing
  // when what it parses is missing, which is why skipping what is absent costs one condition and no
  // knowledge of any forge.
  if (roadmapText === null && trackingAnswer(root) === 'tree') {
    problems.push({
      level: 'error',
      file: 'context/roadmap.md',
      // Names the answer it read, so a tracker answer `check` failed to recognise shows from the error
      // rather than as a roadmap that was never meant to exist.
      message:
        'missing — the Tier-1 backlog is where every feature status lives. ' +
        (read(root, 'context/tracking.md') === null
          ? 'There is no context/tracking.md, which is the working-tree answer'
          : 'context/tracking.md reads as the working-tree answer: no bold lead-in in it opens with ' +
            '**In an issue tracker**'),
      rule: RULES.active,
    });
  }

  // The reverse of the same disagreement, and the one that is silent without this. Under the tracker
  // answer the backlog is a set of issues, so entries still sitting in this file are unreachable: every
  // command reads the tracker, finds nothing, and reports an empty backlog. Nothing else in the workflow
  // can notice — the entries are well-formed, and the file they are in is simply no longer read.
  //
  // Shape, not a workflow question (§2.4): two installed files disagree about which substrate holds the
  // backlog. `check` says so and names the command that resolves it; it does not resolve it.
  if (trackingAnswer(root) === 'tracker' && roadmap.length > 0) {
    problems.push({
      level: 'error',
      file: 'context/roadmap.md',
      line: roadmap[0]?.line,
      message:
        `holds ${roadmap.length} ${roadmap.length === 1 ? 'entry' : 'entries'} while tracking.md says the ` +
        'backlog is in an issue tracker — every command reads the tracker and reports an empty backlog. ' +
        'Run /tracking-migrate',
      rule: RULES.unmigrated,
    });
  }

  // A marker outside the feature vocabulary. A finished entry leaves the file rather than being re-marked, and
  // *planned* is the observation that a plan exists, not a status (§58: the stub's restatement of this went
  // when Gate 1 started running `check`).
  for (const entry of roadmap) {
    if (!(FEATURE_MARKERS as readonly string[]).includes(entry.marker)) {
      problems.push({
        level: 'error',
        file: 'context/roadmap.md',
        line: entry.line,
        message: `"${entry.name}" is marked \`${entry.marker}\`; an entry's marker is one of ${FEATURE_MARKERS.map((m) => `\`${m}\``).join(', ')}`,
        rule: RULES.marker,
      });
    }
  }

  // More than one entry marked `active`.
  const active = roadmap.filter((entry) => entry.marker === 'active');
  if (active.length > 1) {
    for (const entry of active) {
      problems.push({
        level: 'error',
        file: 'context/roadmap.md',
        line: entry.line,
        message: `"${entry.name}" is marked \`active\`, and so ${active.length === 2 ? 'is' : 'are'} ${active
          .filter((e) => e !== entry)
          .map((e) => `"${e.name}"`)
          .join(', ')}`,
        rule: RULES.active,
      });
    }
  }

  // A `Doc` field pointing at a missing file. Targets are relative to `context/`.
  for (const entry of roadmap) {
    if (!entry.doc || /^[a-z]+:/i.test(entry.doc)) continue;
    const target = path.join(root, 'context', decodeURI(entry.doc));
    if (!exists(target)) {
      problems.push({
        level: 'error',
        file: 'context/roadmap.md',
        line: entry.docLine ?? entry.line,
        message: `"${entry.name}" points its **Doc** at \`${entry.doc}\`, which does not exist`,
        rule: RULES.deadLink,
      });
    }
  }

  // A `history.md` link pointing at a missing file.
  const historyText = read(root, 'context/history.md');
  for (const row of historyText ? parseHistory(historyText) : []) {
    for (const target of row.documents) {
      if (/^[a-z]+:/i.test(target)) continue;
      if (!exists(path.join(root, 'context', decodeURI(target)))) {
        problems.push({
          level: 'error',
          file: 'context/history.md',
          line: row.line,
          message: `the row for "${row.feature}" links \`${target}\`, which does not exist`,
          rule: RULES.deadLink,
        });
      }
    }
  }

  problems.push(...visionProblems(read(root, 'context/vision.md')));

  // `**Status:**` headers, in the files this command reads.
  const scanned = ['context/roadmap.md', 'context/history.md', ...planPaths(root)];
  for (const rel of scanned) {
    const text = read(root, rel);
    if (text === null) continue;
    for (const line of statusHeaderLines(text)) {
      problems.push({
        level: 'error',
        file: rel,
        line,
        message: 'a `**Status:**` header — a document that states its own status is a copy that goes stale',
        rule: RULES.statusHeader,
      });
    }
  }

  // Every plan under plans/.
  const pointedAt = new Set(
    roadmap
      .filter((entry) => entry.doc?.startsWith('plans/'))
      .map((entry) => path.posix.normalize(entry.doc as string)),
  );

  // Said once, and only where it changed what was measured: a run with no plan in the tree measured
  // nothing, so the fallback is a fact about the stub rather than about this run. §20.2 keeps the
  // code-level default — it changes no file and fails nothing — and this is the half it was missing,
  // since a number nobody chose otherwise reports as though the project had set it.
  if (budget.fellBack.length > 0 && planPaths(root).length > 0) {
    const fields = budget.fellBack.map((name) => `**${name}:**`).join(' and ');
    problems.push({
      level: 'note',
      file: 'context/tracking.md',
      message:
        `${fields} ${budget.fellBack.length === 1 ? 'is' : 'are'} missing or unreadable, so the plans ` +
        `below were measured against the shipped ${budget.ceiling.toLocaleString('en-US')} and ` +
        `${budget.reserve} — numbers this project has not chosen. Run /onboard`,
      rule: RULES.budget,
    });
  }

  for (const rel of planPaths(root)) {
    const text = read(root, rel) as string;
    const relFromContext = rel.slice('context/'.length);

    if (!pointedAt.has(relFromContext)) {
      problems.push({
        level: 'error',
        file: rel,
        message: 'no roadmap entry points at this plan — nothing can reach it, and nothing retires it',
        rule: RULES.orphanPlan,
      });
    }

    const ledgers = parseLedgers(text);
    if (ledgers.length === 0) {
      problems.push({
        level: 'error',
        file: rel,
        message: 'no phase ledger — a document in `plans/` is one that has an executable ledger',
        rule: RULES.columns,
      });
      continue;
    }
    if (ledgers.length > 1) {
      for (const ledger of ledgers.slice(1)) {
        problems.push({
          level: 'error',
          file: rel,
          line: ledger.table.line,
          message: `a second phase table (the first is at line ${(ledgers[0] as Ledger).table.line}) — a differently-shaped one nearby is a decoy that gets read by mistake`,
          rule: RULES.oneTable,
        });
      }
    }

    const ledger = ledgers[0] as Ledger;
    if (ledger.columns.join(' | ') !== columns.join(' | ')) {
      problems.push({
        level: 'error',
        file: rel,
        line: ledger.table.line,
        message: `ledger columns are \`${ledger.columns.join(' | ')}\`; the template's are \`${columns.join(' | ')}\``,
        rule: RULES.columns,
      });
    }

    for (const row of ledger.rows) {
      if (!(PHASE_STATUSES as readonly string[]).includes(row.status)) {
        problems.push({
          level: 'error',
          file: rel,
          line: row.line,
          message: `phase ${row.number ?? '?'} has status \`${row.status}\`; it must be one of ${PHASE_STATUSES.map((s) => `\`${s}\``).join(', ')}`,
          rule: RULES.status,
        });
      }
    }

    problems.push(...dependencyProblems(rel, ledger));

    // A plan over its budget. This is the only rule here that is not structural breakage, so it is the
    // only one that reports a `note`: the document is well-formed and every answer it gives is correct —
    // what it says is that the feature is more than one feature. §10.13's reading of the tracker's body
    // limit, given to the answer that has no limit of its own and so never notices.
    //
    // Measured in code points, because the ceiling the tracker answer inherits counts characters. The
    // reserve is held for the rows that have not closed yet: a `done` row already holds its sha and its
    // Note, and counting it again charges the plan twice for the same characters. A plan that passed at
    // planning time would otherwise start reporting as its phases land, which is the one moment the
    // remedy — a split — is refused, and the measured field has 99 Notes over 400 characters.
    const size = [...text].length;
    const open = ledger.rows.filter((row) => row.status !== 'done').length;
    const closed = ledger.rows.length - open;
    const reserve = budget.reserve * open;
    if (size + reserve > budget.ceiling) {
      const over = size + reserve - budget.ceiling;
      // Where any row has closed, the plan is under way and `/feature-plan` says not to split one that is
      // — so the pointer is the rule that governs what is still being written into it.
      const remedy = closed
        ? 'the ledger Notes are what is still growing — one line per row, per §6.1 of the plan'
        : 'a plan this size is more than one feature. Run /feature-plan to split it';
      problems.push({
        level: 'note',
        file: rel,
        message:
          `${size.toLocaleString('en-US')} characters plus a ${reserve.toLocaleString('en-US')}-character ` +
          `reserve for ${open} unfinished ledger ${open === 1 ? 'row' : 'rows'} is ` +
          `${over.toLocaleString('en-US')} over the ${budget.ceiling.toLocaleString('en-US')} this project ` +
          `allows a plan — ${remedy}`,
        rule: RULES.budget,
      });
    }
  }

  return problems;
}

/**
 * A `###` entry in `context/vision.md` without exactly one marker. Plans are held to its `settled` entries
 * and leave its `exploring` ones open, so an entry with none, an unknown one or both is one nobody can tell
 * how to treat. A missing file is a project with no vision on record, which is a valid answer (§64).
 */
function visionProblems(text: string | null): Problem[] {
  if (text === null) return [];
  const vocabulary = VISION_MARKERS.map((m) => `\`${m}\``).join(' or ');
  const problems: Problem[] = [];
  for (const entry of parseVision(text)) {
    const [only] = entry.markers;
    let message: string | null = null;
    if (entry.markers.length > 1) {
      message = `carries ${entry.markers.map((m) => `\`${m}\``).join(' and ')}; an entry has exactly one marker`;
    } else if (only === undefined) {
      message = entry.trailing
        ? `is marked \`${entry.trailing}\`; an entry's marker is ${vocabulary}`
        : `has no marker; an entry's heading ends in ${vocabulary}`;
    } else if (entry.trailing !== only) {
      message = `carries \`${only}\` mid-heading; the marker ends the heading`;
    }
    if (message) {
      problems.push({
        level: 'error',
        file: 'context/vision.md',
        line: entry.line,
        message: `"${entry.heading}" ${message}`,
        rule: RULES.visionMarker,
      });
    }
  }
  return problems;
}

function planPaths(root: string): string[] {
  const dir = path.join(root, 'context', 'plans');
  if (!exists(dir)) return [];
  return walk(dir)
    .filter((rel) => rel.endsWith('.md'))
    .map((rel) => path.posix.join('context/plans', rel.split(path.sep).join('/')));
}

function dependencyProblems(file: string, ledger: Ledger): Problem[] {
  const problems: Problem[] = [];
  const numbers = new Set(ledger.rows.map((row) => row.number).filter((n): n is number => n !== null));

  for (const row of ledger.rows) {
    for (const dependency of row.dependsOn) {
      if (!numbers.has(dependency)) {
        problems.push({
          level: 'error',
          file,
          line: row.line,
          message: `phase ${row.number ?? '?'} depends on phase ${dependency}, which is not in the ledger`,
          rule: RULES.depends,
        });
      }
    }
  }

  const edges = new Map<number, number[]>();
  for (const row of ledger.rows) {
    if (row.number !== null) edges.set(row.number, row.dependsOn.filter((d) => numbers.has(d)));
  }

  const state = new Map<number, 'visiting' | 'done'>();
  const reported = new Set<string>();

  const visit = (node: number, stack: number[]): void => {
    if (state.get(node) === 'done') return;
    if (state.get(node) === 'visiting') {
      const cycle = [...stack.slice(stack.indexOf(node)), node];
      const key = [...cycle].sort((a, b) => a - b).join(',');
      if (!reported.has(key)) {
        reported.add(key);
        problems.push({
          level: 'error',
          file,
          line: ledger.rows.find((row) => row.number === node)?.line,
          message: `the \`Depends on\` column forms a cycle: ${cycle.join(' → ')}`,
          rule: RULES.depends,
        });
      }
      return;
    }
    state.set(node, 'visiting');
    for (const next of edges.get(node) ?? []) visit(next, [...stack, node]);
    state.set(node, 'done');
  };

  for (const node of edges.keys()) visit(node, []);
  return problems;
}
