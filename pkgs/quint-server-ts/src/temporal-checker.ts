// @io-wall-ok filesystem
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { wallStopwatch } from '@pkgs/quint-shared-ts/wall';
import { APALACHE_VERSION } from './apalache';
import { quintModuleName } from './model-source';
import { runQuint } from './run-quint';
import { QUINT_CLI } from './simulate';
import type { TemporalOptions } from './temporal';
import { temporalStep } from './temporal-step';

type TemporalCheckerInput = {
  readonly options: TemporalOptions;
  readonly apalacheHome: string;
  readonly env: Record<string, string>;
  readonly deadlineMs: number;
};

function compileArgs(
  options: TemporalOptions,
  module: string,
  step: string | undefined
): string[] {
  return [
    QUINT_CLI,
    'compile',
    options.specPath,
    '--main',
    module,
    '--target',
    'tlaplus',
    '--verbosity',
    '0',
    '--apalache-version',
    APALACHE_VERSION,
    '--temporal',
    options.properties.join(','),
    ...(step === undefined ? [] : ['--step', step]),
    ...((options.invariants?.length ?? 0) === 0
      ? []
      : ['--invariant', (options.invariants ?? []).join(' and ')]),
  ];
}

function tlcArgs(
  apalacheHome: string,
  cfg: string,
  tla: string,
  outDir: string
): string[] {
  return [
    '-Xmx2048m',
    '-Xms2048m',
    '-Xss8m',
    '-cp',
    join(apalacheHome, 'lib/apalache.jar'),
    'tlc2.TLC',
    '-deadlock',
    '-workers',
    '2',
    '-lncheck',
    'final',
    '-config',
    cfg,
    '-metadir',
    join(outDir, 'states'),
    tla,
  ];
}

function isTlcViolation(code: number | null): boolean {
  return code !== null && code >= 10 && code <= 14;
}

export async function runTemporalChecker(input: TemporalCheckerInput) {
  const { options, env, deadlineMs } = input;
  const elapsed = wallStopwatch();
  const module = quintModuleName(options.specPath);
  const tla = join(options.outDir, `${module}.tla`);
  const step = temporalStep(readFileSync(options.specPath, 'utf8'), module);
  const compiled = await runQuint({
    args: compileArgs(options, module, step),
    cwd: options.outDir,
    env,
    timeoutMs: deadlineMs,
    apalacheHome: input.apalacheHome,
  });
  if (compiled.code !== 0 || compiled.timedOut) return compiled;
  writeFileSync(tla, compiled.stdout);
  const cfg = writeTlcConfig(options, module);
  const args = tlcArgs(input.apalacheHome, cfg, tla, options.outDir);
  writeFileSync(join(options.outDir, 'tlc-command.json'), JSON.stringify(args));
  const checked = await runQuint({
    executable: 'java',
    args,
    cwd: options.outDir,
    env,
    timeoutMs: Math.max(1, deadlineMs - elapsed()),
  });
  const violation = isTlcViolation(checked.code);
  return {
    ...checked,
    output: `${checked.output}${violation ? '\ncounter-example from TLC\n' : ''}`,
  };
}

function writeTlcConfig(options: TemporalOptions, module: string): string {
  const cfg = join(options.outDir, `${module}.cfg`);
  writeFileSync(
    cfg,
    [
      'INIT q_init',
      'NEXT q_step',
      ...((options.invariants?.length ?? 0) === 0 ? [] : ['INVARIANT q_inv']),
      'PROPERTY q_temporalProps',
      '',
    ].join('\n')
  );
  return cfg;
}
