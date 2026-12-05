import { afterEach, expect, test } from 'bun:test';
import {
  PuzzlePackStageScreenView,
  type PuzzlePackStageScreenViewProps,
} from '@libs/game-puzzle-client-ts/puzzle-pack-stage-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { StageProviders } from './puzzle-stage-providers';

afterEach(cleanup);

function mount(overrides: Partial<PuzzlePackStageScreenViewProps>): void {
  renderWithI18n(() => (
    <StageProviders width={390}>
      <PuzzlePackStageScreenView
        status="ready"
        place={{ screen: 'attempt' }}
        onOpen={() => undefined}
        attempt={{
          id: 'attempt-1',
          sourceId: 'revision-1',
          packRevisionId: null,
          title: 'Two crates',
          difficulty: 'Easy',
          description: 'Push each crate onto a goal.',
        }}
        playtest={false}
        saving={false}
        changeError={null}
        complete={false}
        rulesChanged={false}
        unopenable={false}
        player={<span data-testid="player">board</span>}
        controls={<span data-testid="controls">Undo Redo Restart</span>}
        replay={<span data-testid="replay">Play again</span>}
        figures={[{ key: 'moves', label: 'Moves', value: '12' }]}
        onRetryChange={() => undefined}
        onReturnToLibrary={() => undefined}
        {...overrides}
      />
    </StageProviders>
  ));
}

test('an unsolved puzzle shows no celebration', () => {
  mount({});
  expect(screen.queryByTestId('puzzle-solved')).toBeNull();
  expect(screen.queryByTestId('replay')).toBeNull();
});

test('solving celebrates in the result dialog with replay and the next action', () => {
  mount({ complete: true });
  expect(screen.getByTestId('puzzle-solved-title').textContent).toBe(
    'Puzzle solved!'
  );
  const solved = screen.getByTestId('puzzle-solved');
  expect(solved.textContent).not.toContain('Moves 12');
  expect(solved.textContent).not.toMatch(/\bSolved\b/);
  expect(screen.getByTestId('content-open-progress').textContent).toBe(
    'What next'
  );
  expect(screen.getByTestId('replay')).toBeDefined();
  expect(screen.getByTestId('player')).toBeDefined();
});

// regression: puzzle-controls-dismiss-celebration
test('a repeated tap over the scrim keeps the solved puzzle dialog visible', () => {
  mount({ complete: true });
  const scrim = document.querySelector<HTMLElement>(
    '[data-component="ModalScrim"]'
  );
  if (!scrim) throw new Error('Missing puzzle modal scrim');
  fireEvent.click(scrim);
  expect(screen.getByTestId('puzzle-solved-title')).toBeVisible();
});

test('dismissing the celebration shows the whole board and keeps the commands', () => {
  mount({ complete: true });
  fireEvent.click(screen.getByTestId('game-result-close'));
  expect(screen.queryByTestId('puzzle-solved')).toBeNull();
  expect(screen.getByTestId('controls')).toBeDefined();
  expect(screen.getByTestId('content-open-progress')).toBeDefined();
});

test('a saved change that failed is raised as an alert, not placed in the stage', () => {
  mount({ changeError: 'The change was not saved.' });
  const alert = screen.getByText('Your change was not saved');
  expect(alert.closest('[data-component="GameSessionNotices"]')).not.toBe(null);
  expect(
    screen
      .getByTestId('player')
      .closest('[data-component="GameSessionNotices"]')
  ).toBe(null);
});

// regression: puzzle-retry-alert-outside-story-canvas
test('the retry for a change that was not saved is in the alerts, outside the stage, and asks to save again', () => {
  let retried = 0;
  const view = renderWithI18n(() => (
    <StageProviders width={390}>
      <PuzzlePackStageScreenView
        status="ready"
        place={{ screen: 'attempt' }}
        onOpen={() => undefined}
        attempt={{
          id: 'attempt-1',
          sourceId: 'revision-1',
          packRevisionId: null,
          title: 'Two crates',
          difficulty: 'Easy',
          description: 'Push each crate onto a goal.',
        }}
        playtest={false}
        saving={false}
        changeError="The change was not saved."
        complete={false}
        rulesChanged={false}
        unopenable={false}
        player={<span data-testid="player">board</span>}
        controls={<span data-testid="controls">Undo Redo Restart</span>}
        onRetryChange={() => {
          retried += 1;
        }}
        onReturnToLibrary={() => undefined}
      />
    </StageProviders>
  ));
  const retry = screen.getByTestId('content-retry-position');
  expect(view.container.contains(retry)).toBe(false);
  expect(retry.closest('[data-component="GameSessionNotices"]')).not.toBe(null);
  fireEvent.click(retry);
  expect(retried).toBe(1);
});
