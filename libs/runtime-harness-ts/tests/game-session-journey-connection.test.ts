import { expect, test } from 'bun:test';
import {
  prepareGameSession,
  startGameSession,
  startGameSessionAgainstBot,
} from '@libs/runtime-harness-ts/game-session-journey';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

/**
 * Each journey's first choice for the room: preparing opens the set-up,
 * starting against a bot is the one press that creates and starts.
 */
const JOURNEYS = [
  [prepareGameSession, 'game-session-create'],
  [startGameSessionAgainstBot, 'game-session-start'],
] as const;

/**
 * The menu is usable before the fresh space's socket finishes syncing:
 * `first`, the choice that opens a game in the fresh room, is refused until
 * it has.
 */
function connectingDevice(
  available = true,
  first = 'game-session-create'
): {
  ui: Driver;
  taps: string[];
} {
  let connected = false;
  const taps: string[] = [];
  const unused = (): never => {
    throw new Error('unused gesture');
  };
  const ui: Driver = {
    kind: 'script',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id: string): DriverNode => ({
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
      isVisible: unused,
      text: unused,
      tap: async () => {
        taps.push(id);
        if (!connected && id === first) throw new Error('connection needed');
      },
      expect: {
        visible: async () => {},
        hidden: async () => {
          if (id !== 'game-session-connection-needed')
            throw new Error(`unexpected wait: ${id}`);
          if (!available) throw new Error('room did not connect');
          connected = true;
        },
        text: async () => {},
      },
    }),
  };
  return { ui, taps };
}

// regression: game-session-journey-before-room-connected
test.each(JOURNEYS)(
  '%p waits for a fresh room before sending its first choice',
  async (journey, choice) => {
    const { ui, taps } = connectingDevice(true, choice);
    await journey(ui);
    expect(taps.includes(choice)).toBe(true);
  }
);

test.each(JOURNEYS)(
  '%p fails without sending a choice when the room never connects',
  async (journey, choice) => {
    const { ui, taps } = connectingDevice(false, choice);
    await expect(journey(ui)).rejects.toThrow('room did not connect');
    expect(taps).not.toContain(choice);
  }
);

test('the offline start gesture still attempts the choice while disconnected', async () => {
  const { ui, taps } = connectingDevice(false);
  await startGameSession(ui);
  expect(taps).toEqual(['game-session-start']);
});

// regression: health-offline-existing-room-socket
test('the offline start waits for the room to observe the network cut', async () => {
  const { ui, taps } = connectingDevice(false);
  let disconnect = () => {};
  const disconnected = new Promise<void>((resolve) => {
    disconnect = resolve;
  });
  const get = ui.get.bind(ui);
  const delayed: Driver = {
    ...ui,
    get: (id) => {
      const node = get(id);
      return id === 'game-session-connection-needed'
        ? { ...node, expect: { ...node.expect, visible: () => disconnected } }
        : node;
    },
  };
  const starting = startGameSession(delayed);
  await Promise.resolve();
  expect(taps).toEqual([]);
  disconnect();
  await starting;
  expect(taps).toEqual(['game-session-start']);
});
