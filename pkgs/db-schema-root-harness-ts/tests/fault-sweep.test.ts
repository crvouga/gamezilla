import { describe, expect, test } from 'bun:test';
import {
  openWorld,
  reconcileOnce,
} from '@pkgs/db-schema-root-harness-ts/reconcile-world';
import type { EngineName } from '@pkgs/db-schema-root-harness-ts/reconcile-world-model';
import type { Mutation } from '@pkgs/db-schema-root-harness-ts/schema-chain';

const MUTATIONS: readonly Mutation[] = [
  { kind: 'addColumn', table: 0, type: 'integer', backfilled: true },
  { kind: 'addTable', unique: true },
  { kind: 'addIndex', table: 1, column: 0 },
  { kind: 'addColumn', table: 1, type: 'text', backfilled: false },
];

type Facts = Awaited<
  ReturnType<Awaited<ReturnType<typeof openWorld>>['introspect']>
>;

type OpenedWorld = Awaited<ReturnType<typeof openWorld>>;

/** What one failed reconcile left behind, next to the facts a clean run reaches. */
type PhaseOutcome = {
  readonly engine: EngineName;
  readonly at: number;
  readonly before: Facts;
  readonly after: Facts;
  readonly target: Facts;
};

type Baseline = {
  readonly statements: number;
  readonly finalVersion: number;
  readonly target: string;
  readonly targetFacts: Facts;
};

const SCHEMA_CHANGE =
  /^\s*(CREATE\s+(UNIQUE\s+)?INDEX|CREATE\s+TABLE|ALTER|DROP|UPDATE)/i;

function tablesOf(facts: Facts): string {
  return JSON.stringify(
    [...facts.tables]
      .map(([name, columns]) => [name, [...columns].sort()])
      .sort()
  );
}

function summary(facts: Facts): string {
  return JSON.stringify([tablesOf(facts), [...facts.indexes].sort()]);
}

function schemaChanges(statements: readonly string[]): string[] {
  return statements.filter((s) => SCHEMA_CHANGE.test(s));
}

/** Runs a clean reconcile to measure how many statements the final version takes. */
async function measureFinalReconcile(engine: EngineName): Promise<Baseline> {
  const probe = await openWorld({ engine, mutations: MUTATIONS });
  await reconcileOnce(probe, 0);
  const finalVersion = probe.chain.length - 1;
  probe.controller.arm({ kind: 'none' });
  await reconcileOnce(probe, finalVersion);
  const statements = probe.controller.statements.length;
  const targetFacts = await probe.introspect();
  await probe.dispose();
  expect(statements).toBeGreaterThan(6);
  return {
    statements,
    finalVersion,
    target: summary(targetFacts),
    targetFacts,
  };
}

/** A failed table phase is all-or-nothing on postgres and leaves sqlite untouched. */
function expectNoHalfPhase(outcome: PhaseOutcome): void {
  const { engine, at, before, after, target } = outcome;
  if (engine === 'sqlite') {
    const same = summary(after) === summary(before);
    expect({ at, same }).toEqual({ at, same: true });
    return;
  }
  const whole =
    tablesOf(after) === tablesOf(before) ||
    tablesOf(after) === tablesOf(target);
  expect({ at, whole }).toEqual({ at, whole: true });
}

/** After a failure, a clean retry converges and a repeat applies nothing. */
async function expectRetryConverges(
  world: OpenedWorld,
  baseline: Baseline,
  at: number
): Promise<void> {
  world.controller.arm({ kind: 'none' });
  await reconcileOnce(world, baseline.finalVersion);
  expect({
    at,
    converged: summary(await world.introspect()),
  }).toEqual({
    at,
    converged: baseline.target,
  });
  world.controller.arm({ kind: 'none' });
  await reconcileOnce(world, baseline.finalVersion);
  expect(schemaChanges(world.controller.statements)).toEqual([]);
}

/** Fails the final reconcile at statement `at` and checks what the failure left behind. */
async function failAndRecover(
  engine: EngineName,
  kind: 'fail' | 'lose-connection',
  at: number,
  baseline: Baseline
): Promise<void> {
  const world = await openWorld({ engine, mutations: MUTATIONS });
  try {
    await reconcileOnce(world, 0);
    const beforeFacts = await world.introspect();
    world.controller.arm({ kind, at });
    await expect(reconcileOnce(world, baseline.finalVersion)).rejects.toThrow();
    const injected = world.controller.injected;
    world.controller.disarm();
    const afterFacts = await world.introspect();
    expect({ engine, kind, at, injected }).toEqual({
      engine,
      kind,
      at,
      injected: true,
    });
    expectNoHalfPhase({
      engine,
      at,
      before: beforeFacts,
      after: afterFacts,
      target: baseline.targetFacts,
    });
    await expectRetryConverges(world, baseline, at);
  } finally {
    await world.dispose();
  }
}

describe.each(['postgres', 'sqlite'] as const)(
  '%s: a failure at every statement boundary of a reconcile',
  (engine: EngineName) => {
    test('never leaves a half-applied table phase, and a retry always converges', async () => {
      const baseline = await measureFinalReconcile(engine);
      for (const kind of ['fail', 'lose-connection'] as const) {
        for (let at = 1; at <= baseline.statements; at += 1) {
          await failAndRecover(engine, kind, at, baseline);
        }
      }
    }, 120_000);

    test('an ambiguous commit is safe to retry: nothing is applied twice', async () => {
      const world = await openWorld({ engine, mutations: MUTATIONS });
      try {
        const finalVersion = world.chain.length - 1;
        await reconcileOnce(world, 0);
        world.controller.arm({ kind: 'ambiguous-commit' });
        await expect(reconcileOnce(world, finalVersion)).rejects.toThrow(
          'after COMMIT'
        );
        world.controller.arm({ kind: 'none' });
        await reconcileOnce(world, finalVersion);
        world.controller.arm({ kind: 'none' });
        await reconcileOnce(world, finalVersion);
        expect(schemaChanges(world.controller.statements)).toEqual([]);
      } finally {
        await world.dispose();
      }
    });
  }
);
