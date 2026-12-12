import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  requireNumber,
  requireNumberArray,
  requireRecord,
} from './checked-json';
import { needsOf } from './workflow-shape';

type Matrix = {
  needs: readonly string[];
  strategy: {
    'max-parallel': number;
    matrix: { shard: readonly number[] };
  };
};

function matrixJobOf(value: unknown, id: string): Matrix {
  const job = requireRecord(value, `job ${id}`);
  const strategy = requireRecord(job['strategy'], `${id} strategy`);
  const matrix = requireRecord(strategy['matrix'], `${id} matrix`);
  return {
    needs: needsOf(job['needs'], `${id} needs`),
    strategy: {
      'max-parallel': requireNumber(
        strategy['max-parallel'],
        `${id} max-parallel`
      ),
      matrix: { shard: requireNumberArray(matrix['shard'], `${id} shard`) },
    },
  };
}

const RELEASES: Record<string, number> = {
  'verify-nightly-admission': 6,
  'verify-nightly-performance': 783,
  'verify-nightly-random': 481,
  'verify-nightly-browser': 796,
};
const DURATIONS = [880, 1244, 801, 765, 707, 823, 973, 1607];
const HANDOFF = 3;

function visualJobs(): Readonly<Record<string, Matrix>> {
  const jobs = requireRecord(
    requireRecord(
      Bun.YAML.parse(
        readFileSync(
          join(
            import.meta.dirname,
            '../../../.github/workflows/verify-nightly.yml'
          ),
          'utf8'
        )
      ),
      'nightly workflow'
    )['jobs'],
    'nightly workflow jobs'
  );
  return Object.fromEntries(
    Object.entries(jobs)
      .filter(([id]) => id.startsWith('verify-nightly-visual'))
      .map(([id, job]) => [id, matrixJobOf(job, id)])
  );
}

function jobReadyAt(job: Matrix): number {
  return (
    Math.max(
      ...job.needs.map((dep) => present(RELEASES[dep], 'releases[dep]'))
    ) + HANDOFF
  );
}

function scheduleShards(
  job: Matrix,
  starts: Map<number, number>,
  finishes: number[]
): void {
  const runners = Array<number>(job.strategy['max-parallel']).fill(
    jobReadyAt(job)
  );
  for (const shard of job.strategy.matrix.shard) {
    runners.sort((a, b) => a - b);
    const start = present(runners[0], 'runners[0]');
    const finish = start + present(DURATIONS[shard - 1], 'duration[shard - 1]');
    starts.set(shard, start);
    finishes.push(finish);
    runners[0] = finish + HANDOFF;
  }
}

// regression: nightly-visual-seven-waits-for-second-wave
test('the eight cold visual partitions fit before the minute-37 guard on the recorded runner timeline', () => {
  const starts = new Map<number, number>();
  const finishes: number[] = [];
  for (const job of Object.values(visualJobs())) {
    scheduleShards(job, starts, finishes);
  }
  expect([...starts.keys()].sort((a, b) => a - b)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8,
  ]);
  expect(finishes).toHaveLength(8);
  expect(Math.max(...finishes)).toBeLessThan(37 * 60);
  expect(starts.get(5)).toBeLessThan(900);
  expect(starts.get(7)).toBe(
    present(
      RELEASES['verify-nightly-performance'],
      "RELEASES['verify-nightly-performance']"
    ) + HANDOFF
  );
});
