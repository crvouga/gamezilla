import { describe, expect, test } from 'bun:test';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { FixedGameSession } from '@pkgs/game-ui-client-ts/game-session-layout';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush, Show } from 'solid-js';
import { mustQuery, renderUi } from './render';

function stage(
  overrides: Partial<Parameters<typeof FixedGameSession>[0]> = {}
): () => JSX.Element {
  return () => (
    <SurfaceStackProvider>
      <FixedGameSession
        actions={<button type="button">{'Resign'}</button>}
        {...overrides}
      >
        {(information) => (
          <GameBoardStage information={information} players={<p>Players</p>}>
            <div data-testid="board" />
          </GameBoardStage>
        )}
      </FixedGameSession>
    </SurfaceStackProvider>
  );
}

const layout = () => mustQuery('[data-component="GameSessionLayout"]');

describe('GameSessionLayout fixed stage', () => {
  test('notices float in the alerts stack, outside the session entirely', () => {
    renderUi(stage({ notices: <p data-testid="offline">{'Offline'}</p> }));
    const notices = mustQuery('[data-component="GameSessionNotices"]');
    expect(notices.contains(screen.getByTestId('offline'))).toBe(true);
    expect(layout().contains(notices)).toBe(false);
    expect(
      [...layout().children].map((child) =>
        child.getAttribute('data-game-slot')
      )
    ).toEqual(['stage', 'controls']);
  });

  test('without notices there is no layer, and nothing else moves', () => {
    renderUi(stage());
    expect(
      document.querySelector('[data-component="GameSessionNotices"]')
    ).toBeNull();
    expect(
      [...layout().children].map((child) =>
        child.getAttribute('data-game-slot')
      )
    ).toEqual(['stage', 'controls']);
  });

  test('the line of moves is there before anything fills it, and the status band only once there is a status', () => {
    renderUi(stage());
    expect(
      document.querySelector('[data-component="GameStageStatus"]')
    ).toBeNull();
    expect(mustQuery('[data-game-slot="history"]')).toBeTruthy();
  });

  test('a status gives the stage its band', () => {
    renderUi(stage({ status: <p data-testid="status">{'Your move'}</p> }));
    expect(
      mustQuery('[data-component="GameStageStatus"]').contains(
        screen.getByTestId('status')
      )
    ).toBe(true);
  });
});

describe('GameSessionLayout fixed stage outcome', () => {
  test('the outcome is a dialog with the commands in it, and the bar keeps its height', () => {
    renderUi(stage({ sheet: <p data-testid="outcome">{'You win'}</p> }));
    const dialog = screen.getByRole('dialog', { name: 'Game over' });
    expect(dialog.contains(screen.getByTestId('outcome'))).toBe(true);
    expect(
      dialog.contains(screen.getByRole('button', { name: 'Resign' }))
    ).toBe(true);
    expect(dialog.closest('[data-game-slot="stage"]')).toBeNull();
    const controls = mustQuery('[data-game-slot="controls"]');
    expect(controls.querySelector('button')).toBeNull();
    expect(controls).toHaveAttribute('data-empty', 'true');
    expect(controls).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(screen.getByTestId('game-result-close'));
    expect(screen.queryByRole('dialog', { name: 'Game over' })).toBeNull();
    expect(controls).not.toHaveAttribute('data-empty');
    expect(controls).not.toHaveAttribute('aria-hidden');
    expect(
      controls.contains(screen.getByRole('button', { name: 'Resign' }))
    ).toBe(true);
    fireEvent.click(screen.getByTestId('game-show-result'));
    expect(screen.getByRole('dialog', { name: 'Game over' })).toBeTruthy();
    expect(controls).toHaveAttribute('data-empty', 'true');
  });
});

describe('GameSessionLayout fixed stage moves and notices', () => {
  test('the line of moves leads to all of them', () => {
    let pressed = 0;
    renderUi(
      stage({
        history: <p>{'1. e4'}</p>,
        allMoves: {
          label: 'All moves',
          testId: 'all-moves',
          onPress: () => {
            pressed += 1;
          },
        },
      })
    );
    const link = screen.getByTestId('all-moves');
    expect(link.closest('[data-component="GameStageStrip"]')).not.toBeNull();
    fireEvent.click(link);
    expect(pressed).toBe(1);
  });

  test('a notice that comes and goes changes only its own layer', () => {
    const [offline, setOffline] = createSignal(false);
    renderUi(
      stage({
        notices: (
          <Show when={offline()}>
            <p>{'Offline'}</p>
          </Show>
        ),
      })
    );
    const before = mustQuery('[data-game-board-stage]');
    setOffline(true);
    flush();
    expect(mustQuery('[data-game-board-stage]')).toBe(before);
    expect(
      document.querySelector('[data-component="GameSessionNotices"]')
    ).not.toBeNull();
    setOffline(false);
    flush();
    expect(
      document.querySelector('[data-component="GameSessionNotices"]')
    ).toBeNull();
  });
});
