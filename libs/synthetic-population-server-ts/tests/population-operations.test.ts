import { describe, expect, test } from 'bun:test';
import type { AppPermission } from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { SyntheticPopulationRepository } from '@libs/synthetic-population-server-ts/synthetic-population-repository';
import {
  commandAllSyntheticUsers,
  commandSyntheticUser,
  configureSyntheticPopulation,
  inspectSyntheticUser,
  POPULATION_BULK_BATCH_SIZE,
  replaySyntheticUser,
} from '@libs/synthetic-population-shared-ts/population-operations';
import { POPULATION_REPLAY_DECISIONS_SHOWN } from '@libs/synthetic-population-shared-ts/population-views';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  ADMIN,
  grantAdministration,
  PERSON,
  type PopulationEngine,
  populationEngine,
} from './population-engine';
import {
  type PopulationFixture,
  usingPopulation,
} from './synthetic-population-fixture';

type Fixture = PopulationFixture;

function administeredWith<T>(
  desired: number,
  body: (fixture: Fixture) => Promise<T>
): Promise<T> {
  return usingPopulation(desired, { engine: true }, async (fixture) => {
    await grantAdministration(fixture, [ADMIN.accountId]);
    return body(fixture);
  });
}

function administered<T>(body: (fixture: Fixture) => Promise<T>): Promise<T> {
  return administeredWith(1, body);
}

function eventNamed(
  name: string
): (event: { readonly event: string }) => boolean {
  return (event) => event.event === name;
}

function pausedFlag(user: { readonly paused: boolean }): boolean {
  return user.paused;
}

function phaseOf(outcome: { readonly phase: string }): string {
  return outcome.phase;
}

function commandName(command: { readonly command: string }): string {
  return command.command;
}

function stepKey(step: { readonly step_key: string }): string {
  return step.step_key;
}

function otherSyntheticPopulationGrants(
  permission: AppPermission
): AppPermission[] {
  return Object.values(PERMISSION).filter(
    (key) => key !== permission && key.startsWith('synthetic-population:')
  );
}

type Attempt = (
  engine: PopulationEngine,
  args: unknown
) => Promise<{ readonly refused: unknown; readonly outcome: unknown }>;

const configure: Attempt = (engine, args) =>
  engine.run(configureSyntheticPopulation, args);
const commandUser: Attempt = (engine, args) =>
  engine.run(commandSyntheticUser, args);
const inspect: Attempt = (engine, args) =>
  engine.run(inspectSyntheticUser, args);
const commandEvery: Attempt = (engine, args) =>
  engine.run(commandAllSyntheticUsers, args);
const replay: Attempt = (engine, args) => engine.run(replaySyntheticUser, args);

const GRANTS: readonly (readonly [string, Attempt, AppPermission])[] = [
  [
    configureSyntheticPopulation.name,
    configure,
    PERMISSION.syntheticPopulationConfigure,
  ],
  [
    commandSyntheticUser.name,
    commandUser,
    PERMISSION.syntheticPopulationControl,
  ],
  [inspectSyntheticUser.name, inspect, PERMISSION.syntheticPopulationInspect],
  [
    commandAllSyntheticUsers.name,
    commandEvery,
    PERMISSION.syntheticPopulationControl,
  ],
  [replaySyntheticUser.name, replay, PERMISSION.syntheticPopulationReplay],
];

describe('administrative operations are refused before they run', () => {
  test('a person without the grant is refused every operation and nothing changes', () =>
    administered(async (f) => {
      const { lease } = await f.claim(f.workers[0]);
      const userId = lease.userId;
      const config = await f.repo.config();
      const engine = populationEngine(f, PERSON);
      const attempts: readonly (readonly [Attempt, unknown])[] = [
        [configure, { ...config, desired: 9 }],
        [commandUser, { userId, command: 'pause' }],
        [inspect, { userId }],
        [commandEvery, { command: 'pause-all' }],
        [replay, { userId }],
      ];
      for (const [attempt, args] of attempts) {
        const result = await attempt(engine, args);
        expect(result.refused).not.toBeNull();
        expect(result.outcome).toBeNull();
      }
      expect((await f.repo.config()).desired).toBe(config.desired);
      expect((await f.repo.users()).map(pausedFlag)).toEqual([false]);
      expect(
        (await f.repo.events(null)).filter(eventNamed('AdministrativeCommand'))
      ).toEqual([]);
    }));

  test.each(GRANTS)(
    'only the grant for %s admits it',
    (name, attempt, permission) =>
      administered(async (f) => {
        const { lease } = await f.claim(f.workers[0]);
        const args = {
          ...(await f.repo.config()),
          userId: lease.userId,
          command:
            name === commandAllSyntheticUsers.name ? 'pause-all' : 'pause',
        };
        const others = otherSyntheticPopulationGrants(permission);
        await grantAdministration(f, [ADMIN.accountId], others);
        const refused = await attempt(populationEngine(f, ADMIN), args);
        expect(refused.refused).not.toBeNull();
        await grantAdministration(f, [ADMIN.accountId], [permission]);
        const admitted = await attempt(populationEngine(f, ADMIN), args);
        expect(admitted.refused).toBeNull();
      })
  );
});

