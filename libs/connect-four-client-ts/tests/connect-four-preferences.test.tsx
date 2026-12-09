import { describe, expect, test } from 'bun:test';
import { ConnectFourBoard } from '@libs/connect-four-client-ts/connect-four-board';
import { connectFourGameClient } from '@libs/connect-four-client-ts/connect-four-game-client';
import {
  animateDrops,
  confirmDrop,
  connectFourSettings,
  markLastDisc,
} from '@libs/connect-four-client-ts/connect-four-preferences';
import {
  encodeConnectFour,
  replayConnectFour,
} from '@libs/connect-four-shared-ts/connect-four';
import { assertGameSettings } from '@libs/game-menu-client-ts/game-settings';
import { createSignal, flush } from 'solid-js';
import type { SavedPreferences } from '../src/connect-four-device.example';
import { renderOnDevice, settled } from './render';

const MID_GAME = encodeConnectFour(replayConnectFour([3, 3, 2]));
const ROOMIER = encodeConnectFour(replayConnectFour([3, 3, 2, 4]));

function board(
  saved: SavedPreferences,
  options: { position?: string; interactive?: boolean } = {}
) {
  const drops: number[] = [];
  const [position, setPosition] = createSignal(options.position ?? MID_GAME);
  const view = renderOnDevice(saved, () => (
    <ConnectFourBoard
      position={position()}
      interactive={options.interactive ?? true}
      testId="board"
      onDrop={(column) => drops.push(column)}
    />
  ));
  return { ...view, drops, setPosition };
}

function click(element: HTMLElement): void {
  element.click();
}

function column(view: { getByTestId: (id: string) => HTMLElement }, n: number) {
  return view.getByTestId(`board-column-${n}`);
}

function prompt(view: { getByTestId: (id: string) => HTMLElement }) {
  return view.getByTestId('board-prompt').textContent;
}

describe("Connect Four's game client", () => {
  test('is defined with settings the platform accepts', () => {
    expect(() =>
      assertGameSettings('connect-four', connectFourSettings)
    ).not.toThrow();
    expect(connectFourGameClient.id).toBe('connect-four');
    expect(connectFourSettings.rows.map((row) => row.key)).toEqual([
      'gameplay',
      'board',
    ]);
  });

  test('keeps each preference under its own name on the device, with today’s behaviour as default', () => {
    expect(String(confirmDrop.storageKey)).toBe(
      'ui.prefs/game-connect-four-confirm-drop'
    );
    expect(String(markLastDisc.storageKey)).toBe(
      'ui.prefs/game-connect-four-mark-last-disc'
    );
    expect(String(animateDrops.storageKey)).toBe(
      'ui.prefs/game-connect-four-animate-drops'
    );
    expect(
      [confirmDrop, markLastDisc, animateDrops].map((p) => p.default)
    ).toEqual([false, true, true]);
  });
});

describe('confirm before dropping', () => {
  test('is off by default: one selection drops the disc at once', async () => {
    const view = board({});
    await settled();
    click(column(view, 5));
    expect(view.drops).toEqual([4]);
    expect(prompt(view)).toBe('Pick a column to drop your disc');
    view.unmount();
  });

  test('on: the first selection only chooses the column, the second drops', async () => {
    const view = board({ confirmDrop: true });
    await settled();
    expect(prompt(view)).toBe('Pick a column, then select it again to drop');
    click(column(view, 5));
    flush();
    expect(view.drops).toEqual([]);
    expect(view.getByTestId('board').getAttribute('data-preview-cell')).toBe(
      '4'
    );
    expect(column(view, 5).getAttribute('data-previewed')).toBe('true');
    expect(prompt(view)).toBe('Select column 5 again to drop');
    expect(column(view, 5).getAttribute('aria-label')).toBe(
      'Drop in column 5 to confirm, 0 of 6 occupied'
    );
    click(column(view, 5));
    flush();
    expect(view.drops).toEqual([4]);
    view.unmount();
  });

  test('on: choosing another column moves the choice instead of dropping', async () => {
    const view = board({ confirmDrop: true });
    await settled();
    click(column(view, 5));
    flush();
    click(column(view, 2));
    flush();
    expect(view.drops).toEqual([]);
    expect(column(view, 2).getAttribute('data-previewed')).toBe('true');
    expect(column(view, 5).getAttribute('data-previewed')).toBe('false');
    click(column(view, 2));
    flush();
    expect(view.drops).toEqual([1]);
    view.unmount();
  });
});

describe('confirm before dropping, as the position changes', () => {
  test('on: a choice is forgotten once the position moves on', async () => {
    const view = board({ confirmDrop: true });
    await settled();
    click(column(view, 5));
    flush();
    view.setPosition(ROOMIER);
    flush();
    expect(column(view, 5).getAttribute('data-previewed')).toBe('false');
    click(column(view, 5));
    flush();
    expect(view.drops).toEqual([]);
    view.unmount();
  });

  test('on: a board that is not the viewer’s to play takes no choice', async () => {
    const view = board({ confirmDrop: true }, { interactive: false });
    await settled();
    click(column(view, 5));
    flush();
    expect(view.drops).toEqual([]);
    expect(prompt(view)).toBe(' ');
    view.unmount();
  });
});

describe('marking the last disc played', () => {
  test('is on by default and rings the newest disc', async () => {
    const view = board({});
    await settled();
    const last = view.container.querySelectorAll('[data-last="true"]');
    expect(last).toHaveLength(1);
    expect(last[0]?.getAttribute('data-cell')).toBe('2');
    view.unmount();
  });

  test('off: no disc is marked', async () => {
    const view = board({ markLastDisc: false });
    await settled();
    expect(view.container.querySelectorAll('[data-last="true"]')).toHaveLength(
      0
    );
    view.unmount();
  });
});

describe('animating dropping discs', () => {
  test('is on by default: a disc dropped after the board is shown falls into place', async () => {
    const view = board({});
    await settled();
    view.setPosition(ROOMIER);
    flush();
    expect(
      view.container.querySelectorAll('[data-arrived][data-last="true"]')
    ).toHaveLength(1);
    view.unmount();
  });

  test('off: the disc appears in place with nothing to animate', async () => {
    const view = board({ animateDrops: false });
    await settled();
    view.setPosition(ROOMIER);
    flush();
    expect(view.container.querySelectorAll('[data-arrived]')).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-last="true"]')).toHaveLength(
      1
    );
    view.unmount();
  });
});
