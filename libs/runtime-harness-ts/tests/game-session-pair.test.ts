import { expect, test } from 'bun:test';
import { prepareGameSessionPair } from '@libs/runtime-harness-ts/game-session-pair';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const unused = (): never => {
  throw new Error('unused gesture');
};

type PairState = {
  accepted: boolean;
  readonly ready: Set<string>;
  readonly frame: Promise<void>;
  waiting: () => void;
};

function pairDriver(actor: 'alice' | 'bob', state: PairState): Driver {
  return {
    kind: 'pair-example',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id): DriverNode => ({
      get: unused,
      attribute: unused,
      tapAt: unused,
      drag: unused,
      layout: unused,
      selectFile: async () => {},
      input: unused,
      clear: unused,
      key: unused,
      scroll: unused,
      wait: unused,
      isVisible: async () => true,
      text: async () => 'TotalDonkey649',
      tap: async () => {
        if (id !== 'game-session-ready') return;
        if (actor === 'alice' && !state.accepted)
          throw new Error('choices changed');
        state.ready.add(actor);
      },
      expect: {
        visible: async () => {},
        hidden: async () => {},
        text: async (text) => {
          if (
            actor === 'alice' &&
            id === 'game-session-black-person' &&
            text === 'TotalDonkey649'
          ) {
            state.waiting();
            await state.frame;
            state.accepted = true;
          }
          if (text === "I'm not ready" && !state.ready.has(actor))
            throw new Error('not ready');
        },
      },
    }),
  };
}

function pair() {
  let publish = () => {};
  const frame = new Promise<void>((resolve) => {
    publish = resolve;
  });
  const state: PairState = {
    accepted: false,
    ready: new Set<string>(),
    frame,
    waiting: () => {},
  };
  const observed = new Promise<void>((resolve) => {
    state.waiting = resolve;
  });
  return {
    publish,
    observed,
    ready: state.ready,
    host: {
      act: async (_name: string, run: (ui: Driver) => Promise<void>) =>
        run(pairDriver('alice', state)),
      actAsGuest: async (_name: string, run: (ui: Driver) => Promise<void>) =>
        run(pairDriver('bob', state)),
    },
  };
}

// regression: game-session-pair-before-host-sees-acceptance
test('Alice waits for Bob’s accepted seat before submitting readiness', async () => {
  const f = pair();
  const preparing = prepareGameSessionPair(f.host);
  const outcome = preparing.then(
    () => 'ready',
    () => 'failed'
  );
  expect(await Promise.race([f.observed.then(() => 'waiting'), outcome])).toBe(
    'waiting'
  );
  expect(f.ready.size).toBe(0);
  f.publish();
  await preparing;
  expect([...f.ready]).toEqual(['alice', 'bob']);
});
