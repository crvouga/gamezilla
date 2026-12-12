import { expect, test } from 'bun:test';
import { WordTilesPuzzlePlayerView } from '@libs/word-tiles-client-ts/word-tiles-puzzle-player-view';
import {
  DEFAULT_LEXICON_KEY,
  loadLexicon,
} from '@libs/word-tiles-shared-ts/word-tiles-lexicon';
import {
  decodePuzzle,
  encodePuzzle,
  wordTilesPuzzleContent,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import { wordTilesSeedPacks } from '@libs/word-tiles-shared-ts/word-tiles-seed-packs';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

async function resume(target: number) {
  const lexicon = await loadLexicon(DEFAULT_LEXICON_KEY);
  const puzzle = wordTilesSeedPacks[0]?.puzzles[0];
  const read = decodePuzzle(puzzle?.definition ?? '');
  if (!read.valid || !puzzle) throw new Error('Missing opening relay');
  const definition = encodePuzzle({ ...read.value, target });
  const { clock, timers } = createHarnessClock();
  const [state, setState] = createSignal(
    JSON.stringify({ v: 2, plays: puzzle.witness.slice(0, 2) })
  );
  const play = (action: string) => {
    const next = wordTilesPuzzleContent.rules.apply(
      definition,
      state(),
      action
    );
    if (!next.accepted) throw new Error(action);
    setState(next.state);
  };
  return render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <IdProvider createId={() => 'relay'} random={() => 0.5}>
        <ThemeProvider>
          <SurfaceStackProvider>
            <WordTilesPuzzlePlayerView
              definition={definition}
              state={state()}
              disabled={false}
              lexicon={{ status: 'ready', lexicon }}
              onAction={play}
              onRetryLexicon={() => undefined}
              onReturnToLibrary={() => undefined}
            />
          </SurfaceStackProvider>
        </ThemeProvider>
      </IdProvider>
    </ClockProvider>
  ));
}

test('a resumed relay previews a win and shows the scoring history', async () => {
  const view = await resume(21);
  expect(view.getByTestId('relay-score').textContent).toContain('14 / 21');
  fireEvent.click(view.getByTestId('word-tiles-puzzle-rack-76'));
  fireEvent.click(view.getByTestId('word-tiles-puzzle-cell-j8'));
  expect(view.getByTestId('word-tiles-puzzle-shortfall').textContent).toContain(
    'finish with 22'
  );
  fireEvent.click(view.getByTestId('word-tiles-puzzle-submit'));
  flush();
  expect(view.getByTestId('relay-score').textContent).toContain('Relay solved');
  expect(view.getByText(/CAT 5 × 2/)).toBeTruthy();
  expect(view.queryByTestId('word-tiles-puzzle-submit')).toBeNull();
});

test('a short finish can rewind twice, restoring the earlier board and rack', async () => {
  const view = await resume(30);
  const cell = (id: string) => view.getByTestId('word-tiles-puzzle-cell-' + id);
  fireEvent.click(view.getByTestId('word-tiles-puzzle-rack-76'));
  fireEvent.click(cell('j8'));
  fireEvent.click(view.getByTestId('word-tiles-puzzle-submit'));
  flush();
  expect(view.getByTestId('relay-score').textContent).toContain('8 short');
  for (const id of ['j8', 'i9']) {
    fireEvent.click(view.getByRole('button', { name: 'Undo play' }));
    flush();
    expect(cell(id).getAttribute('data-state')).toBe('empty');
  }
  expect(view.getByTestId('relay-score').textContent).toContain('10 / 30');
  expect(view.getByTestId('word-tiles-puzzle-rack-59')).toBeTruthy();
});
