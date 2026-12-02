import { expect, test } from 'bun:test';
import { setOriginAvailability } from '@libs/app-root-client-ts/origin-availability-for-env';
import {
  healActorConnection,
  healAllConnections,
} from '@libs/harness-ts/actions';
import { harnessClientServerFetch } from '@libs/harness-ts/client-server-fetch';
import { harnessPartitionedError } from '@libs/harness-ts/net';
import { HARNESS_PRIMARY_SERVER_ID } from '@libs/harness-ts/server-nodes';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';

async function flush(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) await Promise.resolve();
}

type Clock = ReturnType<typeof createHarnessClock>['clock'];

function offlineBoot(
  clock: Clock,
  timers: ReturnType<typeof createHarnessClock>['timers']
) {
  let reachable = false;
  const server = harnessClientServerFetch({
    serverUrl: 'https://api.test',
    clock,
    timers,
    fetch: async () => {
      if (!reachable)
        throw harnessPartitionedError('charlie', HARNESS_PRIMARY_SERVER_ID);
      return Response.json({ status: 'ok' });
    },
  });
  const env = {};
  setOriginAvailability(env, server.availability);
  const fabricHeals: (string | undefined)[][] = [];
  const s = {
    actors: new Map([['charlie', {}]]),
    harness: {
      client: async () => env,
      heal: (...ids: (string | undefined)[]) => fabricHeals.push(ids),
    },
    session: {
      network: {
        heal: (serverId: string, actor: string) => {
          expect([serverId, actor]).toEqual([
            HARNESS_PRIMARY_SERVER_ID,
            'charlie',
          ]);
          reachable = true;
        },
        healAll: () => {
          reachable = true;
        },
      },
    },
  };
  return { server, fabricHeals, s };
}

async function backOffUntilProbeDue(clock: Clock): Promise<void> {
  await flush();
  for (const delay of [1_000, 2_000, 4_000, 8_000, 16_000]) {
    clock.advance(delay);
    await flush();
  }
  expect(present(clock.nextDueAt(), 'clock.nextDueAt()') - clock.now()).toBe(
    30_000
  );
}

async function reconnect(
  scope: 'one' | 'all',
  s: ReturnType<typeof offlineBoot>['s']
): Promise<void> {
  if (scope === 'one') await healActorConnection(s, 'charlie');
  else await healAllConnections(s);
}

// regression: harness-reconnect-origin-health
// regression: harness-reconnect-stale-fabric-fixture
test.each(['one', 'all'] as const)(
  'reconnecting %s wakes an offline boot before its backed-off probe',
  async (scope) => {
    const { clock, timers } = createHarnessClock({ startMs: 12_400 });
    const { server, fabricHeals, s } = offlineBoot(clock, timers);
    server.availability.start();
    try {
      await backOffUntilProbeDue(clock);
      let resumed = false;
      const recovery = server.availability.waitUntilAvailable().then(() => {
        resumed = true;
      });
      await reconnect(scope, s);
      expect(fabricHeals).toEqual(
        scope === 'one' ? [[HARNESS_PRIMARY_SERVER_ID, 'charlie']] : [[]]
      );
      expect(server.availability.getSnapshot().phase).toBe('available');
      await recovery;
      expect(resumed).toBe(true);
    } finally {
      server.availability.stop();
    }
    expect(clock.nextDueAt()).toBeNull();
  }
);
