import { afterEach, describe, expect, test } from 'bun:test';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { SignInInbox } from '@libs/synthetic-population-server-ts/sign-in-inbox';
import { SyntheticPopulationRepository } from '@libs/synthetic-population-server-ts/synthetic-population-repository';
import {
  syntheticPopulationDirectory,
  syntheticPopulationOverview,
  syntheticPopulationUser,
  syntheticPopulationUserEvents,
} from '@libs/synthetic-population-shared-ts/population-queries';
import {
  POPULATION_DIRECTORY_PAGE_SIZE,
  POPULATION_EVENT_CONTEXT_LIMIT,
} from '@libs/synthetic-population-shared-ts/population-views';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  ADMIN,
  grantAdministration,
  PERSON,
  populationEngine,
} from './population-engine';
import { syntheticPopulationFixture } from './synthetic-population-fixture';

type Fixture = Awaited<ReturnType<typeof syntheticPopulationFixture>>;

let open: Fixture | undefined;

afterEach(async () => {
  await open?.db.disconnect();
  open = undefined;
});

async function fixtureWithUsers(desired: number): Promise<Fixture> {
  open = await syntheticPopulationFixture(desired, { engine: true });
  return open;
}

const LINK = 'https://app.example.test/sso-callback?email_link=one';

describe('every Synthetic Population read is a permission-gated query', () => {
  test('a person without the grant is denied each read', async () => {
    const f = await fixtureWithUsers(1);
    const assignment = (await f.controller.claim(f.workers[0]!))!;
    await grantAdministration(f, [ADMIN.accountId]);
    const id = assignment.lease.userId;
    const engine = populationEngine(f, PERSON);
    expect(await engine.read(syntheticPopulationOverview, {})).toBe('denied');
    expect(
      await engine.read(syntheticPopulationDirectory, { q: '', cursor: null })
    ).toBe('denied');
    expect(await engine.read(syntheticPopulationUser, { id })).toBe('denied');
    expect(await engine.read(syntheticPopulationUserEvents, { id })).toBe(
      'denied'
    );
  });

  test('viewing the panel does not allow inspecting a Synthetic User', async () => {
    const f = await fixtureWithUsers(1);
    const assignment = (await f.controller.claim(f.workers[0]!))!;
    await grantAdministration(
      f,
      [ADMIN.accountId],
      [PERMISSION.syntheticPopulationView]
    );
    const id = assignment.lease.userId;
    const engine = populationEngine(f, ADMIN);
    expect(await engine.read(syntheticPopulationOverview, {})).not.toBe(
      'denied'
    );
    expect(
      await engine.read(syntheticPopulationDirectory, { q: '', cursor: null })
    ).not.toBe('denied');
    expect(await engine.read(syntheticPopulationUser, { id })).toBe('denied');
    expect(await engine.read(syntheticPopulationUserEvents, { id })).toBe(
      'denied'
    );
  });

  test('inspecting does not allow viewing the panel', async () => {
    const f = await fixtureWithUsers(1);
    await grantAdministration(
      f,
      [ADMIN.accountId],
      [PERMISSION.syntheticPopulationInspect]
    );
    const engine = populationEngine(f, ADMIN);
    expect(await engine.read(syntheticPopulationOverview, {})).toBe('denied');
    expect(
      await engine.read(syntheticPopulationDirectory, { q: '', cursor: null })
    ).toBe('denied');
  });
});

