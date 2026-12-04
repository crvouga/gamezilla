#!/usr/bin/env node
// Shared by the ui-overhaul and ui-ux-overhaul skills; both copies must stay byte-identical.
// Commands:
//   init      --skill <name> --roster claude,codex --minimum 9 [--product <text>] --out run.json
//   manifest  --dir <evidence dir> --round <n> --sha <commit>
//   prompt    --run run.json --round round.json --out question.txt
//   verdict   --run run.json --round round.json --session <council session dir> [--format json|markdown]
import { createHash } from 'node:crypto';
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUPPORTED_MEMBERS = ['claude', 'codex', 'gemini'];
export const VERDICT = {
  pass: 'PASS',
  anotherRound: 'ANOTHER_ROUND',
  incomplete: 'INCOMPLETE',
};

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const promptPath = join(packageDir, 'council-review-prompt.md');
const MAX_TREE_ENTRIES = 10000;

function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(
      `cannot read JSON ${path}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export function rubricSha256() {
  return sha256(readFileSync(promptPath, 'utf8'));
}

export function parseRoster(value) {
  const roster = String(value ?? '')
    .split(/[\s,]+/)
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  if (roster.length === 0)
    throw new Error('the council roster is empty: ask the user who reviews');
  const unsupported = roster.filter(
    (name) => !SUPPORTED_MEMBERS.includes(name)
  );
  if (unsupported.length > 0) {
    throw new Error(
      `agent-council cannot run ${unsupported.join(', ')} (it supports ${SUPPORTED_MEMBERS.join(', ')}): ask the user to change the roster`
    );
  }
  return [...new Set(roster)];
}

export function parseMinimum(value) {
  const minimum = Number(value);
  if (
    value === undefined ||
    value === '' ||
    !Number.isFinite(minimum) ||
    minimum < 0 ||
    minimum > 10
  ) {
    throw new Error(
      'the minimum rating must be a number from 0 to 10: ask the user for it'
    );
  }
  return minimum;
}

export function configSha256(run) {
  return sha256(
    JSON.stringify({
      skill: run.skill,
      roster: run.roster,
      minimum: run.minimum,
      rubric: run.rubricSha256,
    })
  );
}

export function initRun({ skill, roster, minimum, product = '' }) {
  if (!skill) throw new Error('--skill is required');
  const run = {
    skill,
    roster: parseRoster(roster),
    minimum: parseMinimum(minimum),
    rubricSha256: rubricSha256(),
    product,
    createdAt: new Date().toISOString(),
  };
  return { ...run, configSha256: configSha256(run) };
}

// Walks the evidence tree with an explicit stack; the entry bound keeps the walk finite
// even when a symlink points back up the tree.
function listFiles(dir) {
  const files = [];
  const pending = [dir];
  for (
    let visited = 0;
    visited < MAX_TREE_ENTRIES && pending.length > 0;
    visited += 1
  ) {
    const path = pending.pop();
    if (statSync(path).isDirectory())
      pending.push(...readdirSync(path).map((name) => join(path, name)));
    else files.push(path);
  }
  if (pending.length > 0)
    throw new Error(`${dir} holds more than ${MAX_TREE_ENTRIES} entries`);
  return files.sort();
}

export function buildManifest({ dir, round, sha }) {
  if (!sha || !/^[0-9a-f]{7,40}$/.test(sha))
    throw new Error('--sha must be a commit SHA');
  const files = listFiles(dir)
    .filter((path) => !path.endsWith('manifest.json'))
    .map((path) => ({
      path: relative(dir, path),
      sha256: sha256(readFileSync(path)),
    }));
  if (files.length === 0) throw new Error(`no evidence files under ${dir}`);
  const digest = sha256(JSON.stringify(files));
  return {
    evidenceId: `r${round}-${sha.slice(0, 7)}-${digest.slice(0, 8)}`,
    sha,
    round: Number(round),
    files,
  };
}

const PLACEHOLDER = /\{\{([A-Z_]+)\}\}/g;
const PROMPT_START = '<!-- prompt:start -->';
const PROMPT_END = '<!-- prompt:end -->';
const NO_EVIDENCE_LIST = '- (see the evidence index)';

function promptBody(template) {
  return template.slice(
    template.indexOf(PROMPT_START) + PROMPT_START.length,
    template.indexOf(PROMPT_END)
  );
}

function bulletList(items, fallback) {
  return (items ?? []).map((item) => `- ${item}`).join('\n') || fallback;
}

function promptValues(run, round) {
  return {
    PRODUCT: run.product || 'the product under review',
    ROUND: String(round.round),
    KIND: round.kind,
    START_SHA: round.startSha ?? '(none: baseline)',
    CANDIDATE_SHA: round.candidateSha,
    EVIDENCE_ID: round.evidenceId,
    EVIDENCE_DIR: round.evidenceDir,
    BEFORE_DIR: round.beforeDir ?? '(none: baseline)',
    JOURNEYS: bulletList(round.journeys, NO_EVIDENCE_LIST),
    SCREENS: bulletList(round.screens, NO_EVIDENCE_LIST),
    CHANGES: round.changes || '(baseline: nothing changed yet)',
    SCORE_BEFORE: round.rescoreBefore ? 'yes' : 'no',
  };
}

function fillPlaceholders(prompt, values) {
  const missing = [];
  const rendered = prompt.replace(PLACEHOLDER, (_, key) => {
    if (!(key in values) || values[key] === undefined) missing.push(key);
    return values[key] ?? '';
  });
  if (missing.length > 0)
    throw new Error(`round.json lacks ${[...new Set(missing)].join(', ')}`);
  return rendered;
}

export function renderPrompt(run, round) {
  const prompt = promptBody(readFileSync(promptPath, 'utf8'));
  return fillPlaceholders(prompt, promptValues(run, round)).trim() + '\n';
}

function textOf(opinion) {
  const text = (
    typeof opinion.response === 'string'
      ? opinion.response
      : Object.values(opinion)
          .filter((value) => typeof value === 'string')
          .join('\n')
  ).replace(/[*`_]/g, '');
  const headings = [...text.matchAll(/^#+\s*Ratings\s*$/gim)];
  return headings.length > 0 ? text.slice(headings.at(-1).index) : text;
}

function score(text, label) {
  const match = text.match(
    new RegExp(`^\\s*${label}\\s*:\\s*(\\d+(?:\\.\\d+)?)\\s*(?:/\\s*10)?`, 'im')
  );
  if (!match) return undefined;
  const value = Number(match[1]);
  return value >= 0 && value <= 10 ? value : undefined;
}

function field(text, label) {
  return text
    .match(new RegExp(`^\\s*${label}\\s*:\\s*(.+)$`, 'im'))?.[1]
    ?.trim();
}

export function parseOpinion(opinion) {
  const text = textOf(opinion);
  return {
    candidate: field(text, 'CANDIDATE'),
    evidence: field(text, 'EVIDENCE'),
    designAfter: score(text, 'DESIGN AFTER'),
    uxAfter: score(text, 'UX AFTER'),
    designBefore: score(text, 'DESIGN BEFORE'),
    uxBefore: score(text, 'UX BEFORE'),
    scope: field(text, 'SCOPE')?.toLowerCase(),
    topFix: field(text, 'TOP FIX'),
  };
}

function sameSha(a, b) {
  if (!a || !b) return false;
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  return (
    left.length >= 7 &&
    right.length >= 7 &&
    (left.startsWith(right) || right.startsWith(left))
  );
}

export function readSession(sessionDir) {
  const stage1 = join(sessionDir, 'stage1');
  if (!existsSync(stage1)) return {};
  return Object.fromEntries(
    readdirSync(stage1)
      .filter((name) => /^opinion_[a-z]+\.json$/.test(name))
      .map((name) => [
        name.slice('opinion_'.length, -'.json'.length),
        readJson(join(stage1, name)),
      ])
  );
}

function configProblems(run, round) {
  const problems = [];
  if (configSha256(run) !== run.configSha256)
    problems.push(
      'run.json was edited after init: the roster, minimum or rubric changed'
    );
  if (round.configSha256 !== run.configSha256)
    problems.push(
      'round.json was made for a different roster, minimum or rubric'
    );
  if (run.rubricSha256 !== rubricSha256())
    problems.push(
      'council-review-prompt.md changed during the run: the rubric must stay fixed'
    );
  if (!round.candidateSha || !round.evidenceId)
    problems.push('round.json needs candidateSha and evidenceId');
  return problems;
}

function recordCheck(check, { incomplete, failing }) {
  if (check.status === 'fail') failing.push(`check ${check.name} failed`);
  else if (check.status !== 'pass')
    incomplete.push(
      `check ${check.name} is ${check.status ?? 'unknown'}, not pass`
    );
}

function recordScope(round, { incomplete, failing }) {
  if (round.scopeRespected === false)
    failing.push(
      `scope audit failed: ${round.scopeNotes || 'see round notes'}`
    );
  else if (round.scopeRespected !== true)
    incomplete.push('scope audit not recorded');
}

function carriedApplies(round) {
  const carried = round.carriedBefore;
  return Boolean(
    carried &&
      sameSha(carried.sha, round.startSha) &&
      carried.evidenceId &&
      carried.evidenceId === round.beforeEvidenceId
  );
}

function previousScores(member, round) {
  if (!carriedApplies(round)) return undefined;
  const previous = round.carriedBefore.scores?.[member];
  return previous ? { design: previous.design, ux: previous.ux } : undefined;
}

function blankRow(member) {
  return {
    member,
    designBefore: null,
    designAfter: null,
    uxBefore: null,
    uxAfter: null,
    meets: false,
    topFix: null,
    problem: null,
  };
}

function opinionProblem(opinion) {
  if (!opinion) return 'no review in the council session';
  if (opinion.status !== 'ok')
    return `review ${opinion.status ?? 'missing'}${opinion.error ? `: ${opinion.error}` : ''}`;
  return undefined;
}

function reviewProblem(parsed, round) {
  if (!sameSha(parsed.candidate, round.candidateSha))
    return `reviewed ${parsed.candidate ?? 'no stated commit'}, not ${round.candidateSha}`;
  if (parsed.evidence !== round.evidenceId)
    return `reviewed evidence ${parsed.evidence ?? 'not stated'}, not ${round.evidenceId}`;
  if (parsed.designAfter === undefined || parsed.uxAfter === undefined)
    return 'design or UX score missing or unreadable';
  if (!parsed.topFix) return 'no most important remaining fix named';
  return undefined;
}

// Fills the row's before scores; returns a problem when none are comparable.
function beforeProblem(row, member, parsed, round) {
  if (round.kind === 'baseline') return undefined;
  const before =
    parsed.designBefore !== undefined && parsed.uxBefore !== undefined
      ? { design: parsed.designBefore, ux: parsed.uxBefore }
      : previousScores(member, round);
  if (before === undefined)
    return 'no comparable before score: the previous ratings are for another revision or evidence set, so re-score the before set';
  row.designBefore = before.design;
  row.uxBefore = before.ux;
  return undefined;
}

function scoreOpinion(ctx, member, opinion, row) {
  const { run, round, failing } = ctx;
  const parsed = parseOpinion(opinion);
  row.topFix = parsed.topFix ?? null;
  row.problem = reviewProblem(parsed, round) ?? null;
  if (row.problem !== null) return;
  row.designAfter = parsed.designAfter;
  row.uxAfter = parsed.uxAfter;
  row.problem = beforeProblem(row, member, parsed, round) ?? null;
  if (row.problem !== null) return;
  if (!parsed.scope?.startsWith('respected'))
    failing.push(
      `${member} says the scope was ${parsed.scope ?? 'not assessed'}`
    );
  row.meets = row.designAfter >= run.minimum && row.uxAfter >= run.minimum;
  if (!row.meets)
    failing.push(
      `${member} rated design ${row.designAfter} and UX ${row.uxAfter}; both must be at least ${run.minimum}`
    );
}

function evaluateMember(ctx, member, opinion) {
  const row = blankRow(member);
  row.problem = opinionProblem(opinion) ?? null;
  if (row.problem === null) scoreOpinion(ctx, member, opinion, row);
  return row;
}

function evaluateMembers(run, round, opinions, { rows, incomplete, failing }) {
  const ctx = { run, round, failing };
  for (const member of run.roster) {
    const row = evaluateMember(ctx, member, opinions[member]);
    rows.push(row);
    if (row.problem) incomplete.push(`${member}: ${row.problem}`);
  }
}

function verdictFor(incomplete, failing) {
  if (incomplete.length > 0) return VERDICT.incomplete;
  return failing.length > 0 ? VERDICT.anotherRound : VERDICT.pass;
}

export function evaluateRound(run, round, opinions) {
  const incomplete = configProblems(run, round);
  const failing = [];
  const rows = [];

  const checks = Array.isArray(round.checks) ? round.checks : [];
  if (checks.length === 0)
    incomplete.push('no check results recorded for the candidate');
  for (const check of checks) recordCheck(check, { incomplete, failing });
  recordScope(round, { incomplete, failing });

  evaluateMembers(run, round, opinions, { rows, incomplete, failing });

  const ignored = Object.keys(opinions).filter(
    (member) => !run.roster.includes(member)
  );
  const verdict = verdictFor(incomplete, failing);
  return {
    verdict,
    finished: verdict === VERDICT.pass,
    round: round.round,
    candidateSha: round.candidateSha,
    minimum: run.minimum,
    rows,
    incomplete,
    failing,
    ignored,
  };
}

const cell = (value) =>
  value === null || value === undefined ? '—' : String(value);

export function renderMarkdown(result) {
  const lines = [
    '| Member | Design before | Design after | UX before | UX after | Meets minimum? |',
    '| --- | --- | --- | --- | --- | --- |',
    ...result.rows.map(
      (row) =>
        `| ${row.member} | ${cell(row.designBefore)} | ${cell(row.designAfter)} | ${cell(row.uxBefore)} | ${cell(row.uxAfter)} | ${row.problem ? 'No (review missing)' : row.meets ? 'Yes' : 'No'} |`
    ),
    '',
    `**Verdict: ${result.verdict}** (minimum ${result.minimum}/10 for both design and UX from every member, on ${result.candidateSha})`,
  ];
  for (const reason of [...result.incomplete, ...result.failing])
    lines.push(`- ${reason}`);
  if (result.ignored.length > 0)
    lines.push(
      `- Not on the roster, so not counted: ${result.ignored.join(', ')}`
    );
  return lines.join('\n') + '\n';
}

function flags(argv) {
  const out = {};
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (name.startsWith('--')) {
      const next = argv[index + 1];
      out[name.slice(2)] = next?.startsWith('--') ? 'true' : next;
    }
  }
  return out;
}

