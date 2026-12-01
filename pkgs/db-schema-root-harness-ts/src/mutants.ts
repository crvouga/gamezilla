// @io-wall-ok filesystem
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { capture } from '@pkgs/os-server-ts/command';
import { PACKAGE_ROOT, REPO_ROOT } from './toolchain';

export type Mutant = {
  readonly id: string;
  readonly package: string;
  readonly file: string;
  readonly search: string;
  readonly replace: string;
  readonly killedBy: readonly {
    readonly file: string;
    readonly pattern: string;
  }[];
};

export type MutantRun = { readonly killed: boolean; readonly output: string };

export function runMutant(mutant: Mutant): MutantRun {
  const packageDir = join(REPO_ROOT, 'pkgs', mutant.package);
  const root = join(packageDir, '.cache', 'mutants', mutant.id);
  mkdirSync(root, { recursive: true });
  cpSync(join(packageDir, 'src'), join(root, 'src'), { recursive: true });
  const target = join(root, 'src', mutant.file);
  const original = readFileSync(target, 'utf8');
  if (original.split(mutant.search).length !== 2) {
    throw new Error(
      `mutant ${mutant.id}: pattern must match exactly once in ${mutant.file}`
    );
  }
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
  const outputs: string[] = [];
  let killed = false;
  for (const { file, pattern } of mutant.killedBy) {
    const result = capture(
      'bun',
      [
        'test',
        '--tsconfig-override',
        config,
        '-t',
        pattern,
        join('tests', file),
      ],
      { cwd: PACKAGE_ROOT, timeoutMs: 120_000 }
    );
    outputs.push(`${result.stdout}${result.stderr}`);
    if (result.status !== 0) killed = true;
  }
  return { killed, output: outputs.join('\n') };
}
