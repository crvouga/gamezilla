import { expect, test } from 'bun:test';
import { assertGameSettings } from '@libs/game-menu-client-ts/game-settings';
import { createQuoridorBoard } from '@libs/quoridor-client-ts/quoridor-board';
import {
  quoridorGameClient,
  quoridorHillGameClient,
} from '@libs/quoridor-client-ts/quoridor-game-client';
import {
  quoridorAnimateMoves,
  quoridorConfirmWalls,
  quoridorCoordinates,
  quoridorLegalMoves,
  quoridorSettings,
} from '@libs/quoridor-client-ts/quoridor-preferences';
import {
  encodeQuoridor,
  newQuoridor,
  playQuoridor,
} from '@libs/quoridor-shared-ts/quoridor';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

const VALUE = asKeyword('ui.prefs/value');

function deviceKv(saved: Readonly<Record<string, boolean>>): Kv {
  const records = new Map<Keyword, KvRecord>(
    Object.entries(saved).map(([name, value]) => [
      asKeyword(`ui.prefs/game-quoridor-${name}`),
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
    tx: (fn) => fn(kv),
  };
  return kv;
}

async function mountBoard(saved: Readonly<Record<string, boolean>> = {}) {
  const { clock, timers } = createHarnessClock();
  const [game, setGame] = createSignal(newQuoridor('classic'));
  const actions: string[] = [];
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <KvProvider value={deviceKv(saved)}>
        <ThemeProvider>
          {createQuoridorBoard({
            get position() {
              return encodeQuoridor(game());
            },
            syncKey: 0,
            orientation: 'white',
            interactive: true,
            sound: false,
            setup: null,
            hand: null,
            committed: [],
            commitment: null,
            testId: 'pref',
            onAction: (action) => actions.push(action),
          }).Board()}
        </ThemeProvider>
      </KvProvider>
    </ClockProvider>
  ));
  await Promise.resolve();
  await Promise.resolve();
  flush();
  return {
    view,
    actions,
    advance: () =>
      setGame(
        present(playQuoridor(game(), 'e2'), "playQuoridor(game(), 'e2')")
      ),
  };
}

function coordinateLabels(view: { container: HTMLElement }): string[] {
  return [...view.container.querySelectorAll('[data-corner]')].map(
    (label) => label.textContent
  );
}

test('both modes of Quoridor define the same settings', () => {
  expect(quoridorGameClient.id).toBe('quoridor');
  expect(quoridorHillGameClient.id).toBe('quoridor-hill');
  for (const id of [quoridorGameClient.id, quoridorHillGameClient.id])
    expect(() => assertGameSettings(id, quoridorSettings)).not.toThrow();
  expect(quoridorSettings.rows.map((row) => row.key)).toEqual([
    'board',
    'gameplay',
  ]);
});

test('every preference keeps today’s behaviour until it is changed', () => {
  for (const preference of [
    quoridorCoordinates,
    quoridorLegalMoves,
    quoridorConfirmWalls,
    quoridorAnimateMoves,
  ])
    expect(preference.default).toBe(true);
});

test('square names are drawn around the board unless turned off', async () => {
  const shown = await mountBoard();
  expect(coordinateLabels(shown.view)).toContain('e');
  expect(coordinateLabels(shown.view)).toContain('9');
  shown.view.unmount();
  const hidden = await mountBoard({ coordinates: false });
  expect(coordinateLabels(hidden.view)).toEqual([]);
  expect(hidden.view.getByTestId('pref-action-e2')).toBeTruthy();
  hidden.view.unmount();
});

test('legal pawn moves are marked on the board unless turned off', async () => {
  const marked = await mountBoard();
  const target = () => marked.view.getByTestId('pref-action-e2');
  expect(target().getAttribute('data-emphasis')).toBe('preview');
  expect(target().textContent).toContain('○');
  expect(marked.view.getByTestId('pref-wall-status').textContent).toContain(
    'marked square'
  );
  marked.view.unmount();
  const plain = await mountBoard({ 'legal-moves': false });
  const same = () => plain.view.getByTestId('pref-action-e2');
  expect(same().getAttribute('data-emphasis')).toBe('none');
  expect(same().textContent).not.toContain('○');
  expect(same().hasAttribute('disabled')).toBe(false);
  expect(plain.view.getByTestId('pref-wall-status').textContent).not.toContain(
    'marked square'
  );
  fireEvent.click(same());
  expect(plain.actions).toEqual(['e2']);
  plain.view.unmount();
});

test('a wall waits for confirmation unless confirmation is turned off', async () => {
  const confirmed = await mountBoard();
  fireEvent.click(confirmed.view.getByTestId('pref-coordinates'));
  fireEvent.click(confirmed.view.getByTestId('pref-mode-h'));
  fireEvent.click(confirmed.view.getByTestId('pref-action-d4h'));
  expect(confirmed.actions).toEqual([]);
  fireEvent.click(confirmed.view.getByTestId('pref-wall-commit'));
  expect(confirmed.actions).toEqual(['d4h']);
  confirmed.view.unmount();
  const instant = await mountBoard({ 'confirm-walls': false });
  fireEvent.click(instant.view.getByTestId('pref-coordinates'));
  fireEvent.click(instant.view.getByTestId('pref-mode-h'));
  fireEvent.click(instant.view.getByTestId('pref-action-d4h'));
  expect(instant.actions).toEqual(['d4h']);
  expect(instant.view.queryByTestId('pref-wall-commit')).toBeNull();
  instant.view.unmount();
});

test('an illegal wall still waits to be corrected when confirmation is off', async () => {
  const { view, actions } = await mountBoard({ 'confirm-walls': false });
  fireEvent.click(view.getByTestId('pref-coordinates'));
  fireEvent.click(view.getByTestId('pref-mode-h'));
  fireEvent.click(view.getByTestId('pref-action-i9h'));
  expect(actions).toEqual([]);
  expect(view.getByTestId('pref-action-i9h')).toBeTruthy();
  view.unmount();
});

test('a move slides the pawn unless animation is turned off', async () => {
  const animated = await mountBoard();
  animated.advance();
  flush();
  expect(
    animated.view.getByTestId('pref-action-e2').getAttribute('data-arriving')
  ).toBe('pawn');
  animated.view.unmount();
  const still = await mountBoard({ 'animate-moves': false });
  still.advance();
  flush();
  expect(
    still.view.getByTestId('pref-action-e2').getAttribute('data-arriving')
  ).toBeNull();
  still.view.unmount();
});
