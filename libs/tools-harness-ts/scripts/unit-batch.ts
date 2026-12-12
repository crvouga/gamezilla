// @io-wall-ok filesystem process environment
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  batchArguments,
  missingTestPackages,
  type TestPackage,
  testBatches,
} from './bun-test-batches';
import { jsonRecordField } from './json-fields';
import type { PlannedTask } from './turbo-preflight';

const ROOT = join(import.meta.dirname, '../../..');
export const BATCH_ID = '@libs/tools-harness-ts#verify:unit-batch:';
export const BATCH_ENV = 'VERIFY_UNIT_BATCH_';
const SLOTS = 4;
const MEMBER = /^(libs|pkgs)\/[a-z0-9-]+-ts$/;
type Member = TestPackage & { readonly hash: string };

function read(directory: string, file: string): unknown {
  return JSON.parse(readFileSync(join(ROOT, directory, file), 'utf8'));
}

function member(directory: string, hash: string): Member {
  if (!MEMBER.test(directory) || !/^[a-f0-9]{16}$/.test(hash))
    throw new Error('Invalid unit batch identity');
  const command = jsonRecordField(read(directory, 'package.json'), 'scripts')?.[
    'test'
  ];
  if (typeof command !== 'string')
    throw new Error('Missing test command in ' + directory);
  return { directory, hash, command };
}

function repeatedDomSetup(item: Member): boolean {
  if (!item.command.includes('--preload')) return false;
  const files = new Bun.Glob('tests/**/*.{test,spec}.{ts,tsx,js,jsx}');
  let count = 0;
  for (const _file of files.scanSync({ cwd: join(ROOT, item.directory) })) {
    count += 1;
    if (count > 3) return true;
  }
  return false;
}

function standardPackage(directory: string): boolean {
  if (
    !MEMBER.test(directory) ||
    existsSync(join(ROOT, directory, 'bunfig.toml'))
  )
    return false;
  return (
    !existsSync(join(ROOT, directory, 'turbo.json')) ||
    jsonRecordField(read(directory, 'turbo.json'), 'tasks')?.['test'] ===
      undefined
  );
}

function eligible(task: PlannedTask, consumed: ReadonlySet<string>): Member[] {
  if (
    task.hit ||
    task.cacheable === false ||
    consumed.has(task.taskId) ||
    !task.taskId.startsWith('@') ||
    !task.taskId.endsWith('#test')
  )
    return [];
  if (task.dependencies.some((id) => !id.endsWith('#src'))) return [];
  const directory = task.taskId.slice(1, -5);
  if (!standardPackage(directory)) return [];
  const item = member(directory, task.hash);
  return repeatedDomSetup(item) ? [] : [item];
}

export function batchMembers(value: string): Member[] {
  return value.split(',').map((entry) => {
    const [dir = '', hash = ''] = entry.split('@');
    return member(dir, hash);
  });
}

export function unitAssignments(tasks: readonly PlannedTask[]) {
  const consumed = new Set(tasks.flatMap((task) => task.dependencies));
  const candidates = tasks.flatMap((task) => eligible(task, consumed));
  const groups = testBatches(candidates).filter((group) => group.length > 1);
  const ids = new Set<string>();
  const slots: string[][] = [];
  for (const [i, group] of groups.entries()) {
    const slot = i % SLOTS;
    const entries = slots[slot] ?? [];
    for (const item of group) {
      ids.add('@' + item.directory + '#test');
      entries.push(item.directory + '@' + item.hash);
    }
    slots[slot] = entries;
  }
  return { ids, slots: slots.map((items) => items.join(',')) };
}

export function configureBatches(
  slots: readonly string[],
  env: NodeJS.ProcessEnv
): string[] {
  if (slots.length > SLOTS) throw new Error('Too many unit batches');
  return slots.map((entry, index) => {
    env[BATCH_ENV + index] = entry;
    return BATCH_ID + index;
  });
}

async function runBatch(
  batch: readonly Member[],
  report: string
): Promise<void> {
  const proc = Bun.spawn([process.execPath, ...batchArguments(batch, report)], {
    cwd: ROOT,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if ((await proc.exited) !== 0)
    throw new Error(
      'Unit tests failed for ' + batch.map((item) => item.directory).join(', ')
    );
  const missing = missingTestPackages(batch, readFileSync(report, 'utf8'));
  if (missing.length)
    throw new Error('No test results for ' + missing.join(', '));
}

async function main(): Promise<void> {
  const slot = process.argv[2];
  const assignment = process.env[BATCH_ENV + slot];
  if (!assignment) throw new Error('No unit batch assignment');
  const dir = mkdtempSync(join(tmpdir(), 'unit-batch-'));
  try {
    for (const [index, group] of testBatches(
      batchMembers(assignment)
    ).entries()) {
      process.stdout.write(
        'Unit tests for ' +
          group.map((item) => item.directory).join(', ') +
          '\n'
      );
      await runBatch(group, join(dir, String(index) + '.xml'));
    }
  } finally {
    removeTree(dir);
  }
}

if (import.meta.main) await main();
