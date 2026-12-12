import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  requireNumberArray,
  requireRecord,
  requireString,
} from './checked-json';

const root = join(import.meta.dirname, '../../..');
const ui = join(root, 'pkgs/ui-root-harness-ts');
type VisualJob = {
  readonly env: { readonly PWTEST_SHARD_WEIGHTS: string };
  readonly strategy: { readonly matrix: { readonly shard: readonly number[] } };
};

function visualJobOf(value: unknown, id: string): VisualJob {
  const job = requireRecord(value, `job ${id}`);
  const env = requireRecord(job['env'], `${id} env`);
  const matrix = requireRecord(
    requireRecord(job['strategy'], `${id} strategy`)['matrix'],
    `${id} matrix`
  );
  return {
    env: {
      PWTEST_SHARD_WEIGHTS: requireString(
        env['PWTEST_SHARD_WEIGHTS'],
        `${id} PWTEST_SHARD_WEIGHTS`
      ),
    },
    strategy: {
      matrix: { shard: requireNumberArray(matrix['shard'], `${id} shard`) },
    },
  };
}

const workflow = {
  jobs: Object.fromEntries(
    Object.entries(
      requireRecord(
        requireRecord(
          Bun.YAML.parse(
            readFileSync(
              join(root, '.github/workflows/verify-nightly.yml'),
              'utf8'
            )
          ),
          'nightly workflow'
        )['jobs'],
        'nightly workflow jobs'
      )
    )
      .filter(([id]) => id.startsWith('verify-nightly-visual'))
      .map(([id, job]) => [id, visualJobOf(job, id)])
  ),
};

async function collected(dir: string, shard: number, weights: string) {
  const result = Bun.spawn(
    [
      'node',
      join(ui, 'node_modules/@playwright/test/cli.js'),
      'test',
      '--list',
      '--fully-parallel',
      `--shard=${shard}/8`,
    ],
    {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...process.env,
        JEST_WORKER_ID: '',
        PWTEST_SHARD_WEIGHTS: weights,
      },
    }
  );
  const [code, stdout, stderr] = await Promise.all([
    result.exited,
    new Response(result.stdout).text(),
    new Response(result.stderr).text(),
  ]);
  expect(code, stderr).toBe(0);
  return Array.from(stdout.matchAll(/case (\d+)$/gm), (m) => Number(m[1]));
}

// regression: nightly-visual-end-shards-outlast-guard
test('all eight jobs use the same Playwright allocation with smaller end partitions', async () => {
  const allocations = new Map<number, string>();
  for (const [id, job] of Object.entries(workflow.jobs)) {
    if (!id.startsWith('verify-nightly-visual')) continue;
    for (const shard of job.strategy.matrix.shard)
      allocations.set(shard, job.env.PWTEST_SHARD_WEIGHTS);
  }
  expect([...allocations.keys()].sort((a, b) => a - b)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8,
  ]);
  expect(new Set(allocations.values()).size).toBe(1);
  const weights = present(allocations.get(1), 'allocations.get(1)');
  const shares = weights.split(':').map(Number);
  expect(shares).toHaveLength(8);
  expect(shares.every((n) => Number.isSafeInteger(n) && n > 0)).toBe(true);
  const average = shares.reduce((sum, value) => sum + value, 0) / 8;
  expect(
    present(shares[4], 'shares[4]') + present(shares[6], 'shares[6]')
  ).toBeLessThan(2 * average);
  const cache = join(ui, '.cache');
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, 'visual-shard-contract-'));
  try {
    const total = 80;
    writeFileSync(
      join(dir, 'inventory.spec.ts'),
      `import { test } from '@playwright/test';
       for (let i = 0; i < ${total}; i++) test('case ' + i, () => {});`
    );
    const [first, last] = await Promise.all([
      collected(dir, 1, weights),
      collected(dir, 8, weights),
    ]);
    expect(first[0]).toBe(0);
    expect(last.at(-1)).toBe(total - 1);
    expect(first.length).toBeLessThan(total / 8);
    expect(last.length).toBeLessThan(total / 8);
  } finally {
    removeTree(dir, { whenLocked: 'leave' });
  }
}, 15_000);
