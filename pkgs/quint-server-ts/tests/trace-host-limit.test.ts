import { expect, test } from 'bun:test';
import type { Obligation } from '@pkgs/conformance-shared-ts/evidence';
import { decide } from '@pkgs/quint-server-ts/model-evidence';
import { replayTrace } from '@pkgs/quint-shared-ts/replay';
import { TraceHostLimit } from '@pkgs/quint-shared-ts/trace-host-limit';

const LIMIT = Symbol('host limit');

function limitError(reason: string): Error {
  return Object.assign(new Error(`host limit: ${reason}`), { [LIMIT]: true });
}

function replayLimited() {
  return replayTrace({
    ctx: {
      packageName: '@pkgs/quint',
      specUri: 'investigation.qnt',
      model: 'investigation',
      trace: 9,
      seed: '0x67932',
      testId: 'investigation.trace-9',
      title: 'investigation · trace 9',
    },
    trace: {
      vars: ['days'],
      states: [
        { action: 'init', picks: {}, vars: { days: 0 } },
        { action: 'wait', picks: {}, vars: { days: 1 } },
        { action: 'wait', picks: {}, vars: { days: 2 } },
      ],
    },
    world: {
      create: async () => ({}),
      dispose: async () => {},
      hostLimit: (cause) =>
        cause instanceof Error && LIMIT in cause ? cause.message : null,
    },
    binding: {
      model: 'investigation',
      actions: {
        init: async () => {},
        wait: () => {
          throw limitError('this host cannot let days pass on a wall clock');
        },
      },
      observe: async () => ({ days: 0 }),
    },
  });
}

// regression: quint-replay-host-limit-fails-trace
test('a trace the host cannot take ends at the host limit and records no verdict', async () => {
  const replay = replayLimited();
  await expect(replay).rejects.toBeInstanceOf(TraceHostLimit);
  await replay.catch((limit: TraceHostLimit) => {
    expect(limit.step).toBe(1);
    expect(limit.reason).toBe(
      'host limit: this host cannot let days pass on a wall clock'
    );
  });

  const recorded: Obligation[] = [];
  await decide({
    record: (o) => void recorded.push(o),
    id: 'trace:9',
    layer: 'implementation',
    body: async () => {
      await replayLimited();
      return 'the product agreed with the model at every step';
    },
  });
  expect(recorded).toEqual([]);
});

test('a product failure is still a failed trace when the world knows host limits', async () => {
  await expect(
    replayTrace({
      ctx: {
        packageName: '@pkgs/quint',
        specUri: 'door.qnt',
        model: 'door',
        trace: 1,
        seed: '0x2a',
        testId: 'door.trace-1',
        title: 'door · trace 1',
      },
      trace: {
        vars: ['state'],
        states: [{ action: 'init', picks: {}, vars: { state: 'open' } }],
      },
      world: {
        create: async () => ({}),
        dispose: async () => {},
        hostLimit: () => null,
      },
      binding: {
        model: 'door',
        actions: { init: async () => {} },
        observe: async () => ({ state: 'closed' }),
      },
    })
  ).rejects.toThrow('the product is not in the state the model reached');
});
