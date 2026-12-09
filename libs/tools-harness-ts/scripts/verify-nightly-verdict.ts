#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { appendFileSync } from 'node:fs';
import { failureIssueTitle, fileFailureIssue } from './ci-failure-issue';
import {
  isRecord,
  isString,
  optional,
  parseJson,
  recordOf,
} from './json-narrow';
import { GAME_SPEC_NIGHTS } from './nightly-game-spec-turn';
import { NIGHTLY_SUITES } from './verify-profile';

export type NeedsResults = Readonly<
  Record<string, { readonly result?: string }>
>;

export type NightlyGroup = {
  readonly name: string;
  readonly summary: string;
  readonly result: string;
  readonly reproduce: string;
};

const JOB_PREFIX = 'verify-nightly-';
export const NIGHTLY_VISUAL_JOBS: readonly string[] = [
  'verify-nightly-visual',
  'verify-nightly-visual-after-performance',
  'verify-nightly-visual-after-random',
  'verify-nightly-visual-after-browser',
  'verify-nightly-visual-after-browser-single',
];
export const NIGHTLY_COVERAGE_JOBS: readonly string[] = [
  'verify-nightly-coverage',
  'verify-nightly-coverage-after-browser',
];
const ISSUE_TITLE = failureIssueTitle('Verify Nightly');
const GATE_SUMMARY =
  'The complete verification catalog at nightly depth: every Quint trace, five times the property runs';

const ROTATING_GATE_SUMMARY = `Nightly-depth gate with one of ${GAME_SPEC_NIGHTS} UTC turns of numbered game specs. Dispatch group=gate for all turns.`;

function isSuiteName(name: string): name is keyof typeof NIGHTLY_SUITES {
  return Object.hasOwn(NIGHTLY_SUITES, name);
}

function groupSummary(name: string): string {
  if (name === 'pr-load')
    return 'Concurrent verification of historical PR workloads';
  if (name === 'gate') return GATE_SUMMARY;
  if (name === 'storybook')
    return 'Storybook browser comparisons and retained pixel evidence';
  return isSuiteName(name) ? NIGHTLY_SUITES[name].summary : 'Unknown group';
}

export function nightlyGroupNames(selection = 'all'): readonly string[] {
  const names = ['gate', ...Object.keys(NIGHTLY_SUITES)];
  if (selection === 'all') return names;
  if (selection === 'storybook' || selection === 'pr-load') return [selection];
  if (!names.includes(selection))
    throw new Error(`Unknown nightly group: ${selection}`);
  return [selection];
}

export function tracksNightlyIssue(
  selection: string,
  ref: string | undefined
): boolean {
  return selection === 'all' && ref === 'refs/heads/main';
}

function reproduceGroup(name: string): string {
  if (name === 'pr-load')
    return 'Dispatch Verify Nightly with the same pr-load-revisions';
  if (name === 'browser')
    return 'gh workflow run verify-nightly.yml -f group=browser -f browser-partition=<the partition its job summary names>';
  return name === 'storybook'
    ? 'bun storybook:test'
    : `bun verify-nightly ${name}`;
}

function groupResult(name: string, needs: NeedsResults): string {
  const jobs =
    name === 'visual'
      ? NIGHTLY_VISUAL_JOBS
      : name === 'coverage'
        ? NIGHTLY_COVERAGE_JOBS
        : [`${JOB_PREFIX}${name}`];
  const results = jobs.map((job) => needs[job]?.result ?? 'missing');
  return results.find((result) => result !== 'success') ?? 'success';
}

export function nightlyGroups(
  needs: NeedsResults,
  selection = 'all'
): readonly NightlyGroup[] {
  const names = nightlyGroupNames(selection);
  const reported = Object.keys(needs)
    .filter((job) => job !== 'verify-nightly-admission')
    .filter((job) => !NIGHTLY_VISUAL_JOBS.includes(job))
    .filter((job) => !NIGHTLY_COVERAGE_JOBS.includes(job))
    .filter(
      (job) =>
        !['verify-nightly-storybook', 'verify-nightly-pr-load'].includes(job) ||
        needs[job]?.result !== 'skipped'
    )
    .map((job) =>
      job.startsWith(JOB_PREFIX) ? job.slice(JOB_PREFIX.length) : job
    );
  const groups =
    selection === 'all' ? [...new Set([...names, ...reported])] : names;
  return groups.map((name) => ({
    name,
    summary:
      selection === 'all' && name === 'gate'
        ? ROTATING_GATE_SUMMARY
        : groupSummary(name),
    result: groupResult(name, needs),
    reproduce: reproduceGroup(name),
  }));
}

export function scopeNotes(groups: readonly NightlyGroup[]): string[] {
  return groups
    .filter(
      (group) =>
        isSuiteName(group.name) &&
        NIGHTLY_SUITES[group.name].nightlyScope === 'rotating'
    )
    .map(
      (group) =>
        `verify-nightly:${group.name} ran this night's turn of its partitions, not its whole suite; each runner's job summary names its partition and how many nights run them all.`
    );
}

export function failedGroups(
  groups: readonly NightlyGroup[]
): readonly NightlyGroup[] {
  return groups.filter((group) => group.result !== 'success');
}

