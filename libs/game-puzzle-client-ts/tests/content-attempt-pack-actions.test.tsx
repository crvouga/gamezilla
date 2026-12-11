import { afterEach, expect, mock, test } from 'bun:test';
import { PuzzlePackStageScreenView } from '@libs/game-puzzle-client-ts/puzzle-pack-stage-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { StageProviders } from './puzzle-stage-providers';

afterEach(cleanup);

function view(
  place: 'attempt' | 'progress',
  packComplete = false,
  onReturnToLibrary = () => undefined
) {
  return renderWithI18n(() => (
    <StageProviders width={390}>
      <PuzzlePackStageScreenView
        status="ready"
        place={{ screen: place }}
        onOpen={() => undefined}
        attempt={{
          id: 'attempt-1',
          sourceId: 'revision-1',
          packRevisionId: 'pack-1',
          title: 'Two crates',
          difficulty: 'Easy',
          description: 'Push each crate onto a goal.',
        }}
        pack={{ title: 'Warehouse basics', position: 3, total: 4 }}
        playtest={false}
        saving={false}
        changeError={null}
        complete
        packComplete={packComplete}
        rulesChanged={false}
        unopenable={false}
        player={<span>board</span>}
        controls={<span data-testid="controls">Undo Redo Restart</span>}
        wayOn={<span data-testid="next">Next puzzle: Lift</span>}
        onRetryChange={() => undefined}
        onReturnToLibrary={onReturnToLibrary}
      />
    </StageProviders>
  ));
}

test("a solved pack puzzle's way on sits in its pack card, not the command row", () => {
  view('progress');
  const panel = screen.getByTestId('puzzle-attempt-panel');
  expect(panel.contains(screen.getByTestId('next'))).toBe(true);
  cleanup();
  view('attempt');
  expect(screen.queryByTestId('next')).toBeNull();
  expect(screen.getByTestId('puzzle-solved-title').textContent).toBe(
    'Puzzle solved!'
  );
  expect(screen.getByTestId('content-open-progress').textContent).toBe(
    'What next'
  );
  fireEvent.click(screen.getByTestId('game-result-close'));
  const row = screen
    .getByTestId('controls')
    .closest('[data-component="GameActions"]');
  expect(row?.textContent).toBe('Undo Redo Restart');
  const bar = screen
    .getByTestId('content-open-progress')
    .closest('[data-component="GameCommandBar"]');
  expect(bar?.textContent).toBe('What nextUndo Redo Restart');
});

test('a completed pack celebrates and leads back to pack selection', () => {
  const onReturnToLibrary = mock(() => undefined);
  view('attempt', true, onReturnToLibrary);
  expect(screen.getByTestId('puzzle-solved-title').textContent).toBe(
    'Pack complete!'
  );
  expect(screen.getByTestId('puzzle-solved').textContent).toContain(
    'You finished every puzzle in Warehouse basics.'
  );
  expect(screen.queryByTestId('content-board-next-puzzle')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Next pack' }));
  expect(onReturnToLibrary).toHaveBeenCalledTimes(1);
});
