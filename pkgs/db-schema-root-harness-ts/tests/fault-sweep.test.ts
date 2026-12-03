import { describe, expect, test } from 'bun:test';
import {
  type EngineName,
  openWorld,
  reconcileOnce,
} from '@pkgs/db-schema-root-harness-ts/reconcile-world';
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

describe.each(['postgres', 'sqlite'] as const)(
  '%s: a failure at every statement boundary of a reconcile',
  (engine: EngineName) => {
    test('never leaves a half-applied table phase, and a retry always converges', async () => {
      const probe = await openWorld({ engine, mutations: MUTATIONS });
      await reconcileOnce(probe, 0);
      const finalVersion = probe.chain.length - 1;
      probe.controller.arm({ kind: 'none' });
      await reconcileOnce(probe, finalVersion);
      const statements = probe.controller.statements.length;
      const targetFacts = await probe.introspect();
      const target = summary(targetFacts);
      await probe.dispose();
      expect(statements).toBeGreaterThan(6);

      for (const kind of ['fail', 'lose-connection'] as const) {
        for (let at = 1; at <= statements; at += 1) {
          const world = await openWorld({ engine, mutations: MUTATIONS });
          try {
            await reconcileOnce(world, 0);
            const beforeFacts = await world.introspect();
            const before = summary(beforeFacts);
            world.controller.arm({ kind, at });
            await expect(reconcileOnce(world, finalVersion)).rejects.toThrow();
            const injected = world.controller.injected;
            world.controller.disarm();
            const afterFacts = await world.introspect();
            const after = summary(afterFacts);
            expect({ engine, kind, at, injected }).toEqual({
              engine,
              kind,
              at,
              injected: true,
            });
            if (engine === 'sqlite') {
              expect({ at, same: after === before }).toEqual({
                at,
                same: true,
              });
            } else {
              const whole =
                tablesOf(afterFacts) === tablesOf(beforeFacts) ||
                tablesOf(afterFacts) === tablesOf(targetFacts);
              expect({ at, whole }).toEqual({ at, whole: true });
            }
            world.controller.arm({ kind: 'none' });
            await reconcileOnce(world, finalVersion);
            expect({
              at,
              converged: summary(await world.introspect()),
            }).toEqual({
              at,
              converged: target,
            });
            world.controller.arm({ kind: 'none' });
            await reconcileOnce(world, finalVersion);
            expect(
              world.controller.statements.filter((s) =>
                /^\s*(CREATE\s+(UNIQUE\s+)?INDEX|CREATE\s+TABLE|ALTER|DROP|UPDATE)/i.test(
                  s
                )
              )
            ).toEqual([]);
          } finally {
            await world.dispose();
          }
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
        const changes = world.controller.statements.filter((s) =>
          /^\s*(CREATE\s+(UNIQUE\s+)?INDEX|CREATE\s+TABLE|ALTER|DROP|UPDATE)/i.test(
            s
          )
        );
        expect(changes).toEqual([]);
      } finally {
        await world.dispose();
      }
    });
  }
);
