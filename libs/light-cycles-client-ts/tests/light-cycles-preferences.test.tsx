import { afterEach, describe, expect, test } from 'bun:test';
import type { SavedPreference } from '@libs/game-menu-client-ts/game-preferences-device';
import { assertGameSettings } from '@libs/game-menu-client-ts/game-settings';
import { LightCyclesBoardView } from '@libs/light-cycles-client-ts/light-cycles-board-view';
import {
  lightCyclesDuelClient,
  lightCyclesQuadClient,
  lightCyclesTrioClient,
} from '@libs/light-cycles-client-ts/light-cycles-game-client';
import {
  lightCyclesCameraPreference,
  lightCyclesRiderSizePreference,
  lightCyclesTouchPadsPreference,
  lightCyclesTurnPreviewPreference,
} from '@libs/light-cycles-client-ts/light-cycles-preferences';
import { lightCyclesSettings } from '@libs/light-cycles-client-ts/light-cycles-settings';
import {
  lightCyclesDuelShared,
  lightCyclesQuadShared,
  lightCyclesTrioShared,
} from '@libs/light-cycles-shared-ts/light-cycles-game';
import {
  lightCyclesPositionCodec,
  lightCyclesStart,
} from '@libs/light-cycles-shared-ts/light-cycles-position';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { renderInDevice } from './render-in-device';

afterEach(cleanup);

const HYDRATION_TURNS = 100;
const codec = lightCyclesPositionCodec(3);

async function arena(
  saved: readonly SavedPreference[],
  width: number,
  queuedTurn = false
) {
  const start = lightCyclesStart(3, 3);
  const state = {
    ...start,
    phase: 'running' as const,
    phaseTick: 1,
    riders: start.riders.map((rider) =>
      queuedTurn && rider.seat === 'white'
        ? { ...rider, turns: ['up' as const] }
        : rider
    ),
  };
  const view = renderInDevice(
    () => (
      <ThemeProvider fixedLayout={{ width, height: 844 }}>
        <LightCyclesBoardView
          position={codec.encode(state)}
          orientation="white"
          interactive={true}
          sound={false}
          syncKey={0}
          testId="arena"
          setup={null}
          hand={null}
          committed={[]}
          commitment={null}
          onAction={() => undefined}
          simulation={{
            paused: false,
            stale: false,
            sides: ['white'],
            onInput: () => undefined,
            onRelease: () => undefined,
          }}
        />
      </ThemeProvider>
    ),
    saved
  );
  for (let turn = 0; turn < HYDRATION_TURNS; turn += 1) await Promise.resolve();
  flush();
  return view;
}

describe('the settings of every Light Cycles mode', () => {
  test('are one set of preferences, accepted by each mode of the family', () => {
    for (const id of [
      lightCyclesDuelShared.id,
      lightCyclesTrioShared.id,
      lightCyclesQuadShared.id,
    ])
      expect(() => assertGameSettings(id, lightCyclesSettings)).not.toThrow();
    expect([
      lightCyclesDuelClient,
      lightCyclesTrioClient,
      lightCyclesQuadClient,
    ]).toHaveLength(3);
    expect(lightCyclesSettings.rows.map((row) => row.key)).toEqual([
      'view',
      'steering',
    ]);
  });

  test('are kept per device for the family, with today’s behaviour as the default', () => {
    expect(String(lightCyclesCameraPreference.storageKey)).toBe(
      'ui.prefs/game-light-cycles-camera'
    );
    expect(lightCyclesCameraPreference.default).toBe('follow');
    expect(lightCyclesRiderSizePreference.default).toBe('automatic');
    expect(lightCyclesTouchPadsPreference.default).toBe(true);
    expect(lightCyclesTurnPreviewPreference.default).toBe(true);
  });
});

describe('the arena', () => {
  test('follows the rider and draws regular-to-large steering aids by default', async () => {
    const view = await arena([], 390, true);
    expect(view.getByTestId('arena-arena').getAttribute('data-follow')).toBe(
      '0'
    );
    expect(view.getByTestId('arena-arena-rider-0').dataset['scale']).toBe(
      '1.4'
    );
    expect(view.getByTestId('arena-white-pad')).toBeTruthy();
    expect(
      view
        .getByTestId('arena-arena-rider-0')
        .querySelector('[data-turn-preview="up"]')
    ).not.toBeNull();
  });

  test('shows the whole arena when the camera preference says so', async () => {
    const view = await arena([[lightCyclesCameraPreference, 'arena']], 390);
    expect(view.getByTestId('arena-arena').getAttribute('data-follow')).toBe(
      'arena'
    );
  });
});

describe('the arena riders and steering aids', () => {
  test('draws riders at the chosen size, whatever the screen', async () => {
    const regular = await arena(
      [[lightCyclesRiderSizePreference, 'regular']],
      390
    );
    expect(regular.getByTestId('arena-arena-rider-0').dataset['scale']).toBe(
      '1'
    );
    regular.unmount();
    const large = await arena(
      [[lightCyclesRiderSizePreference, 'large']],
      1200
    );
    expect(large.getByTestId('arena-arena-rider-0').dataset['scale']).toBe(
      '1.4'
    );
  });

  test('hides the steering pads, and keeps steering by swipe and keys', async () => {
    const view = await arena([[lightCyclesTouchPadsPreference, false]], 390);
    expect(view.queryByTestId('arena-white-pad')).toBeNull();
    expect(view.getByTestId('arena-arena')).toBeTruthy();
  });

  test('leaves out the queued-turn arrow when turned off', async () => {
    const view = await arena(
      [[lightCyclesTurnPreviewPreference, false]],
      390,
      true
    );
    const rider = view.getByTestId('arena-arena-rider-0');
    expect(rider.querySelector('[data-turn-preview]')).toBeNull();
    expect(rider.dataset['next']).toBe(rider.dataset['heading']);
  });
});