describe('what the view queries expose', () => {
  test('never sign-in mail, addresses or an inspect-only DOM snapshot', async () => {
    const f = await fixtureWithUsers(1);
    const assignment = (await f.controller.claim(f.workers[0]!))!;
    await new SignInInbox(f.db, f.ports).deliver({
      email: assignment.email,
      link: LINK,
      expiresAt: f.clock.now() + 600_000,
    });
    await grantAdministration(
      f,
      [ADMIN.accountId],
      [PERMISSION.syntheticPopulationView]
    );
    const engine = populationEngine(f, ADMIN);
    const text = JSON.stringify([
      await engine.read(syntheticPopulationOverview, {}),
      await engine.read(syntheticPopulationDirectory, { q: '', cursor: null }),
    ]);
    expect(text).not.toContain(LINK);
    expect(text).not.toContain(assignment.email);
    expect(text).not.toContain('"inspection"');
  });

  test('the overview counts the online population and each worker load', async () => {
    const f = await fixtureWithUsers(3);
    await f.controller.claim(f.workers[0]!);
    await f.controller.claim(f.workers[0]!);
    await f.controller.claim(f.workers[1]!);
    await grantAdministration(f, [ADMIN.accountId]);
    const overview = await populationEngine(f, ADMIN).read(
      syntheticPopulationOverview,
      {}
    );
    if (overview === 'denied') throw new Error('denied');
    expect(overview.online).toBe(3);
    expect(overview.config.desired).toBe(3);
    expect(overview.observedAtMs).toBe(f.clock.now());
    expect(overview.workers.map((worker) => worker.id).sort()).toEqual(
      [...f.workers].sort()
    );
    expect(overview.workerAssignments).toContainEqual({
      worker_id: f.workers[0]!,
      count: 2,
    });
  });

  test('directory pages are bounded, ordered and follow the cursor', async () => {
    const total = POPULATION_DIRECTORY_PAGE_SIZE + 5;
    const f = await fixtureWithUsers(total);
    for (let index = 0; index < total; index += 1) {
      const at = new Date(f.clock.now()).toISOString();
      await f.db.run(sql`INSERT INTO population_users
        (id, created_at, updated_at, username, region, activity, generation, paused)
        VALUES (${`user-${String(index).padStart(3, '0')}`}, ${at}, ${at}, ${`name_${String(index)}`}, ${'Berlin, DE'}, ${'offline'}, ${1}, ${false})`);
    }
    await grantAdministration(f, [ADMIN.accountId]);
    const engine = populationEngine(f, ADMIN);
    const first = await engine.read(syntheticPopulationDirectory, {
      q: '',
      cursor: null,
    });
    if (first === 'denied') throw new Error('denied');
    expect(first.users).toHaveLength(POPULATION_DIRECTORY_PAGE_SIZE);
    expect(first.nextCursor).toBe(first.users.at(-1)!.id);
    const second = await engine.read(syntheticPopulationDirectory, {
      q: '',
      cursor: first.nextCursor,
    });
    if (second === 'denied') throw new Error('denied');
    expect(second.users).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    const found = await engine.read(syntheticPopulationDirectory, {
      q: 'NAME_7',
      cursor: null,
    });
    if (found === 'denied') throw new Error('denied');
    expect(found.users.map((user) => user.username)).toEqual(['name_7']);
  });
});

describe('inspection of one Synthetic User', () => {
  test('an unknown user reads as absent, a known one carries its detail', async () => {
    const f = await fixtureWithUsers(1);
    const assignment = (await f.controller.claim(f.workers[0]!))!;
    await grantAdministration(f, [ADMIN.accountId]);
    const engine = populationEngine(f, ADMIN);
    expect(
      await engine.read(syntheticPopulationUser, { id: 'nobody' })
    ).toEqual({ user: null });
    const known = await engine.read(syntheticPopulationUser, {
      id: assignment.lease.userId,
    });
    if (known === 'denied') throw new Error('denied');
    expect(known.user).toMatchObject({
      id: assignment.lease.userId,
      inspection: null,
    });
  });

  test('a capture is shown only for the generation it was taken in', async () => {
    const f = await fixtureWithUsers(1);
    const assignment = (await f.controller.claim(f.workers[0]!))!;
    const id = assignment.lease.userId;
    const capture = (generation: number) =>
      JSON.stringify({
        capturedAtMs: 1,
        generation,
        route: '/',
        html: '<html></html>',
        state: 'idle',
        transitions: [],
        controls: [],
        actions: [],
      });
    await grantAdministration(f, [ADMIN.accountId]);
    const engine = populationEngine(f, ADMIN);
    await f.db.run(
      sql`UPDATE population_users SET inspection = ${capture(assignment.lease.generation + 1)} WHERE id = ${id}`
    );
    const stale = await engine.read(syntheticPopulationUser, { id });
    if (stale === 'denied') throw new Error('denied');
    expect(stale.user?.inspection).toBeNull();
    await f.db.run(
      sql`UPDATE population_users SET inspection = ${capture(assignment.lease.generation)} WHERE id = ${id}`
    );
    const current = await engine.read(syntheticPopulationUser, { id });
    if (current === 'denied') throw new Error('denied');
    expect(current.user?.inspection?.html).toBe('<html></html>');
  });

  test('a user timeline keeps replay inputs out and bounds each context', async () => {
    const f = await fixtureWithUsers(1);
    const assignment = (await f.controller.claim(f.workers[0]!))!;
    const id = assignment.lease.userId;
    const repository = new SyntheticPopulationRepository(f.db, f.ports);
    await repository.event({
      userId: id,
      name: 'DecisionSelected',
      context: { replay: 'x'.repeat(50_000), activity: 'browsing' },
    });
    await repository.event({
      userId: id,
      name: 'Large',
      context: { text: 'y'.repeat(50_000) },
    });
    await grantAdministration(f, [ADMIN.accountId]);
    const result = await populationEngine(f, ADMIN).read(
      syntheticPopulationUserEvents,
      { id }
    );
    if (result === 'denied') throw new Error('denied');
    const decision = result.events.find(
      (event) => event.event === 'DecisionSelected'
    );
    expect(decision?.context).toEqual({ activity: 'browsing' });
    const large = result.events.find((event) => event.event === 'Large');
    expect(large?.context).toMatchObject({ truncated: true });
    expect(JSON.stringify(large?.context).length).toBeLessThan(
      POPULATION_EVENT_CONTEXT_LIMIT + 100
    );
  });
});
