import { expect, test } from 'bun:test';
import { assertGameClientDefinitions } from '@libs/game-menu-client-ts/game-client';
import { assertGameSettings } from '@libs/game-menu-client-ts/game-settings';
import { WordTilesBoard } from '@libs/word-tiles-client-ts/word-tiles-board';
import { CAT_AND_TOE } from '@libs/word-tiles-client-ts/word-tiles-board-view.example';
import {
  wordTiles3GameClient,
  wordTiles4GameClient,
  wordTilesGameClient,
} from '@libs/word-tiles-client-ts/word-tiles-game-client';
import {
  bonusLabels,
  confirmMoves,
  lastMove,
  tilePoints,
} from '@libs/word-tiles-client-ts/word-tiles-preferences';
import { wordTilesSettings } from '@libs/word-tiles-client-ts/word-tiles-settings';
import {
  encodePosition,
  newPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { fireEvent } from '@solidjs/testing-library';

const LEXICON = 'enable1.90ef7a729517';
const START = encodePosition(newPosition(2, LEXICON));
const MID_GAME = encodePosition({
  ...newPosition(2, LEXICON),
  board: CAT_AND_TOE,
  scores: [10, 3],
  bag: 81,
});
const RACK = '11,0,82,98,25,77,69';
const VALUE = asKeyword('ui.prefs/value');

function saved(values: Readonly<Record<string, boolean | string>>): Kv {
  const records = new Map<Keyword, KvRecord>(
    Object.entries(values).map(([name, value]) => [
      asKeyword(`ui.prefs/game-word-tiles-${name}`),
      { [VALUE]: value },
    ])
  );
  const kv: Kv = {
    get: (key: Keyword) => Promise.resolve(records.get(key) ?? null),
    put: (key: Keyword, value: KvRecord) => {
      records.set(key, value);
      return Promise.resolve();
    },
    zap: (key: Keyword) => {
      records.delete(key);
      return Promise.resolve();
    },
    tx: (run) => run(kv),
  };
  return kv;
}

async function board(
  preferences: Readonly<Record<string, boolean | string>>,
  position = MID_GAME
) {
  const actions: string[] = [];
  const { clock, timers } = createHarnessClock();
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <KvProvider value={saved(preferences)}>
        <IdProvider createId={() => 'id'} random={() => 0.5}>
          <ThemeProvider>
            <SurfaceStackProvider>
              <WordTilesBoard
                position={position}
                orientation="white"
                interactive
                sound={false}
                syncKey={0}
                testId="wt"
                setup={null}
                hand={RACK}
                committed={[]}
                commitment={null}
                lastAction="play:g8C.h8A.i8T"
                onAction={(action) => actions.push(action)}
              />
            </SurfaceStackProvider>
          </ThemeProvider>
        </IdProvider>
      </KvProvider>
    </ClockProvider>
  ));
  for (let turn = 0; turn < 4; turn += 1) await Promise.resolve();
  return { view, actions };
}

function placeWord(view: Awaited<ReturnType<typeof board>>['view']) {
  for (const [tile, cell] of [
    ['11', 'g8'],
    ['0', 'h8'],
    ['82', 'i8'],
  ] as const) {
    fireEvent.click(view.getByTestId(`wt-rack-${tile}`));
    fireEvent.click(view.getByTestId(`wt-cell-${cell}`));
  }
}

test('every mode of the game declares the same settings and keeps them in the family', () => {
  const clients = [
    wordTilesGameClient,
    wordTiles3GameClient,
    wordTiles4GameClient,
  ];
  expect(() =>
    assertGameClientDefinitions('word-tiles', clients)
  ).not.toThrow();
  for (const client of clients) {
    expect(client.id.startsWith('word-tiles')).toBe(true);
    expect(() =>
      assertGameSettings(client.id, wordTilesSettings)
    ).not.toThrow();
  }
  expect(wordTilesSettings.rows.map((row) => row.key)).toEqual([
    'board',
    'gameplay',
  ]);
  expect(
    [tilePoints, bonusLabels, lastMove, confirmMoves].map((p) =>
      String(p.storageKey)
    )
  ).toEqual([
    'ui.prefs/game-word-tiles-tile-points',
    'ui.prefs/game-word-tiles-bonus-labels',
    'ui.prefs/game-word-tiles-last-move',
    'ui.prefs/game-word-tiles-confirm-moves',
  ]);
});