function main(argv) {
  const [command, ...rest] = argv;
  const options = flags(rest);
  const required = (...names) => {
    const missing = names.filter((name) => !options[name]);
    if (missing.length > 0)
      throw new Error(`${command} needs --${missing.join(', --')}`);
  };
  switch (command) {
    case 'init': {
      required('skill', 'out');
      const run = initRun(options);
      writeFileSync(options.out, JSON.stringify(run, null, 2) + '\n');
      process.stdout.write(JSON.stringify(run, null, 2) + '\n');
      return 0;
    }
    case 'manifest': {
      required('dir', 'round', 'sha');
      const manifest = buildManifest(options);
      writeFileSync(
        join(options.dir, 'manifest.json'),
        JSON.stringify(manifest, null, 2) + '\n'
      );
      process.stdout.write(manifest.evidenceId + '\n');
      return 0;
    }
    case 'prompt': {
      required('run', 'round', 'out');
      writeFileSync(
        options.out,
        renderPrompt(readJson(options.run), readJson(options.round))
      );
      return 0;
    }
    case 'verdict': {
      required('run', 'round', 'session');
      const result = evaluateRound(
        readJson(options.run),
        readJson(options.round),
        readSession(options.session)
      );
      process.stdout.write(
        options.format === 'markdown'
          ? renderMarkdown(result)
          : JSON.stringify(result, null, 2) + '\n'
      );
      return result.finished
        ? 0
        : result.verdict === VERDICT.incomplete
          ? 3
          : 2;
    }
    default:
      process.stderr.write(
        'usage: council-round.mjs init|manifest|prompt|verdict [options]\n'
      );
      return 64;
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(
      `council-round: ${error instanceof Error ? error.message : String(error)}\n`
    );
    process.exitCode = 1;
  }
}