describe('configuring the population', () => {
  test('saves the new settings and reports them as the result', () =>
    administered(async (f) => {
      const config = await f.repo.config();
      const result = await populationEngine(f, ADMIN).run(
        configureSyntheticPopulation,
        { ...config, desired: 7 }
      );
      expect(result.outcome).toMatchObject({
        phase: 'succeeded',
        result: { config: { desired: 7, revision: config.revision + 1 } },
      });
      expect((await f.repo.config()).desired).toBe(7);
    }));

  test('a stale revision is refused and the settings are kept', () =>
    administered(async (f) => {
      const config = await f.repo.config();
      const engine = populationEngine(f, ADMIN);
      await engine.run(configureSyntheticPopulation, { ...config, desired: 7 });
      const stale = await engine.run(configureSyntheticPopulation, {
        ...config,
        desired: 8,
      });
      expect(stale.outcome).toMatchObject({
        phase: 'rejected',
        code: 'configuration_changed',
      });
      expect((await f.repo.config()).desired).toBe(7);
    }));

  test('two saves from the same revision let exactly one win', () =>
    administered(async (f) => {
      const config = await f.repo.config();
      const engine = populationEngine(f, ADMIN);
      const first = await engine.submit(configureSyntheticPopulation, {
        ...config,
        desired: 3,
      });
      const second = await engine.submit(configureSyntheticPopulation, {
        ...config,
        desired: 8,
      });
      await engine.settle();
      const outcomes = [
        await engine.outcomeOf(configureSyntheticPopulation, first.mutationId),
        await engine.outcomeOf(configureSyntheticPopulation, second.mutationId),
      ];
      expect(outcomes.map(phaseOf).sort()).toEqual(['rejected', 'succeeded']);
      expect((await f.repo.config()).revision).toBe(config.revision + 1);
    }));
});

describe('configuring the population under contention', () => {
  test('an effect that landed before its result was recorded is recognised, not refused', () =>
    administered(async (f) => {
      const config = await f.repo.config();
      const engine = populationEngine(f, ADMIN);
      const submitted = await engine.submit(configureSyntheticPopulation, {
        ...config,
        desired: 5,
      });
      await f.admin.configure(
        { ...config, desired: 5 },
        ADMIN.accountId,
        `${submitted.mutationId}:configure`
      );
      await f.db.run(
        sql`UPDATE sync_engine_operations SET status = ${'accepted'} WHERE mutation_id = ${submitted.mutationId}`
      );
      await f.db.run(sql`INSERT INTO sync_engine_operation_steps
      (id, created_at, updated_at, mutation_id, step_key, status, idempotency_key, attempts, started_at)
      VALUES (${'step-1'}, ${'2026-01-01T00:00:00.000Z'}, ${'2026-01-01T00:00:00.000Z'}, ${submitted.mutationId}, ${'configure'}, ${'started'}, ${`${submitted.mutationId}:configure`}, ${1}, ${'2026-01-01T00:00:00.000Z'})`);
      await engine.settle();
      expect(
        await engine.outcomeOf(
          configureSyntheticPopulation,
          submitted.mutationId
        )
      ).toMatchObject({
        phase: 'succeeded',
        result: { config: { desired: 5 } },
      });
      expect((await f.repo.config()).revision).toBe(config.revision + 1);
    }));
});

