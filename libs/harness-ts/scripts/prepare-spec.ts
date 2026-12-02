// @io-wall-ok filesystem process environment dynamic
import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  DEFAULT_MAX_STEPS,
  DEFAULT_TRACES,
  findQuintBinding,
} from '@pkgs/quint-shared-ts/registry';
import {
  type ModelDraw,
  modelDrawBatches,
  parseModelDraws,
} from './spec-parts';
import { packageSpecs } from './spec-sources';

type DrawWorker = {
  readonly exited: Promise<number>;
  readonly exitCode: number | null;
  kill(): void;
};

async function loadBindings(dir: string): Promise<void> {
  const bindings = join(dir, 'tests/quint');
  for (const file of [
    ...new Bun.Glob('**/*.binding.ts').scanSync(bindings),
  ].sort())
    await import(join(bindings, file));
}

function modelDraws(models: readonly string[]): ModelDraw[] {
  const draws: ModelDraw[] = [];
  for (const path of models) {
    const model = basename(path, '.qnt');
    const binding = findQuintBinding(model);
    if (binding === undefined) {
      console.warn(
        `quint: model ${model} has no binding; test:spec will fail it`
      );
      continue;
    }
    draws.push({
      path,
      traces: binding.traces ?? DEFAULT_TRACES,
      maxSteps: binding.maxSteps ?? DEFAULT_MAX_STEPS,
    });
  }
  return draws;
}

function spawnDrawWorkers(
  dir: string,
  batches: readonly (readonly ModelDraw[])[]
): DrawWorker[] {
  return batches.map((batch) =>
    Bun.spawn(
      [process.execPath, import.meta.path, '--draw', JSON.stringify(batch)],
      {
        cwd: dir,
        env: { ...process.env },
        stdout: 'inherit',
        stderr: 'inherit',
      }
    )
  );
}

function stopWorkers(workers: readonly DrawWorker[]): void {
  for (const worker of workers) {
    if (worker.exitCode === null) worker.kill();
  }
}

async function awaitDrawWorkers(workers: readonly DrawWorker[]): Promise<void> {
  const codes = await Promise.all(workers.map((worker) => worker.exited));
  if (codes.some((code) => code !== 0))
    throw new Error('Quint preparation failed');
}

async function main(): Promise<void> {
  if (process.env['PBT_RANDOM'] === '1') return;
  const dir = process.cwd();
  const models = packageSpecs(
    dir,
    resolve(import.meta.dirname, '../../..')
  ).filter((path) => path.endsWith('.qnt'));
  if (models.length === 0) return;
  await loadBindings(dir);
  process.env['HARNESS_REPORT_DIR'] = join(
    dir,
    '.cache/harness-report/prepared'
  );
  const workers = spawnDrawWorkers(dir, modelDrawBatches(modelDraws(models)));
  try {
    await awaitDrawWorkers(workers);
  } finally {
    stopWorkers(workers);
    removeTree(join(dir, '.cache/prepared-spec-traces'), {
      whenLocked: 'leave',
    });
  }
}

async function drawBatch(draws: readonly ModelDraw[]): Promise<void> {
  const [
    { modelParameterCases, modelParameterId },
    { quintModuleName },
    { simulate },
  ] = await Promise.all([
    import('@pkgs/quint-server-ts/model-parameters'),
    import('@pkgs/quint-server-ts/model-source'),
    import('@pkgs/quint-server-ts/simulate'),
  ]);
  const output = join(process.cwd(), '.cache/prepared-spec-traces');
  for (const draw of draws) {
    const source = readFileSync(draw.path, 'utf8');
    const cases = modelParameterCases(source, quintModuleName(draw.path));
    for (const parameters of cases) {
      const id = modelParameterId(parameters);
      process.stdout.write(
        `quint: preparing ${basename(draw.path)}${id === '' ? '' : ` [${id}]`}\n`
      );
      simulate({
        specPath: draw.path,
        parameters,
        traces: draw.traces,
        maxSteps: draw.maxSteps,
        outDir: join(output, basename(draw.path, '.qnt'), id),
      });
    }
  }
}

if (import.meta.main) {
  if (process.argv[2] === '--draw')
    await drawBatch(
      parseModelDraws(present(process.argv[3], 'process.argv[3]'))
    );
  else await main();
  process.exit(0);
}
