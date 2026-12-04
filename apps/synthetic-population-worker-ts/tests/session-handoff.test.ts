import { expect, test } from 'bun:test';
import type { ManagedSession } from '@apps/synthetic-population-worker-ts/managed-session';
import { checkpointSchema } from '@libs/synthetic-population-shared-ts/config';
import { present } from '../src/present';
import { runtimeBackend } from './runtime-backend';
import {
  awaitRuntimeUsers,
  runtimeHeartbeat,
  runtimeSession,
} from './runtime-session';

type Backend = Awaited<ReturnType<typeof runtimeBackend>>;
type Users = Awaited<ReturnType<Backend['repository']['users']>>;
type Realm = Awaited<ReturnType<typeof runtimeSession>>;

async function openRealms(
  backend: Backend,
  workerId: string,
  version: string,
  sessions: ManagedSession[]
): Promise<Realm[]> {
  return Promise.all(
    [0, 1].map(async () => {
      const realm = await runtimeSession(backend, workerId, version);
      sessions.push(realm.session);
      await realm.authenticated;
      return realm;
    })
  );
}

async function awaitMatchesInProgress(backend: Backend): Promise<Users> {
  return awaitRuntimeUsers(
    backend,
    async (users) => {
      if (
        !users.every(
          (user) =>
            user.activity === 'playing' &&
            checkpointSchema.parse(user.checkpoint).matchId !== null
        )
      )
        return false;
      // regression: synthetic-population-handoff-observes-recent-telemetry
      const moves = await backend.acceptedGameMoves();
      return users.every((user) =>
        moves.some(
          (move) =>
            move.owner_id === user.account_id &&
            move.game_id === checkpointSchema.parse(user.checkpoint).matchId
        )
      );
    },
    45_000
  );
}

function matchesOf(playing: Users) {
  return new Map(
    playing.map((user) => [
      user.id,
      {
        account: user.account_id,
        match: checkpointSchema.parse(user.checkpoint).matchId,
      },
    ])
  );
}

async function abortFirstRealms(backend: Backend, first: Realm[]) {
  for (const realm of first) realm.stopRenewing();
  present(first[0], 'first[0]').session.abort();
  backend.advanceServerTime(
    present(first[0], 'first[0]').assignment.config.leaseMs + 1
  );
  expect(await present(first[1], 'first[1]').session.renew(false)).toBe(false);
}

async function replaceCheckpointSchemas(
  backend: Backend,
  playing: Users,
  schemaVersion: number
): Promise<void> {
  if (schemaVersion === 1) return;
  for (const user of playing)
    await backend.replaceStoredCheckpoint(user.id, {
      ...user.checkpoint,
      schemaVersion,
    });
}

async function awaitRecovered(backend: Backend): Promise<Users> {
  return awaitRuntimeUsers(
    backend,
    async (users) => {
      if (
        !users.every(
          (user) =>
            user.activity === 'playing' &&
            user.application_version === 'release-two'
        )
      )
        return false;
      const timelines = await Promise.all(
        users.map((user) => backend.repository.events(user.id))
      );
      return timelines.every((events) =>
        events.some(
          (event) => event.generation === 2 && event.event === 'MoveSubmitted'
        )
      );
    },
    45_000
  );
}

function expectRecovered(
  recovered: Users,
  matches: ReturnType<typeof matchesOf>,
  nextWorker: string
): void {
  expect(recovered).toHaveLength(2);
  for (const user of recovered) {
    const expected = present(matches.get(user.id), 'matches.get(user.id)');
    expect(user.account_id).toBe(expected.account);
    expect(checkpointSchema.parse(user.checkpoint).matchId).toBe(
      expected.match
    );
    expect(user.generation).toBe(2);
    expect(user.worker_id).toBe(nextWorker);
    expect(user.last_error).toBeNull();
  }
}

test.each([1, 99])(
  'replacement realms resume authoritative matches and fence expired owners with snapshot version %i',
  async (schemaVersion) => {
    // regression: synthetic-population-recovery-waits-outside-game
    // regression: synthetic-native-pair-different-games
    // regression: synthetic-population-native-fixture-expiry
    // regression: synthetic-native-realms-incompatible-game-pools
    const backend = await runtimeBackend(2);
    const sessions: ManagedSession[] = [];
    try {
      const firstWorker = backend.wall.createId();
      await runtimeHeartbeat(backend, firstWorker, 'release-one');
      const first = await openRealms(
        backend,
        firstWorker,
        'release-one',
        sessions
      );
      const playing = await awaitMatchesInProgress(backend);
      const matches = matchesOf(playing);
      await abortFirstRealms(backend, first);
      await replaceCheckpointSchemas(backend, playing, schemaVersion);
      const nextWorker = backend.wall.createId();
      await runtimeHeartbeat(backend, nextWorker, 'release-two');
      const replacements = await openRealms(
        backend,
        nextWorker,
        'release-two',
        sessions
      );
      const recovered = await awaitRecovered(backend);
      expectRecovered(recovered, matches, nextWorker);
      for (const realm of replacements)
        expect(realm.assignment.registered).toBe(true);
    } finally {
      for (const session of sessions) session.abort();
      await backend.close();
    }
  },
  150_000
);