export function formatNightlyTable(
  groups: readonly NightlyGroup[],
  selection = 'all'
): string {
  const width = Math.max(...groups.map((group) => group.name.length));
  const failed = failedGroups(groups);
  const scope = selection === 'all' ? 'nightly' : 'selected diagnostic';
  return [
    selection === 'all'
      ? 'Nightly verification'
      : `Nightly diagnostic: ${selection} (not a complete Nightly verdict)`,
    '',
    ...groups.map(
      (group) =>
        `${group.name.padEnd(width + 2)}${group.result === 'success' ? 'PASS' : group.result.toUpperCase()}`
    ),
    '',
    failed.length === 0
      ? `Every ${scope} group passed`
      : `${failed.length} of ${groups.length} ${scope} groups did not pass`,
    ...(selection === 'all' ? [ROTATING_GATE_SUMMARY] : []),
    ...scopeNotes(groups),
  ].join('\n');
}

export function formatNightlyMarkdown(
  groups: readonly NightlyGroup[],
  run: { readonly url: string; readonly sha: string },
  selection = 'all'
): string {
  const failed = failedGroups(groups);
  return [
    `## ${failed.length === 0 ? '✅' : '❌'} ${selection === 'all' ? 'Nightly verification' : `Nightly diagnostic: ${selection}`}`,
    '',
    `Commit \`${run.sha}\`. Logs and artifacts: ${run.url}`,
    '',
    '| Group | Result | What it runs | Run it again |',
    '|---|---|---|---|',
    ...groups.map(
      (group) =>
        `| \`verify-nightly:${group.name}\` | ${group.result === 'success' ? 'PASS' : `**${group.result}**`} | ${group.summary} | \`${group.reproduce}\` |`
    ),
    '',
    ...scopeNotes(groups).flatMap((note) => [note, '']),
    ...(failed.length === 0
      ? []
      : [
          'Check out the commit above and run the command of a red group. Its job log names the failing task, the seed it drew and the replay command; its artifact holds the reports. Pin what it found as a regression in the suite that found it, so future verification replays it. Classify security exposure or data loss as P1 (immediate containment); other regressions as P2 (triage by the next working day). The pinned regression is a gate test, which every Release then runs. The assigned owner must resolve or explicitly track remaining failures; a diagnostic rerun cannot close this issue.',
          '',
        ]),
  ].join('\n');
}

function isNeedsJob(value: unknown): value is { readonly result?: string } {
  return isRecord(value) && optional(isString)(value['result']);
}

function parseNeeds(text: string): NeedsResults {
  return parseJson(text, recordOf(isNeedsJob), 'NEEDS');
}

function withEvidenceNotes(
  group: NightlyGroup,
  env: NodeJS.ProcessEnv
): NightlyGroup {
  if (!env['STORYBOOK_EVIDENCE_RUN'] || group.name !== 'storybook')
    return group;
  return {
    ...group,
    summary: 'Encrypted evidence transfer only; no browser tests executed',
    reproduce: 'Re-dispatch the same evidence run and recipient public key',
  };
}

function runUrlFor(env: NodeJS.ProcessEnv): string {
  const server = env['GITHUB_SERVER_URL'] ?? 'https://github.com';
  return `${server}/${env['GITHUB_REPOSITORY'] ?? ''}/actions/runs/${env['GITHUB_RUN_ID'] ?? ''}`;
}

function nightlyMarkdown(
  groups: readonly NightlyGroup[],
  env: NodeJS.ProcessEnv,
  selection: string
): string {
  const report = formatNightlyMarkdown(
    groups,
    { url: runUrlFor(env), sha: env['GITHUB_SHA'] ?? '' },
    selection
  );
  return selection === 'all'
    ? report
    : `Diagnostic scope: ${selection}. This is not a complete Nightly verdict.\n\n${report}`;
}

function writeCiOutputs(
  env: NodeJS.ProcessEnv,
  markdown: string,
  passed: boolean
): void {
  if (env['GITHUB_STEP_SUMMARY'])
    appendFileSync(env['GITHUB_STEP_SUMMARY'], markdown);
  if (env['GITHUB_OUTPUT'])
    appendFileSync(env['GITHUB_OUTPUT'], `passed=${String(passed)}\n`);
}

function printVerdict(
  env: NodeJS.ProcessEnv,
  groups: readonly NightlyGroup[],
  failed: readonly NightlyGroup[],
  selection: string
): void {
  if (env['STORYBOOK_EVIDENCE_RUN'])
    process.stdout.write(
      'Evidence transfer only; no browser tests executed.\n'
    );
  process.stdout.write(`${formatNightlyTable(groups, selection)}\n`);
  for (const group of failed)
    process.stdout.write(
      `::error title=verify-nightly:${group.name}::${group.result} — ${group.summary}\n`
    );
}

function main(env: NodeJS.ProcessEnv): number {
  const selection = env['NIGHTLY_GROUP'] || 'all';
  const groups = nightlyGroups(parseNeeds(env['NEEDS'] ?? '{}'), selection).map(
    (group) => withEvidenceNotes(group, env)
  );
  const failed = failedGroups(groups);
  const markdown = nightlyMarkdown(groups, env, selection);
  writeCiOutputs(env, markdown, failed.length === 0);
  printVerdict(env, groups, failed, selection);
  const runUrl = runUrlFor(env);
  if (tracksNightlyIssue(selection, env['GITHUB_REF']))
    fileFailureIssue({
      repository: env['GITHUB_REPOSITORY'] ?? '',
      title: ISSUE_TITLE,
      markdown,
      red: failed.length > 0,
      owner: env['NIGHTLY_OWNER'] ?? '',
      runUrl,
    });
  return failed.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exit(main(process.env));
