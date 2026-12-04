// @io-wall-ok filesystem process

import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import type { ItfTrace } from '@pkgs/quint-shared-ts/itf';
import { decodeItfTrace, renderQuint } from '@pkgs/quint-shared-ts/itf';
import type { ModelParameters } from '@pkgs/quint-shared-ts/registry';
import { quintSeed } from '@pkgs/quint-shared-ts/wall';
import { cachedQuintDir } from './draw-cache';
import { instantiatedModelInput } from './model-input';
import { instantiateModel, modelParameterId } from './model-parameters';
import { modelSourceKey, quintModuleName } from './model-source';

export const QUINT_CLI = Bun.resolveSync(
  '@informalsystems/quint/dist/src/cli.js',
  import.meta.dir
);

export type SimulateOptions = {
  readonly specPath: string;
  readonly traces: number;
  readonly maxSteps: number;
  readonly outDir?: string;
  readonly seed?: string;
  readonly parameters?: ModelParameters;
};

export type SimulateResult = {
  readonly seed: string;
  readonly invariants: readonly string[];
  readonly traces: readonly ItfTrace[];
};

const INVARIANT = /^\s*val\s+(inv[A-Z]\w*)\b/gm;

export function modelInvariants(source: string): readonly string[] {
  return [...source.matchAll(INVARIANT)].map((match) => match[1] ?? '');
}

function traceKey(trace: ItfTrace): string {
  return trace.states
    .map(
      (state) =>
        `${state.action}(${Object.entries(state.picks)
          .map(([name, value]) => `${name}=${renderQuint(value)}`)
          .join(',')})`
    )
    .join(' ');
}

export function simulate(options: SimulateOptions): SimulateResult {
  const seed = options.seed ?? quintSeed();
  const source = readFileSync(options.specPath, 'utf8');
  const invariants = modelInvariants(source);
  const parameters = options.parameters ?? {};
  instantiateModel(source, quintModuleName(options.specPath), parameters);
  const sourceKey = modelSourceKey(options.specPath);
  const parameterKey = modelParameterId(parameters);
  const itfDir = cachedQuintDir({
    source: parameterKey === '' ? sourceKey : `${sourceKey}\0${parameterKey}`,
    seed,
    traces: options.traces,
    maxSteps: options.maxSteps,
    produce: (dir) => {
      const specPath =
        Object.keys(parameters).length === 0
          ? options.specPath
          : instantiatedModelInput(options.specPath, dir, parameters);
      runQuint({ ...options, specPath }, seed, invariants, dir);
      loadTraces(dir, options.specPath);
    },
  });
  if (options.outDir === undefined) {
    return { seed, invariants, traces: loadTraces(itfDir, options.specPath) };
  }
  removeTree(options.outDir);
  mkdirSync(options.outDir, { recursive: true });
  copyItf(itfDir, options.outDir, options.specPath);
  return {
    seed,
    invariants,
    traces: loadTraces(options.outDir, options.specPath),
  };
}

function runQuint(
  options: SimulateOptions,
  seed: string,
  invariants: readonly string[],
  outDir: string
): void {
  const result = spawnSync(
    process.execPath,
    [
      QUINT_CLI,
      'run',
      options.specPath,
      '--main',
      quintModuleName(options.specPath),
      '--backend',
      'typescript',
      '--mbt',
      '--seed',
      seed,
      '--max-samples',
      String(options.traces),
      '--n-traces',
      String(options.traces),
      '--max-steps',
      String(options.maxSteps),
      '--out-itf',
      join(outDir, 'trace-{seq}.itf.json'),
      '--verbosity',
      '0',
      ...(invariants.length === 0 ? [] : ['--invariants', ...invariants]),
    ],
    { encoding: 'utf8' }
  );
  if (result.status === 0) return;
  throw new Error(
    [
      `quint run ${options.specPath} failed (seed ${seed}):`,
      ...(invariants.length === 0
        ? []
        : [`invariants checked: ${invariants.join(', ')}`]),
      result.error?.message ?? '',
      result.stdout.trim(),
      result.stderr.trim(),
    ]
      .filter((part) => part.length > 0)
      .join('\n')
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function itfMeta(trace: unknown): Record<string, unknown> | undefined {
  if (!isRecord(trace)) return undefined;
  const meta: unknown = trace['#meta'];
  if (meta === undefined) return undefined;
  if (!isRecord(meta)) throw new Error('ITF trace #meta must be an object');
  return meta;
}

function copyItf(from: string, to: string, specPath: string): void {
  for (const file of readdirSync(from)) {
    if (!file.endsWith('.itf.json')) continue;
    const trace: unknown = JSON.parse(readFileSync(join(from, file), 'utf8'));
    const meta = itfMeta(trace);
    if (meta === undefined) {
      copyFileSync(join(from, file), join(to, file));
      continue;
    }
    meta['source'] = basename(specPath);
    writeFileSync(join(to, file), `${JSON.stringify(trace, null, 2)}\n`);
  }
}

function loadTraces(dir: string, specPath: string): ItfTrace[] {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.itf.json'))
    .sort((a, b) => traceSeq(a) - traceSeq(b));
  const seen = new Set<string>();
  const traces: ItfTrace[] = [];
  for (const file of files) {
    const trace = decodeItfTrace(
      JSON.parse(readFileSync(join(dir, file), 'utf8'))
    );
    const key = traceKey(trace);
    if (seen.has(key)) {
      rmSync(join(dir, file));
      continue;
    }
    seen.add(key);
    traces.push(trace);
  }
  if (traces.length === 0)
    throw new Error(`quint run ${specPath} wrote no traces`);
  if (traces.some((trace) => trace.states.length === 0)) {
    throw new Error(
      `quint run ${specPath} drew an empty trace: its init is never true (note \`x' = a and b\` reads as \`(x' = a) and b\`)`
    );
  }
  return traces;
}

function traceSeq(file: string): number {
  return Number(/trace-(\d+)\.itf\.json$/.exec(file)?.[1] ?? 0);
}
