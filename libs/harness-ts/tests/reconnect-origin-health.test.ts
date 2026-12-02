import { expect, test } from 'bun:test';
import { setOriginAvailability } from '@libs/app-root-client-ts/origin-availability-for-env';
import {
  restoreActorConnection,
  restoreNetwork,
} from '@libs/harness-ts/actions';
import { harnessClientServerFetch } from '@libs/harness-ts/client-server-fetch';
import { harnessPartitionedError } from '@libs/harness-ts/net';
import { HARNESS_PRIMARY_SERVER_ID } from '@libs/harness-ts/server-nodes';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Capability } from '@pkgs/harness-root-shared-ts/runtime-types';
import { virtualScheduler } from './provider-harness-fixture';
import { unwired, unwiredDriver } from './unwired-driver';

type RestoreHarness = Parameters<typeof restoreNetwork.act>[0];

async function flush(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) await Promise.resolve();
}

// An offline boot whose origin probes fail until the fabric heals.
function offlineBoot() {
  const { clock, timers } = createHarnessClock({ startMs: 12_400 });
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
  const env: object = {};
  setOriginAvailability(env, server.availability);
  const fabricHeals: string[][] = [];
  const s: RestoreHarness = {
    actors: new Map([
      ['charlie', { id: 'charlie', ui: unwiredDriver(), currentPath: unwired }],
    ]),
    runtime: { launchActor: unwired },
    harness: {
      client: async () => env,
      heal: (...ids: string[]) => fabricHeals.push(ids),
    },
    session: {
      caps: new Set<Capability>(['partition']),
      ports: {
        timers,
        ui: { kind: 'bun-webview', webOrigin: 'https://app.test' },
      },
      scheduler: virtualScheduler(),
      advanceTime: () => Promise.resolve(),
      waitForIdle: () => Promise.resolve(),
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
        partitions: () => [],
      },
    },
  };
  return { clock, server, s, fabricHeals };
}

// regression: harness-reconnect-origin-health
// regression: harness-reconnect-stale-fabric-fixture
test.each(['one', 'all'] as const)(
  'reconnecting %s wakes an offline boot before its backed-off probe',
  async (scope) => {
    const { clock, server, s, fabricHeals } = offlineBoot();
    server.availability.start();
    try {
      await flush();
      for (const delay of [1_000, 2_000, 4_000, 8_000, 16_000]) {
        clock.advance(delay);
        await flush();
      }
      expect(clock.nextDueAt()).toBe(clock.now() + 30_000);
      let resumed = false;
      const recovery = server.availability.waitUntilAvailable().then(() => {
        resumed = true;
      });
      if (scope === 'one')
        await Promise.resolve(restoreActorConnection.act(s, 'charlie'));
      else await Promise.resolve(restoreNetwork.act(s));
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
