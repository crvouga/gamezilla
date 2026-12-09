import { describe, expect, test } from 'bun:test';
import {
  type GamePreference,
  gamePreferences,
  preferencesGroup,
} from '@libs/game-menu-client-ts/game-preferences';
import {
  assertGameSettings,
  type GameSettingsPlace,
  type GameSettingsRow,
} from '@libs/game-menu-client-ts/game-settings';
import {
  GameDeviceRows,
  GamePreferenceRows,
} from '@libs/game-menu-client-ts/game-settings-controls';
import { GameSettingsScreenView } from '@libs/game-menu-client-ts/game-settings-screen-view';
import { withPlatformSettings } from '@libs/game-menu-client-ts/platform-game-settings';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';

const race = gamePreferences('race');
const coordinates = race.toggle('coordinates', {
  title: () => 'Show coordinates',
  caption: () => 'Letters and numbers on the board edge.',
  default: true,
});
const pieces = race.choice('pieces', {
  title: () => 'Pieces',
  default: 'classic',
  options: [
    { key: 'classic', label: () => 'Classic' },
    { key: 'bold', label: () => 'Bold' },
  ],
});
const VALUE = asKeyword('ui.prefs/value');
const BOARD: GameSettingsPlace = { screen: 'settings/board' };

function row(key: string, preferences: readonly GamePreference[]) {
  return {
    key,
    title: () => key,
    opens: preferencesGroup(preferences),
  } satisfies GameSettingsRow;
}

function declared(rows: readonly GameSettingsRow[]) {
  return { caption: () => 'Board', rows };
}

function memoryKv(
  initial: ReadonlyMap<Keyword, KvRecord> = new Map<Keyword, KvRecord>()
) {
  const saved = new Map<Keyword, KvRecord>(initial);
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
  return { kv, saved };
}

function inDevice(kv: Kv, view: () => JSX.Element) {
  const { clock, timers } = createHarnessClock();
  return renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <KvProvider value={kv}>
        <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
          {view()}
        </ThemeProvider>
      </KvProvider>
    </ClockProvider>
  ));
}

function boardSettings(kv: Kv) {
  return inDevice(kv, () => (
    <GameSettingsScreenView
      place={BOARD}
      title="Board"
      rows={[]}
      onOpen={() => undefined}
      controls={
        <GamePreferenceRows
          gameId="race"
          place={BOARD}
          preferences={[coordinates, pieces]}
        />
      }
    />
  ));
}

describe('declaring a preference', () => {
  test('is kept on the device under one name per game and preference', () => {
    expect(String(coordinates.storageKey)).toBe(
      'ui.prefs/game-race-coordinates'
    );
    expect(String(pieces.storageKey)).toBe('ui.prefs/game-race-pieces');
    expect(
      String(
        gamePreferences('sibling').toggle('coordinates', coordinates).storageKey
      )
    ).toBe('ui.prefs/game-sibling-coordinates');
  });

  test('needs a kebab-case name that fits the key kept on the device', () => {
    const spec = { title: () => 'x', default: true };
    expect(() => race.toggle('Coordinates', spec)).toThrow('kebab-case');
    expect(() => race.toggle('a', spec)).toThrow('kebab-case');
    expect(() => race.toggle('x'.repeat(80), spec)).toThrow('too long');
    expect(() => gamePreferences('Race').toggle('ok', spec)).toThrow(
      'kebab-case'
    );
  });

  test('a choice offers two to four distinct options, one of them the default', () => {
    const title = () => 'x';
    const option = (key: string) => ({ key, label: () => key });
    expect(() =>
      race.choice('one', {
        title,
        default: 'a',
        options: [option('a')],
      })
    ).toThrow('a choice offers 2 to 4');
    expect(() =>
      race.choice('five', {
        title,
        default: 'a',
        options: ['a', 'b', 'c', 'd', 'e'].map(option),
      })
    ).toThrow('a choice offers 2 to 4');
    expect(() =>
      race.choice('twice', {
        title,
        default: 'a',
        options: [option('a'), option('a')],
      })
    ).toThrow('the same');
    expect(() =>
      race.choice('lost', {
        title,
        default: 'c',
        options: [option('a'), option('b')],
      })
    ).toThrow('not an option');
  });
});