describe('commanding one Synthetic User', () => {
  test.each([
    ['pause', true],
    ['resume', false],
  ] as const)('%s changes only that user', (command, paused) =>
    administeredWith(2, async (f) => {
      const first = await f.claim(f.workers[0]);
      const second = await f.claim(f.workers[1]);
      const result = await populationEngine(f, ADMIN).run(
        commandSyntheticUser,
        {
          userId: first.lease.userId,
          command,
        }
      );
      expect(result.outcome).toMatchObject({ phase: 'succeeded' });
      expect((await f.sessions.renew(first.lease))?.paused).toBe(paused);
      expect((await f.sessions.renew(second.lease))?.paused).toBe(false);
      expect(
        (await f.repo.events(first.lease.userId)).filter(
          eventNamed('AdministrativeCommand')
        )
      ).toHaveLength(1);
      expect(f.notifications()).toBeGreaterThanOrEqual(0);
    })
  );

  test('a restart reaches the Worker as a command to complete', () =>
    administered(async (f) => {
      const assignment = await f.claim(f.workers[0]);
      await populationEngine(f, ADMIN).run(commandSyntheticUser, {
        userId: assignment.lease.userId,
        command: 'restart',
      });
      const renewal = await f.sessions.renew(assignment.lease);
      expect(renewal?.commands.map(commandName)).toEqual(['restart']);
    }));

  test('inspecting asks the Worker for a capture', () =>
    administered(async (f) => {
      const assignment = await f.claim(f.workers[0]);
      const result = await populationEngine(f, ADMIN).run(
        inspectSyntheticUser,
        {
          userId: assignment.lease.userId,
        }
      );
      expect(result.outcome).toMatchObject({ phase: 'succeeded' });
      expect(
        (await f.repo.user(assignment.lease.userId))?.inspection_requested_at
      ).not.toBeNull();
    }));
});

describe('commanding one Synthetic User that is missing or already acted on', () => {
  test('an unknown user is refused definitively', () =>
    administered(async (f) => {
      const result = await populationEngine(f, ADMIN).run(
        commandSyntheticUser,
        {
          userId: 'nobody',
          command: 'pause',
        }
      );
      expect(result.outcome).toMatchObject({
        phase: 'rejected',
        code: 'synthetic_user_not_found',
      });
    }));

  test('an effect that landed before its result was recorded is not applied twice', () =>
    administered(async (f) => {
      const assignment = await f.claim(f.workers[0]);
      const engine = populationEngine(f, ADMIN);
      const submitted = await engine.submit(commandSyntheticUser, {
        userId: assignment.lease.userId,
        command: 'pause',
      });
      await f.admin.command(
        assignment.lease.userId,
        { operationId: submitted.mutationId, command: 'pause' },
        ADMIN.accountId
      );
      await engine.settle();
      expect(
        await engine.outcomeOf(commandSyntheticUser, submitted.mutationId)
      ).toMatchObject({ phase: 'succeeded' });
      expect(
        (await f.repo.events(assignment.lease.userId)).filter(
          eventNamed('AdministrativeCommand')
        )
      ).toHaveLength(1);
    }));
});

async function addUsers(f: Fixture, count: number): Promise<void> {
  const at = new Date(f.clock.now()).toISOString();
  for (let index = 0; index < count; index += 1)
    await f.db.run(sql`INSERT INTO population_users
      (id, created_at, updated_at, username, region, activity, generation, paused)
      VALUES (${`bulk-${String(index).padStart(5, '0')}`}, ${at}, ${at}, ${`bulk_${String(index)}`}, ${'Berlin, DE'}, ${'offline'}, ${1}, ${false})`);
}

async function pausedCount(f: Fixture, paused: boolean): Promise<number> {
  const [row] = await f.db.query(
    sql<{
      n: number;
    }>`SELECT COUNT(*) AS n FROM population_users WHERE deleted_at IS NULL AND paused = ${paused}`
  );
  return Number(row?.n);
}

describe('commanding every Synthetic User', () => {
  test('pausing and resuming change all of them, in the order asked', () =>
    administeredWith(2, async (f) => {
      const first = await f.claim(f.workers[0]);
      const second = await f.claim(f.workers[1]);
      const engine = populationEngine(f, ADMIN);
      const pause = await engine.run(commandAllSyntheticUsers, {
        command: 'pause-all',
      });
      expect(pause.outcome).toMatchObject({
        phase: 'succeeded',
        result: { command: 'pause-all', usersReached: 2, batches: 1 },
      });
      for (const lease of [first.lease, second.lease])
        expect((await f.sessions.renew(lease))?.paused).toBe(true);
      await engine.run(commandAllSyntheticUsers, { command: 'resume-all' });
      expect((await f.repo.users()).map(pausedFlag)).toEqual([false, false]);
    }));

  test('a large population is reached in bounded batches', () =>
    administeredWith(1, async (f) => {
      const total = POPULATION_BULK_BATCH_SIZE * 2 + 100;
      await addUsers(f, total);
      const result = await populationEngine(f, ADMIN).run(
        commandAllSyntheticUsers,
        { command: 'pause-all' }
      );
      expect(result.outcome).toMatchObject({
        phase: 'succeeded',
        result: { usersReached: total, batches: 3 },
      });
      expect(await pausedCount(f, true)).toBe(total);
      const steps = await f.db.query(
        sql<{
          step_key: string;
        }>`SELECT step_key FROM sync_engine_operation_steps ORDER BY step_key`
      );
      expect(steps.map(stepKey)).toEqual([
        'batch:0',
        'batch:1',
        'batch:2',
        'begin',
        'finish',
      ]);
    }));
});

