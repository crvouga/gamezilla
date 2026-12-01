// @io-wall-ok filesystem
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { capture } from '@pkgs/os-server-ts/command';
import { PACKAGE_ROOT } from './formal-tools';

const REPO_ROOT = join(PACKAGE_ROOT, '../..');
const HARNESS_ARGS = [
  '--tsconfig-override',
  '',
  '--conditions=browser',
  '--conditions=development',
  '--preload',
  '@pkgs/bun-test-solid-client-ts/preload',
];

export type Mutant = {
  readonly id: string;
  readonly package: string;
  readonly file: string;
  readonly search: string;
  readonly replace: string;
  readonly killedBy: {
    readonly package: 'room-root-harness-ts' | 'room-formal-harness-ts';
    readonly file: string;
  };
};

export type MutantRun = { readonly killed: boolean; readonly output: string };

function testArguments(
  config: string,
  testPackage: Mutant['killedBy']['package'],
  file: string
): readonly string[] {
  if (testPackage === 'room-formal-harness-ts')
    return ['test', '--tsconfig-override', config, join('tests', file)];
  const args = [...HARNESS_ARGS];
  args[1] = config;
  return ['test', ...args, join('tests', file)];
}

export function runMutant(mutant: Mutant): MutantRun {
  const sourcePackage = join(REPO_ROOT, 'pkgs', mutant.package);
  const root = join(sourcePackage, '.cache', 'mutants', mutant.id);
  mkdirSync(root, { recursive: true });
  cpSync(join(sourcePackage, 'src'), join(root, 'src'), { recursive: true });
  const target = join(root, 'src', mutant.file);
  const original = readFileSync(target, 'utf8');
  if (original.split(mutant.search).length !== 2)
    throw new Error(
      `mutant ${mutant.id}: pattern must match exactly once in ${mutant.file}`
    );
  writeFileSync(target, original.replace(mutant.search, mutant.replace));
  const config = join(root, 'tsconfig.json');
  writeFileSync(
    config,
    JSON.stringify({
      extends: join(REPO_ROOT, 'tsconfig.json'),
      compilerOptions: {
        paths: { [`@pkgs/${mutant.package}/*`]: [join(root, 'src', '*')] },
      },
    })
  );
  const result = capture(
    'bun',
    [...testArguments(config, mutant.killedBy.package, mutant.killedBy.file)],
    {
      cwd: join(REPO_ROOT, 'pkgs', mutant.killedBy.package),
      timeoutMs: 120_000,
    }
  );
  return {
    killed: result.status !== 0,
    output: `${result.stdout}${result.stderr}`,
  };
}
