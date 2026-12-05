#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { jsonField } from './json-fields';

const REPO_ROOT = join(import.meta.dirname, '../../..');

const workflows = readdirSync(join(REPO_ROOT, '.github/workflows'))
  .filter((file) => /\.ya?ml$/.test(file))
  .map((file) => `.github/workflows/${file}`);
if (workflows.length === 0) throw new Error('No native CI workflows found');
function verifyQueue(concurrency: unknown, location: string): void {
  if (typeof concurrency !== 'object' || concurrency === null) return;
  if (!('queue' in concurrency)) return;
  const queue = concurrency.queue;
  if (queue !== 'single' && queue !== 'max')
    throw new Error(`${location}: concurrency.queue must be single or max`);
  const cancelInProgress = jsonField(concurrency, 'cancel-in-progress');
  if (
    queue === 'max' &&
    cancelInProgress !== undefined &&
    cancelInProgress !== false
  )
    throw new Error(`${location}: queue max requires cancel-in-progress false`);
}

function jobConcurrencies(workflow: unknown): [string, unknown][] {
  const jobs = jsonField(workflow, 'jobs');
  if (typeof jobs !== 'object' || jobs === null) return [];
  return Object.keys(jobs).map((id): [string, unknown] => [
    id,
    jsonField(jsonField(jobs, id), 'concurrency'),
  ]);
}

for (const file of workflows) {
  const workflow: unknown = Bun.YAML.parse(
    readFileSync(join(REPO_ROOT, file), 'utf8')
  );
  verifyQueue(jsonField(workflow, 'concurrency'), file);
  for (const [id, concurrency] of jobConcurrencies(workflow))
    verifyQueue(concurrency, `${file}: ${id}`);
}
const QUEUE_DIAGNOSTIC =
  '^unexpected key "queue" for "concurrency" section\\. expected one of "cancel-in-progress", "group"$';
const GHAW_CACHE_MODE_DIAGNOSTIC =
  '^unexpected key "cache-mode" for "job" section\\.';
const GHAW_COPILOT_PERM_DIAGNOSTIC =
  '^unknown permission scope "(?:copilot-requests|vulnerability-alerts)"\\.';
const GHAW_JOB_WORKFLOW_DIAGNOSTIC =
  '^property "workflow_(?:repository|sha|ref|file_path)" is not defined in object type ';
const GHAW_CP_R_DIAGNOSTIC =
  '^shellcheck reported issue in this script: SC2336:';

const selected = spawnSync('mise', ['which', 'actionlint'], {
  cwd: REPO_ROOT,
  encoding: 'utf8',
});
if (selected.error !== undefined || selected.status !== 0) {
  console.error(
    `verify:actionlint: cannot resolve the pinned tool: ${selected.error?.message ?? selected.stderr.trim()}`
  );
  process.exit(selected.status ?? 1);
}
const executable = selected.stdout.trim();
if (!isAbsolute(executable)) {
  console.error(
    'verify:actionlint: mise did not select an absolute executable'
  );
  process.exit(1);
}
const result = spawnSync(
  executable,
  [
    '-color',
    '-config-file',
    '.github/actionlint.yaml',
    '-ignore',
    QUEUE_DIAGNOSTIC,
    '-ignore',
    GHAW_CACHE_MODE_DIAGNOSTIC,
    '-ignore',
    GHAW_COPILOT_PERM_DIAGNOSTIC,
    '-ignore',
    GHAW_JOB_WORKFLOW_DIAGNOSTIC,
    '-ignore',
    GHAW_CP_R_DIAGNOSTIC,
    ...workflows,
  ],
  {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  }
);
if (result.error !== undefined) {
  console.error(
    `verify:actionlint: ${result.error.message} — run mise install`
  );
}
process.exit(result.status ?? 1);