test('the defaults keep the board as it was', async () => {
  const { view } = await board({});
  expect(view.getByTestId('wt-cell-g8').textContent).toContain('3');
  expect(view.getByTestId('wt-cell-g8').getAttribute('data-state')).toBe(
    'recent'
  );
  expect(view.getByTestId('wt-cell-a1').textContent).toBe('2L');
  expect(view.getByTestId('wt-rack-11').textContent).toMatch(/\d/);
  view.unmount();
});

test('hiding tile points leaves the letters on the board and in the rack', async () => {
  const { view } = await board({ 'tile-points': false });
  expect(view.getByTestId('wt-cell-g8').textContent?.trim()).toBe('C');
  expect(view.getByTestId('wt-rack-11').textContent).not.toMatch(/\d/);
  expect(view.getByTestId('wt-rack-11').getAttribute('aria-label')).toMatch(
    /\d+ points/
  );
  view.unmount();
});

test('hiding bonus labels keeps the star and the colours of the squares', async () => {
  const { view } = await board({ 'bonus-labels': false }, START);
  expect(view.getByTestId('wt-cell-a1').textContent?.trim()).toBe('');
  expect(view.getByTestId('wt-cell-a1').getAttribute('data-square')).toBe('DL');
  expect(view.getByTestId('wt-cell-h8').textContent).toContain('★');
  view.unmount();
});

test('the last move is marked unless the highlight is turned off', async () => {
  const { view } = await board({ 'last-move': false });
  expect(view.getByTestId('wt-cell-g8').getAttribute('data-state')).toBe(
    'committed'
  );
  expect(
    view.getByTestId('wt-cell-g8').getAttribute('aria-label')
  ).not.toContain('last move');
  view.unmount();
});

test('passing needs a second tap when asked, and not otherwise', async () => {
  const never = await board({});
  fireEvent.click(never.view.getByTestId('wt-more'));
  fireEvent.click(never.view.getByTestId('wt-pass'));
  expect(never.actions).toEqual(['pass']);
  never.view.unmount();

  const asked = await board({ 'confirm-moves': 'pass' });
  fireEvent.click(asked.view.getByTestId('wt-more'));
  fireEvent.click(asked.view.getByTestId('wt-pass'));
  expect(asked.actions).toEqual([]);
  fireEvent.click(asked.view.getByTestId('wt-confirm-no'));
  expect(asked.actions).toEqual([]);
  fireEvent.click(asked.view.getByTestId('wt-more'));
  fireEvent.click(asked.view.getByTestId('wt-pass'));
  fireEvent.click(asked.view.getByTestId('wt-confirm-yes'));
  expect(asked.actions).toEqual(['pass']);
  asked.view.unmount();
});

test('playing a word is only guarded when every move is confirmed', async () => {
  const passOnly = await board({ 'confirm-moves': 'pass' }, START);
  placeWord(passOnly.view);
  fireEvent.click(passOnly.view.getByTestId('wt-submit'));
  expect(passOnly.actions).toEqual(['play:g8=11.h8=0.i8=82']);
  passOnly.view.unmount();

  const all = await board({ 'confirm-moves': 'all' }, START);
  placeWord(all.view);
  fireEvent.click(all.view.getByTestId('wt-submit'));
  expect(all.actions).toEqual([]);
  fireEvent.click(all.view.getByTestId('wt-confirm-yes'));
  expect(all.actions).toEqual(['play:g8=11.h8=0.i8=82']);
  all.view.unmount();
});
