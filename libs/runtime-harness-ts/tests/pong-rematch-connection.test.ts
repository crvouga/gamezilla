import { expect, test } from 'bun:test';
import type { JourneyHost } from '@libs/runtime-harness-ts/journey-types';
import { acceptPongRematch } from '@libs/runtime-harness-ts/pong-rematch-journey';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const unused = (): never => {
  throw new Error('Unexpected gesture');
};

type RematchState = { online: boolean; accepted: boolean };

function reconnectingPong(state: RematchState): Driver {
  return {
    kind: 'reconnecting-pong',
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
      selectFile: unused,
      input: unused,
      clear: unused,
      scroll: unused,
      key: unused,
      isVisible: unused,
      text: unused,
      wait: async (waitState) => {
        expect(id).toBe('multiplayer-accept-rematch');
        expect(waitState).toBe('enabled');
        state.online = true;
      },
      tap: async () => {
        if (!state.online) throw new Error('This action needs a connection.');
        expect(id).toBe('multiplayer-accept-rematch');
        state.accepted = true;
      },
      expect: {
        visible: unused,
        text: unused,
        hidden: async () => {
          expect(id).toBe('multiplayer-offline');
        },
      },
    }),
  };
}

function hostOn(ui: Driver): JourneyHost {
  const act: JourneyHost['act'] = async (_name, gestures) => gestures(ui);
  return {
    runId: 'reconnecting-pong',
    browser: null,
    showsPuzzleAnswers: false,
    now: unused,
    elapse: unused,
    open: unused,
    openAndChooseSettings: unused,
    reopenEachScreen: unused,
    openPeer: unused,
    act,
    actAsGuest: act,
    spaceLink: unused,
    openLink: unused,
    openGuest: unused,
    offline: unused,
    online: unused,
    reopen: unused,
    defer: unused,
    settle: unused,
    peerDevice: {
      spaceLink: unused,
      reopen: unused,
      offline: unused,
      online: unused,
      anotherSignedInDevice: unused,
    },
  };
}

test('accepting a rematch waits for the connection before the command', async () => {
  const state: RematchState = { online: false, accepted: false };
  await acceptPongRematch(hostOn(reconnectingPong(state)), 'alice');
  expect(state.accepted).toBe(true);
});
