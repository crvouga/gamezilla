import { parseJunit } from '@libs/harness-ts/junit-cases';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

export type TestPackage = {
  readonly directory: string;
  readonly command: string;
};

const SOLID =
  'bun test --tsconfig-override ../../tsconfig.json --conditions=browser --conditions=development --preload @pkgs/bun-test-solid-client-ts/preload tests';
const MAX_PACKAGES = 8;

function profile(item: TestPackage): 'plain' | 'solid' | null {
  if (!/^(libs|pkgs)\/[a-z0-9-]+-ts$/.test(item.directory)) return null;
  if (item.directory.endsWith('-harness-ts')) return null;
  if (['pkgs/feedback-server-ts', 'pkgs/os-server-ts'].includes(item.directory))
    return null;
  if (item.command === 'bun test tests' || item.command === 'bun test tests/')
    return 'plain';
  return item.command === SOLID ? 'solid' : null;
}

export function testBatches<T extends TestPackage>(
  items: readonly T[],
  coverage = false
): T[][] {
  const groups: T[][] = [];
  const byProfile = new Map<string, T[]>();
  for (const item of items) {
    const key = profile(item);
    if (key === null || (coverage && key === 'solid')) {
      groups.push([item]);
      continue;
    }
    let group = byProfile.get(key);
    if (!group || group.length >= MAX_PACKAGES) {
      group = [];
      groups.push(group);
      byProfile.set(key, group);
    }
    group.push(item);
  }
  return groups;
}

export function batchArguments(
  batch: readonly TestPackage[],
  report: string
): string[] {
  const first = batch[0];
  if (
    !first ||
    !profile(first) ||
    batch.some((item) => profile(item) !== profile(first))
  )
    throw new Error('Incompatible Bun test packages');
  const args = [
    'test',
    '--isolate',
    '--reporter=junit',
    '--reporter-outfile=' + report,
  ];
  if (profile(first) === 'solid') {
    args.push(
      '--tsconfig-override',
      './tsconfig.json',
      '--conditions=browser',
      '--conditions=development',
      '--preload',
      './pkgs/bun-test-solid-client-ts/src/preload.ts'
    );
  }
  return [...args, ...batch.map((item) => './' + item.directory + '/tests/')];
}

export function missingTestPackages(
  batch: readonly TestPackage[],
  xml: string
): string[] {
  const seen = new Set(
    parseJunit(xml).map(
      (item) => slashPath(item.file).replace(/^\.\//, '').split('/tests/')[0]
    )
  );
  return batch.map((item) => item.directory).filter((dir) => !seen.has(dir));
}
