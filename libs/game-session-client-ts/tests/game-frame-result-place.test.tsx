import { afterEach, describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { mountFrame, status } from './frame-fixture';
import { over, precedes, shown, stage } from './frame-place-fixture';

afterEach(cleanup);

function resultPlacePart1(): void {
  // regression: shared-board-terminal-buried
  test.each([390, 1440] as const)(
    'at %ipx the outcome leads the commands beside the final board, with one real rematch',
    (width) => {
      mountFrame(() => over(), width);
      const headline = screen.getByTestId('game-session-result-headline');
      const rematch = screen.getAllByTestId('game-session-rematch');
      expect(rematch).toHaveLength(1);
      expect(stage().contains(headline)).toBe(false);
      expect(precedes(stage(), headline)).toBe(true);
      expect(
        precedes(headline, present(rematch[0], 'the rematch control'))
      ).toBe(true);
      expect(screen.getAllByTestId('game-session-history-stats')).toHaveLength(
        1
      );
      expect(document.body.textContent).not.toContain('Live');
      expect(
        document.querySelectorAll('button[data-variant="solid"]')
      ).toHaveLength(1);
    }
  );

  // regression: completed-game-outcome-reason-missing
  test('the result keeps the reason the game ended', () => {
    mountFrame(() => over());
    expect(screen.getByTestId('game-session-outcome').textContent).toContain(
      'Second side wins by resignation.'
    );
    expect(screen.getByTestId('game-session-outcome').textContent).toContain(
      'You resigned.'
    );
  });
}

function resultPlacePart2(): void {
  test('on a phone the ending is a dialog with the standings open in it', () => {
    mountFrame(() => over(), 390);
    const dialog = screen.getByRole('dialog', { name: 'Game over' });
    expect(screen.queryByTestId('game-result-overlay-details')).toBeNull();
    expect(dialog.contains(screen.getByTestId('game-session-result'))).toBe(
      true
    );
    expect(shown('game-result-overlay-dismiss')).toBe(false);
  });

  test('a player who may not start the next game can leave', () => {
    mountFrame(() => ({
      ...over(),
      next: { plays: true, canCreate: false, reviewable: true },
    }));
    expect(shown('game-session-rematch')).toBe(false);
    expect(shown('game-session-back')).toBe(true);
  });

  // regression: mirror-device-offers-rematch
  test('a mirroring device offers no rematch or new game, only the way back', () => {
    mountFrame(() => ({ ...over(), error: '' }));
    expect(shown('game-session-rematch')).toBe(true);
    cleanup();
    mountFrame(() => ({ ...over(), error: '' }), 390, 'vs-human', true, true);
    expect(shown('game-session-rematch')).toBe(false);
    expect(shown('game-session-new')).toBe(false);
    expect(shown('game-session-back')).toBe(true);
    expect(shown('game-session-review-start')).toBe(true);
  });

  test('a watcher goes back to the space or looks at the moves', () => {
    mountFrame(() => ({
      ...over(),
      viewerSide: null,
      next: { plays: false, canCreate: false, reviewable: true },
    }));
    expect(shown('game-session-rematch')).toBe(false);
    expect(shown('game-session-back')).toBe(true);
    expect(shown('game-session-review-start')).toBe(true);
  });
}

function resultPlacePart3(): void {
  // regression: new-game-after-cancel
  test('New game after cancellation creates the next human table', () => {
    const choices: unknown[] = [];
    mountFrame(() => ({
      ...over(),
      onChoose: async (choice) => {
        choices.push(choice);
      },
      phase: 'cancelled' as const,
      result: null,
      status: status({ description: 'Game cancelled.', emphasis: 'neutral' }),
    }));
    expect(screen.getByTestId('game-session-result-headline').textContent).toBe(
      'The game was cancelled'
    );
    const outcome = screen.getByTestId('game-session-outcome').textContent;
    expect(outcome).toContain('Cancelled');
    expect(outcome).toContain('Nobody won; the game was stopped');
    fireEvent.click(screen.getByTestId('game-session-new'));
    expect(choices).toEqual([{ operation: 'create', mode: 'vs-human' }]);
  });
}

function resultPlacePart4(): void {
  test('a refused rematch floats over the Game over dialog as a toast, never inside it', () => {
    mountFrame(
      () => ({ ...over(), error: 'The rematch did not reach the space.' }),
      390
    );
    const refusal = screen.getByTestId('game-session-error');
    expect(refusal.textContent).toContain(
      'The rematch did not reach the space.'
    );
    expect(refusal.closest('[data-component="ToastStack"]')).not.toBeNull();
    expect(
      screen.getByRole('dialog', { name: 'Game over' }).contains(refusal)
    ).toBe(false);
    expect(screen.getByTestId('game-session-rematch').textContent).toContain(
      'Retry rematch'
    );
  });
}

describe('the result place', () => {
  resultPlacePart1();
  resultPlacePart2();
  resultPlacePart3();
  resultPlacePart4();
});
