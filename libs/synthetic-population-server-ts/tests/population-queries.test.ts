import { describe, expect, test } from 'bun:test';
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
import { required } from './required';
import {
  type PopulationFixture,
  usingPopulation,
} from './synthetic-population-fixture';

function fixtureWithUsers<T>(
  desired: number,
  body: (fixture: PopulationFixture) => Promise<T>
): Promise<T> {
  return usingPopulation(desired, { engine: true }, body);
}

const LINK = 'https://app.example.test/sso-callback?email_link=one';

function workerId(worker: { readonly id: string }): string {
  return worker.id;
}

function usernameOf(user: { readonly username: string }): string {
  return user.username;
}

function eventNamed(
  name: string
): (event: { readonly event: string }) => boolean {
  return (event) => event.event === name;
}

describe('every Synthetic Population read is a permission-gated query', () => {
  test('a person without the grant is denied each read', () =>
    fixtureWithUsers(1, async (f) => {
      const assignment = await f.claim(f.workers[0]);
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
    }));

  test('viewing the panel does not allow inspecting a Synthetic User', () =>
    fixtureWithUsers(1, async (f) => {
      const assignment = await f.claim(f.workers[0]);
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
    }));

  test('inspecting does not allow viewing the panel', () =>
    fixtureWithUsers(1, async (f) => {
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
    }));
});

describe('what the view queries expose', () => {
  test('never sign-in mail, addresses or an inspect-only DOM snapshot', () =>
    fixtureWithUsers(1, async (f) => {
      const assignment = await f.claim(f.workers[0]);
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
        await engine.read(syntheticPopulationDirectory, {
          q: '',
          cursor: null,
        }),
      ]);
      expect(text).not.toContain(LINK);
      expect(text).not.toContain(assignment.email);
      expect(text).not.toContain('"inspection"');
    }));

  test('the overview counts the online population and each worker load', () =>
    fixtureWithUsers(3, async (f) => {
      await f.claim(f.workers[0]);
      await f.claim(f.workers[0]);
      await f.claim(f.workers[1]);
      await grantAdministration(f, [ADMIN.accountId]);
      const overview = await populationEngine(f, ADMIN).readGranted(
        syntheticPopulationOverview,
        {}
      );
      expect(overview.online).toBe(3);
      expect(overview.config.desired).toBe(3);
      expect(overview.observedAtMs).toBe(f.clock.now());
      expect(overview.workers.map(workerId).sort()).toEqual(
        [...f.workers].sort()
      );
      expect(overview.workerAssignments).toContainEqual({
        worker_id: f.workers[0],
        count: 2,
      });
    }));
});

describe('the directory of Synthetic Users', () => {
  test('directory pages are bounded, ordered and follow the cursor', () =>
    fixtureWithUsers(POPULATION_DIRECTORY_PAGE_SIZE + 5, async (f) => {
      const total = POPULATION_DIRECTORY_PAGE_SIZE + 5;
      for (let index = 0; index < total; index += 1) {
        const at = new Date(f.clock.now()).toISOString();
        await f.db.run(sql`INSERT INTO population_users
        (id, created_at, updated_at, username, region, activity, generation, paused)
        VALUES (${`user-${String(index).padStart(3, '0')}`}, ${at}, ${at}, ${`name_${String(index)}`}, ${'Berlin, DE'}, ${'offline'}, ${1}, ${false})`);
      }
      await grantAdministration(f, [ADMIN.accountId]);
      const engine = populationEngine(f, ADMIN);
      const first = await engine.readGranted(syntheticPopulationDirectory, {
        q: '',
        cursor: null,
      });
      expect(first.users).toHaveLength(POPULATION_DIRECTORY_PAGE_SIZE);
      expect(first.nextCursor).toBe(
        required(first.users.at(-1), 'a last user').id
      );
      const second = await engine.readGranted(syntheticPopulationDirectory, {
        q: '',
        cursor: first.nextCursor,
      });
      expect(second.users).toHaveLength(5);
      expect(second.nextCursor).toBeNull();
      const found = await engine.readGranted(syntheticPopulationDirectory, {
        q: 'NAME_7',
        cursor: null,
      });
      expect(found.users.map(usernameOf)).toEqual(['name_7']);
    }));
});

describe('inspection of one Synthetic User', () => {
  test('an unknown user reads as absent, a known one carries its detail', () =>
    fixtureWithUsers(1, async (f) => {
      const assignment = await f.claim(f.workers[0]);
      await grantAdministration(f, [ADMIN.accountId]);
      const engine = populationEngine(f, ADMIN);
      expect(
        await engine.read(syntheticPopulationUser, { id: 'nobody' })
      ).toEqual({ user: null });
      const known = await engine.readGranted(syntheticPopulationUser, {
        id: assignment.lease.userId,
      });
      expect(known.user).toMatchObject({
        id: assignment.lease.userId,
        inspection: null,
      });
    }));

  test('a capture is shown only for the generation it was taken in', () =>
    fixtureWithUsers(1, async (f) => {
      const assignment = await f.claim(f.workers[0]);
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
      const stale = await engine.readGranted(syntheticPopulationUser, { id });
      expect(stale.user?.inspection).toBeNull();
      await f.db.run(
        sql`UPDATE population_users SET inspection = ${capture(assignment.lease.generation)} WHERE id = ${id}`
      );
      const current = await engine.readGranted(syntheticPopulationUser, { id });
      expect(current.user?.inspection?.html).toBe('<html></html>');
    }));
});

describe('the timeline of one Synthetic User', () => {
  test('a user timeline keeps replay inputs out and bounds each context', () =>
    fixtureWithUsers(1, async (f) => {
      const assignment = await f.claim(f.workers[0]);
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
      const result = await populationEngine(f, ADMIN).readGranted(
        syntheticPopulationUserEvents,
        { id }
      );
      const decision = result.events.find(eventNamed('DecisionSelected'));
      expect(decision?.context).toEqual({ activity: 'browsing' });
      const large = result.events.find(eventNamed('Large'));
      expect(large?.context).toMatchObject({ truncated: true });
      expect(JSON.stringify(large?.context).length).toBeLessThan(
        POPULATION_EVENT_CONTEXT_LIMIT + 100
      );
    }));
});
