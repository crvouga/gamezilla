import { expect, test } from 'bun:test';
import { letTimePass, partition } from '@libs/harness-ts/actions';
import { cutConnection } from '@libs/harness-ts/platform';
import { isHostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { ActionNotEnabled } from '@pkgs/harness-root-shared-ts/probe';
import type { Capability } from '@pkgs/harness-root-shared-ts/runtime-types';

type Applied = { readonly name: string; readonly args: readonly unknown[] };
type ConnectionRun = Parameters<typeof cutConnection>[0]['s'];

function runOn(caps: readonly Capability[], outcome: 'enabled' | 'refused') {
  const applied: Applied[] = [];
  const s: ConnectionRun = {
    apply: async (action, ...args) => {
      applied.push({ name: action.name, args });
      const candidate: unknown = action;
      if (candidate === partition && outcome === 'refused')
        throw new ActionNotEnabled(action.name);
    },
    read: async () => [...caps],
  };
  return { w: { s }, applied };
}

// regression: browser-cut-connection-host-limit
test('a live browser cuts its connection through the app instead of stopping at a host limit', async () => {
  const run = runOn([], 'enabled');
  await cutConnection(run.w, 'alice');
  expect(run.applied).toEqual([{ name: 'partition', args: ['alice'] }]);
});

test('a modelled network partitions the device and refreshes what it sees', async () => {
  const run = runOn(['partition'], 'enabled');
  await cutConnection(run.w, 'alice');
  expect(run.applied.map((call) => call.name)).toEqual([
    'partition',
    'refreshActorConnection',
    'refreshActorQueries',
  ]);
});

test('a host on which partition is not enabled is a host limit', async () => {
  const run = runOn([], 'refused');
  const thrown = await cutConnection(run.w, 'alice').then(
    () => null,
    (error: unknown) => error
  );
  expect(isHostLimit(thrown)).toBe(true);
});

test('letting days pass on the wall clock is a host limit, not a failed sleep', async () => {
  let slept = false;
  const s: Parameters<typeof letTimePass.act>[0] = {
    session: {
      caps: new Set<Capability>(['partition']),
      waitForIdle: () => Promise.resolve(),
      ports: { clock: { now: () => 0 } },
      scheduler: {
        underlying: {
          sleep: () => {
            slept = true;
            return Promise.reject(
              new Error('a wall-clock scheduler cannot sleep through time')
            );
          },
        },
      },
      advanceTime: () => Promise.resolve(),
    },
  };
  const thrown = await Promise.resolve(letTimePass.act(s, 86_400_000)).then(
    () => null,
    (error: unknown) => error
  );
  expect(isHostLimit(thrown)).toBe(true);
  expect(slept).toBe(false);
});
