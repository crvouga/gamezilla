// @io-wall-ok process environment

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lastSegment } from '@pkgs/os-shared-ts/slash-path';
import { simulate } from '@pkgs/quint-server-ts/simulate';
import type { ItfState, ItfTrace } from '@pkgs/quint-shared-ts/itf';
import { quintEqual } from '@pkgs/quint-shared-ts/itf';
import type { QuintBinding } from '@pkgs/quint-shared-ts/registry';
import { quintBinding } from '@pkgs/quint-shared-ts/registry';
import { describeStep } from '@pkgs/quint-shared-ts/replay';

import type { QuintHarnessWorld } from './quint-world';
import type { Scenario } from './snapshot-worlds';

const SETTLE_MS = 15_000;
const DEFAULT_CANDIDATES = 64;

export type QuintWalk = {
  readonly packageName: string;
  readonly specUri: string;
  readonly maxSteps: number;
  readonly candidates?: number;
  readonly score?: (trace: ItfTrace) => number;
};

export function distinctActions(trace: ItfTrace): number {
  return new Set(trace.states.map((state) => state.action)).size;
}

export function reaches(trace: ItfTrace, actions: readonly string[]): number {
  const taken = new Set(trace.states.map((state) => state.action));
  return actions.filter((action) => taken.has(action)).length;
}

const REPO_ROOT = join(import.meta.dir, '../../..');

function modelOf(specUri: string): string {
  return lastSegment(specUri).replace(/\.qnt$/, '');
}

function best(
  traces: readonly ItfTrace[],
  score: (trace: ItfTrace) => number
): ItfTrace {
  const [first, ...rest] = traces;
  if (first === undefined) throw new Error('quint drew no traces');
  return rest.reduce((top, t) => (score(t) > score(top) ? t : top), first);
}

function draw(walk: QuintWalk): { trace: ItfTrace; seed: string } {
  const drawn = simulate({
    specPath: join(REPO_ROOT, walk.specUri),
    traces: walk.candidates ?? DEFAULT_CANDIDATES,
    maxSteps: walk.maxSteps,
    outDir: join(
      process.env['HARNESS_REPORT_DIR'] ?? tmpdir(),
      'alloy',
      'quint-walks',
      modelOf(walk.specUri)
    ),
  });
  return {
    trace: best(drawn.traces, walk.score ?? distinctActions),
    seed: drawn.seed,
  };
}

async function settle(
  w: QuintHarnessWorld,
  binding: QuintBinding<unknown>,
  state: ItfState
): Promise<void> {
  const reached = async () => {
    const seen = await binding.observe(w);
    return Object.entries(seen).every(([name, value]) => {
      const want = state.vars[name];
      return want !== undefined && quintEqual(want, value);
    });
  };
  await w.quiet
    .until(reached, { pred: (ok) => ok, maxMs: SETTLE_MS })
    .catch(() => undefined);
}

export function quintWalk(walk: QuintWalk): Scenario {
  const model = modelOf(walk.specUri);
  return {
    name: `a ${model} trace drawn by Quint`,
    run: async (s, capture) => {
      const binding = quintBinding(model);
      const { trace, seed } = draw(walk);
      const ctx = {
        packageName: walk.packageName,
        specUri: walk.specUri,
        model,
        trace: 1,
        seed,
        testId: `alloy.${model}.walk`,
        title: `${model} walk`,
      };
      const w: QuintHarnessWorld = {
        s,
        quiet: s,
        ctx,
        memo: new Map(),
        calls: [],
      };
      for (const [step, state] of trace.states.entries()) {
        const act = binding.actions[state.action];
        if (act === undefined) {
          throw new Error(`${model} has no binding for ${state.action}`);
        }
        await act(w, state.picks);
        await settle(w, binding, state);
        if (step < trace.states.length - 1) {
          await capture(`step ${String(step)}: ${describeStep(state)}`);
        }
      }
    },
  };
}