describe('commanding every Synthetic User across interruptions', () => {
  test('a command interrupted between batches resumes without repeating finished ones', () =>
    administeredWith(1, async (f) => {
      await addUsers(f, POPULATION_BULK_BATCH_SIZE + 10);
      const engine = populationEngine(f, ADMIN);
      const submitted = await engine.submit(commandAllSyntheticUsers, {
        command: 'pause-all',
      });
      const bulk = (
        await import(
          '@libs/synthetic-population-server-ts/synthetic-population-bulk-command'
        )
      ).SyntheticPopulationBulkCommands;
      await new bulk(f.db, f.ports).begin(
        { operationId: submitted.mutationId, command: 'pause-all' },
        ADMIN.accountId
      );
      await engine.settle();
      expect(
        await engine.outcomeOf(commandAllSyntheticUsers, submitted.mutationId)
      ).toMatchObject({
        phase: 'succeeded',
        result: { usersReached: POPULATION_BULK_BATCH_SIZE + 10 },
      });
      expect(
        (await f.repo.events(null)).filter(eventNamed('AdministrativeCommand'))
      ).toHaveLength(1);
    }));
});

async function recordDecision(
  f: Fixture,
  userId: string,
  selected: string,
  draws: readonly number[] | 'unreadable'
): Promise<void> {
  const replay =
    draws === 'unreadable'
      ? 'not json'
      : JSON.stringify({
          hasActiveMatch: false,
          hasQueueEntry: false,
          availableSpaces: [],
          paused: false,
          draining: false,
          sessionElapsedMs: 0,
          sessionLimitMs: 1_000,
          hostingWeight: 0,
          draws,
          selected: { activity: selected, targetControlId: null },
        });
  await new SyntheticPopulationRepository(f.db, f.ports).event({
    userId,
    name: 'DecisionSelected',
    context: { replay },
  });
  f.clock.advance(1_000);
}

describe('replaying decisions', () => {
  test('reports which recorded choices the current policy makes again', () =>
    administered(async (f) => {
      const assignment = await f.claim(f.workers[0]);
      const userId = assignment.lease.userId;
      await recordDecision(f, userId, 'browsing', [0.95]);
      await recordDecision(f, userId, 'playing', [0.95]);
      await recordDecision(f, userId, 'browsing', 'unreadable');
      const result = await populationEngine(f, ADMIN).run(replaySyntheticUser, {
        userId,
      });
      expect(result.outcome).toMatchObject({
        phase: 'succeeded',
        result: {
          userId,
          scope: 'recorded-decision-policy',
          examined: 3,
          reproduced: 1,
          changed: 1,
          unavailable: 1,
        },
      });
    }));
});

describe('replaying decisions in bulk', () => {
  test('keeps the result bounded however many decisions were recorded', () =>
    administered(async (f) => {
      const assignment = await f.claim(f.workers[0]);
      const userId = assignment.lease.userId;
      for (let index = 0; index < 100; index += 1)
        await recordDecision(f, userId, 'browsing', [0.95]);
      const result = await populationEngine(f, ADMIN).run(replaySyntheticUser, {
        userId,
      });
      expect(result.outcome).toMatchObject({
        phase: 'succeeded',
        result: { examined: 100, reproduced: 100 },
      });
      if (result.outcome?.phase !== 'succeeded') throw new Error('unsettled');
      expect(result.outcome.result.decisions).toHaveLength(
        POPULATION_REPLAY_DECISIONS_SHOWN
      );
    }));

  test('an unknown user is refused definitively', () =>
    administered(async (f) => {
      const result = await populationEngine(f, ADMIN).run(replaySyntheticUser, {
        userId: 'nobody',
      });
      expect(result.outcome).toMatchObject({
        phase: 'rejected',
        code: 'synthetic_user_not_found',
      });
    }));
});
