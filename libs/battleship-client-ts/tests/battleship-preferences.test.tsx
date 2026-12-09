import { expect, test } from 'bun:test';
import { BattleshipBoard } from '@libs/battleship-client-ts/battleship-board';
import { battleshipGameClient } from '@libs/battleship-client-ts/battleship-game-client';
import {
  aimingGuides,
  confirmShot,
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
    'confirm-shot',
    'coordinates',
    'shot-animation',
  ]);
});

test('every preference keeps today’s behaviour until a player changes it', () => {
  for (const preference of [
    confirmShot,
    aimingGuides,
    coordinates,
    shotAnimation,
  ])
    expect(preference.default).toBe(true);
});

test('confirming before firing is on: a tap aims and Fire sends the shot', async () => {
  const actions: string[] = [];
  await playOn([], actions);
  fireEvent.click(byTestId('pref-target-e5'));
  expect(actions).toEqual([]);
  fireEvent.click(byTestId('pref-fire'));
  expect(actions).toEqual(['e5']);
});

test('with confirming off a tap fires at once and no Fire button is offered', async () => {
  const actions: string[] = [];
  await playOn([['confirm-shot', false]], actions);
  expect(document.querySelector('[data-testid="pref-fire"]')).toBeNull();
  expect(byTestId('pref-quick-fire').textContent).toContain(
    'Tap a cell to fire'
  );
  fireEvent.click(byTestId('pref-target-e5'));
  expect(actions).toEqual(['e5']);
  fireEvent.click(byTestId('pref-target-f5'));
  expect(actions).toEqual(['e5']);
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