describe("a game's settings with preferences", () => {
  test('are accepted when each preference has one control of its own game', () => {
    expect(() =>
      assertGameSettings(
        'race',
        declared([row('board', [coordinates]), row('pieces', [pieces])])
      )
    ).not.toThrow();
  });

  test("of a mode may use the preferences of its game's family", () => {
    expect(() =>
      assertGameSettings('race-duel', declared([row('board', [coordinates])]))
    ).not.toThrow();
    expect(() =>
      assertGameSettings('racecar', declared([row('board', [coordinates])]))
    ).toThrow('a game keeps only its own');
  });

  test('refuse a preference of another game, a repeated one and an empty list', () => {
    const foreign = gamePreferences('sibling').toggle('coordinates', {
      title: () => 'x',
      default: true,
    });
    expect(() =>
      assertGameSettings('race', declared([row('board', [foreign])]))
    ).toThrow('a game keeps only its own');
    expect(() =>
      assertGameSettings(
        'race',
        declared([row('board', [coordinates]), row('again', [coordinates])])
      )
    ).toThrow('twice');
    expect(() =>
      assertGameSettings('race', declared([row('board', [])]))
    ).toThrow('opens no preferences');
  });

  test("cannot take the platform's own row or declare its controls", () => {
    expect(() =>
      assertGameSettings('race', declared([row('device', [coordinates])]))
    ).toThrow('drawn by the platform');
    expect(() =>
      assertGameSettings(
        'race',
        declared([
          { key: 'sound', title: () => 'x', opens: { kind: 'device' } },
        ])
      )
    ).toThrow('adds itself');
  });

  test('always end with the platform sound and theme row, even with none declared', () => {
    const own = declared([row('board', [coordinates])]);
    expect(withPlatformSettings(own).rows.map((r) => r.key)).toEqual([
      'board',
      'device',
    ]);
    expect(withPlatformSettings(own).caption).toBe(own.caption);
    expect(withPlatformSettings(undefined).rows.map((r) => r.key)).toEqual([
      'device',
    ]);
  });
});

describe('the controls of preferences', () => {
  test('show the default until a person changes it, then keep the change', async () => {
    const { kv, saved } = memoryKv();
    const view = boardSettings(kv);
    const toggle = view.getByTestId('race-board-coordinates-switch');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(
      view.getByText('Letters and numbers on the board edge.')
    ).toBeTruthy();
    toggle.click();
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(saved.get(asKeyword('ui.prefs/game-race-coordinates'))).toEqual({
      [VALUE]: false,
    });
    view.getByTestId('race-board-pieces-control-bold').click();
    expect(saved.get(asKeyword('ui.prefs/game-race-pieces'))).toEqual({
      [VALUE]: 'bold',
    });
    view.unmount();
  });
});

describe('the saved values of preferences', () => {
  test('come back from the device as the person left them', async () => {
    const { kv } = memoryKv(
      new Map<Keyword, KvRecord>([
        [asKeyword('ui.prefs/game-race-coordinates'), { [VALUE]: false }],
        [asKeyword('ui.prefs/game-race-pieces'), { [VALUE]: 'bold' }],
      ])
    );
    const view = boardSettings(kv);
    await Promise.resolve();
    await Promise.resolve();
    expect(
      view
        .getByTestId('race-board-coordinates-switch')
        .getAttribute('aria-checked')
    ).toBe('false');
    expect(
      view
        .getByTestId('race-board-pieces-control-bold')
        .getAttribute('aria-checked')
    ).toBe('true');
    view.unmount();
  });

  test('read in the game give the saved value, and the default for one never saved', async () => {
    const { kv } = memoryKv(
      new Map<Keyword, KvRecord>([
        [asKeyword('ui.prefs/game-race-pieces'), { [VALUE]: 'bold' }],
      ])
    );
    function Reader(): JSX.Element {
      const showCoordinates = coordinates.use();
      const look = pieces.use();
      return (
        <p data-testid="read">{`${String(showCoordinates())} ${look()}`}</p>
      );
    }
    const view = inDevice(kv, () => <Reader />);
    expect(view.getByTestId('read').textContent).toBe('true classic');
    await Promise.resolve();
    await Promise.resolve();
    expect(view.getByTestId('read').textContent).toBe('true bold');
    view.unmount();
  });

  test('a saved value that is no longer an option falls back to the default', async () => {
    const { kv } = memoryKv(
      new Map<Keyword, KvRecord>([
        [asKeyword('ui.prefs/game-race-pieces'), { [VALUE]: 'retired' }],
      ])
    );
    function Reader(): JSX.Element {
      return <p data-testid="read">{pieces.use()()}</p>;
    }
    const view = inDevice(kv, () => <Reader />);
    await Promise.resolve();
    await Promise.resolve();
    expect(view.getByTestId('read').textContent).toBe('classic');
    view.unmount();
  });
});

describe("the platform's own settings", () => {
  test('every game shows the same sound and theme rows', () => {
    const { kv } = memoryKv();
    const view = inDevice(kv, () => <GameDeviceRows />);
    expect(view.getByTestId('settings-appearance')).toBeTruthy();
    expect(view.getByTestId('settings-sound')).toBeTruthy();
    view.unmount();
  });
});
