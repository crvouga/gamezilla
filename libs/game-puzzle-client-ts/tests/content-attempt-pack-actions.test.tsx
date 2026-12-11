import { afterEach, expect, test } from 'bun:test';
import { PuzzlePackStageScreenView } from '@libs/game-puzzle-client-ts/puzzle-pack-stage-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { StageProviders } from './puzzle-stage-providers';

afterEach(cleanup);

test("a solved pack puzzle's way on sits in its pack card, not the command row", () => {
  const view = (place: 'attempt' | 'progress') =>
    renderWithI18n(() => (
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
          rulesChanged={false}
          unopenable={false}
          player={<span>board</span>}
          controls={<span data-testid="controls">Undo Redo Restart</span>}
          wayOn={<span data-testid="next">Next puzzle: Lift</span>}
          onRetryChange={() => undefined}
          onReturnToLibrary={() => undefined}
        />
      </StageProviders>
    ));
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

// regression: puzzle-pack-completed-loops
test('finishing a pack celebrates the pack and leads to the next one', () => {
  renderWithI18n(() => (
    <StageProviders width={390}>
      <PuzzlePackStageScreenView
        status="ready"
        place={{ screen: 'attempt' }}
        onOpen={() => undefined}
        attempt={{
          id: 'attempt-1',
          sourceId: 'revision-1',
          packRevisionId: 'pack-1',
          title: 'Two crates',
          difficulty: 'Easy',
          description: '',
        }}
        pack={{ title: 'Warehouse basics', position: 4, total: 4 }}
        playtest={false}
        saving={false}
        changeError={null}
        complete
        packComplete
        rulesChanged={false}
        unopenable={false}
        player={<span>board</span>}
        next={<span data-testid="next-pack">Next pack</span>}
        onRetryChange={() => undefined}
        onReturnToLibrary={() => undefined}
      />
    </StageProviders>
  ));
  const solved = screen.getByTestId('puzzle-solved');
  expect(screen.getByTestId('puzzle-solved-title').textContent).toBe(
    'Pack complete!'
  );
  expect(solved.textContent).toContain(
    'You finished every puzzle in Warehouse basics.'
  );
  expect(screen.getByTestId('next-pack')).toBeDefined();
  expect(screen.getByTestId('content-open-progress').textContent).toBe(
    'Progress'
  );
});
