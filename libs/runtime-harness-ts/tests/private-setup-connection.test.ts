import { expect, test } from 'bun:test';
import { BATTLESHIP_PLAYABLE } from '@libs/battleship-harness-ts/battleship-playable';
import { readyKnownSetups } from '@libs/runtime-harness-ts/game-journey';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { journeyDiagnosticDriver } from './journey-diagnostic-driver';

function setupAttribute(
  id: string,
  name: string,
  selected: string,
  side: 'white' | 'black'
): string | null {
  if (name === 'data-bow') return null;
  if (name === 'data-orientation') return id === selected ? 'h' : null;
  return id === 'multiplayer-seat-near' && name === 'data-side' ? side : 'h';
}

function reconnectingSetup(side: 'white' | 'black') {
  let online = false;
  let selected = '';
  let chosen = false;
  const events: string[] = [];
  const base = journeyDiagnosticDriver({
    html: null,
    visible: [],
    captions: {},
    texts: {},
  }).ui;
  const ui: Driver = {
    ...base,
    get: (id) => {
      const node = base.get(id);
      return {
        ...node,
        isVisible: async () => false,
        wait: async () => {},
        attribute: async (name) => setupAttribute(id, name, selected, side),
        tap: async () => {
          if (!online) throw new Error(`node ${id} tap: waiting for visible`);
          events.push(id);
          if (id.includes('-ship-')) selected = id;
          else if (id === 'multiplayer-setup-choose') chosen = true;
        },
        expect: {
          ...node.expect,
          hidden: async () => {
            if (id === 'multiplayer-offline') {
              events.push('connected');
              online = true;
            } else if (
              id === 'multiplayer-setup-choose' ||
              id === 'multiplayer-setup-status'
            )
              expect(chosen).toBe(true);
          },
        },
      };
    },
  };
  return { ui, events };
}

// regression: battleship-setup-seat-readiness-timeout
// regression: battleship-journey-setup-before-reconnection
test('both people reconnect before arranging the private setup', async () => {
  const host = reconnectingSetup('white');
  const peer = reconnectingSetup('black');
  expect(
    await readyKnownSetups(
      {
        act: async (_name, gestures) => gestures(host.ui),
        actAsGuest: async (_name, gestures) => gestures(peer.ui),
      },
      BATTLESHIP_PLAYABLE
    )
  ).toBe(true);
  for (const device of [host, peer]) {
    expect(device.events[0]).toBe('connected');
    expect(device.events).toContain('multiplayer-setup-ship-carrier');
    expect(device.events.at(-1)).toBe('multiplayer-setup-choose');
  }
});
