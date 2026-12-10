import { expect, test } from 'bun:test';
import {
  BattleshipBoard,
  LOCK_ON_MS,
} from '@libs/battleship-client-ts/battleship-board';
import { battleshipGameClient } from '@libs/battleship-client-ts/battleship-game-client';
import {
  aimingGuides,
  coordinates,
  shotAnimation,
} from '@libs/battleship-client-ts/battleship-preferences';
import { battleshipSettings } from '@libs/battleship-client-ts/battleship-settings';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import { assertGameSettings } from '@libs/game-menu-client-ts/game-settings';
import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { byTestId, renderBoard } from './render';

const FLEET =
  'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h';
const VALUE = asKeyword('ui.prefs/value');

function kvWith(entries: readonly (readonly [string, boolean])[]): Kv {
  const saved = new Map<Keyword, KvRecord>(
    entries.map(([name, value]) => [
      asKeyword(`ui.prefs/game-battleship-${name}`),
      { [VALUE]: value },
    ])
  );
  const kv: Kv = {
    get: (key: Keyword) => Promise.resolve(saved.get(key) ?? null),
    put: (key: Keyword, value: KvRecord) => {
      saved.set(key, value);
      return Promise.resolve();
    },
    zap: (key: Keyword) => {
      saved.delete(key);
      return Promise.resolve();
    },
    tx: (fn) => fn(kv),
  };
  return kv;
}

async function settled(): Promise<void> {
  for (let turn = 0; turn < 4; turn += 1) await Promise.resolve();
  flush();
}

async function playOn(
  entries: readonly (readonly [string, boolean])[],
  actions: string[] = [],
  position: () => string = () => encodeBattleshipPosition([])
) {
  const view = renderBoard(() => (
    <KvProvider value={kvWith(entries)}>
      <BattleshipBoard
        position={position()}
        orientation="white"
        interactive
        sound={false}
        syncKey={0}
        setup={FLEET}
        hand={null}
        committed={[]}
        commitment={null}
        testId="pref"
        onAction={(cell) => actions.push(cell)}
      />
    </KvProvider>
  ));
  await settled();
  return view;
}

test('the client declares its settings and keeps them valid', () => {
  expect(battleshipGameClient.id).toBe('battleship');
  expect(() =>
    assertGameSettings('battleship', battleshipSettings)
  ).not.toThrow();
  expect(battleshipSettings.rows.map((row) => row.key)).toEqual([
    'aiming',
    'board',
  ]);
  const preferences = battleshipSettings.rows.flatMap((row) =>
    row.opens.kind === 'preferences' ? row.opens.preferences : []
  );
  expect(preferences.map((preference) => preference.name).sort()).toEqual([
    'aiming-guides',
    'coordinates',
    'shot-animation',
  ]);
});

test('every preference keeps today’s behaviour until a player changes it', () => {
  for (const preference of [aimingGuides, coordinates, shotAnimation])
    expect(preference.default).toBe(true);
});

// regression: battleship-tap-locks-on-then-fires
test('a tap locks on to the cell, then the shot fires on its own', async () => {
  const actions: string[] = [];
  const view = await playOn([], actions);
  expect(document.querySelector('[data-testid="pref-fire"]')).toBeNull();
  expect(document.querySelector('[data-testid="pref-cancel-aim"]')).toBeNull();
  expect(byTestId('pref-hint').textContent).toContain('Tap a cell to fire');
  fireEvent.click(byTestId('pref-target-e5'));
  flush();
  expect(actions).toEqual([]);
  expect(byTestId('pref-lock-on').textContent).toContain('Locking on E5');
  expect(byTestId('pref-target-e5').getAttribute('data-emphasis')).toBe(
    'preview'
  );
  view.clock.advance(LOCK_ON_MS - 1);
  expect(actions).toEqual([]);
  view.clock.advance(1);
  flush();
  expect(actions).toEqual(['e5']);
  expect(byTestId('pref-firing').textContent).toContain('Firing at E5');
  fireEvent.click(byTestId('pref-target-f5'));
  view.clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['e5']);
});

test('tapping the locked cell again before it fires cancels the shot', async () => {
  const actions: string[] = [];
  const view = await playOn([], actions);
  fireEvent.click(byTestId('pref-target-e5'));
  view.clock.advance(LOCK_ON_MS / 2);
  fireEvent.click(byTestId('pref-target-e5'));
  flush();
  view.clock.advance(LOCK_ON_MS * 2);
  flush();
  expect(actions).toEqual([]);
  expect(byTestId('pref-hint').textContent).toContain('Tap a cell to fire');
  expect(byTestId('pref-target-e5').getAttribute('data-emphasis')).not.toBe(
    'preview'
  );
});

test('tapping another cell moves the lock there and starts it over', async () => {
  const actions: string[] = [];
  const view = await playOn([], actions);
  fireEvent.click(byTestId('pref-target-e5'));
  view.clock.advance(LOCK_ON_MS - 100);
  fireEvent.click(byTestId('pref-target-f6'));
  flush();
  view.clock.advance(LOCK_ON_MS - 1);
  expect(actions).toEqual([]);
  expect(byTestId('pref-lock-on').textContent).toContain('Locking on F6');
  view.clock.advance(1);
  expect(actions).toEqual(['f6']);
});

test('the board offers no music control of its own', async () => {
  await playOn([]);
  expect(
    document.querySelector('[data-testid="pref-music-toggle"]')
  ).toBeNull();
});

test('coordinates show on both boards, and turning them off hides every label', async () => {
  const shown = await playOn([]);
  expect(
    byTestId('pref-target-grid').querySelectorAll('[data-corner]').length
  ).toBeGreaterThan(0);
  shown.unmount();
  await playOn([['coordinates', false]]);
  expect(
    byTestId('pref-target-grid').querySelectorAll('[data-corner]')
  ).toHaveLength(0);
  fireEvent.click(byTestId('pref-view-own'));
  expect(
    byTestId('pref-own-grid').querySelectorAll('[data-corner]')
  ).toHaveLength(0);
});

test('aiming guides mark the row and column of the aimed cell until turned off', async () => {
  const on = await playOn([]);
  fireEvent.click(byTestId('pref-target-e5'));
  expect(
    byTestId('pref-target-grid').querySelectorAll('[data-crosshair="true"]')
      .length
  ).toBeGreaterThan(0);
  on.unmount();
  await playOn([['aiming-guides', false]]);
  fireEvent.click(byTestId('pref-target-e5'));
  expect(
    byTestId('pref-target-grid').querySelectorAll('[data-crosshair="true"]')
  ).toHaveLength(0);
  expect(byTestId('pref-target-e5').getAttribute('data-emphasis')).toBe(
    'preview'
  );
});

async function shotLands(entries: readonly (readonly [string, boolean])[]) {
  const [position, setPosition] = createSignal(encodeBattleshipPosition([]));
  await playOn(entries, [], position);
  setPosition(encodeBattleshipPosition(['e5:miss']));
  flush();
  return document.querySelectorAll('[data-shot-arrived]').length;
}

test('a landing shot animates by default and not when shot animation is off', async () => {
  expect(await shotLands([])).toBeGreaterThan(0);
  document.body.innerHTML = '';
  expect(await shotLands([['shot-animation', false]])).toBe(0);
});
