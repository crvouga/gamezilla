import { describe, expect, test } from 'bun:test';
import { GameOptionField } from '@pkgs/game-ui-client-ts/game-option-field';
import {
  GameSessionHeader,
  GameSessionLayout,
} from '@pkgs/game-ui-client-ts/game-session-layout';
import { GameWatchingFooter } from '@pkgs/game-ui-client-ts/game-watching';
import { fireEvent, screen, within } from '@solidjs/testing-library';
import { createSignal, Show } from 'solid-js';
import { mustQuery, renderUi } from './render';

describe('Game frame: layout slots', () => {
  test('empty header and footer slots take no room', () => {
    renderUi(() => (
      <GameSessionLayout
        header={
          <Show when={false}>
            <GameSessionHeader title="Hidden" />
          </Show>
        }
        footer={null}
      >
        <div data-testid="stage" />
      </GameSessionLayout>
    ));
    const layout = mustQuery('[data-component="GameSessionLayout"]');
    expect(layout.children).toHaveLength(1);
    expect(layout.children[0]).toHaveAttribute('data-component', 'GameLayout');
  });

  test('a header and a footer frame the game', () => {
    renderUi(() => (
      <GameSessionLayout
        header={
          <GameSessionHeader
            title="Connect Four"
            trailing={<button type="button">{'Change game'}</button>}
          />
        }
        footer={<GameWatchingFooter title="You're watching" />}
      >
        <div data-testid="stage" />
      </GameSessionLayout>
    ));
    const layout = mustQuery('[data-component="GameSessionLayout"]');
    expect(layout.firstElementChild).toHaveAttribute(
      'data-component',
      'GameSessionHeader'
    );
    expect(layout.lastElementChild).toHaveAttribute(
      'data-component',
      'GameWatchingFooter'
    );
    expect(
      screen.getByRole('button', { name: 'Change game' })
    ).toBeInTheDocument();
  });
});

describe('Game frame: layout slots', () => {
  // regression: desktop-game-actions-below-the-fold
  test('actions beside the board head the rail, after setup and before the record', () => {
    renderUi(() => (
      <GameSessionLayout
        actionsBeside
        setup={<p>{'Setup'}</p>}
        status={<p>{'Draw offered'}</p>}
        actions={<button type="button">{'Resign'}</button>}
        aside={<p>{'Game record'}</p>}
      >
        <div data-testid="stage" />
      </GameSessionLayout>
    ));
    const layout = mustQuery('[data-component="GameLayout"]');
    const order = [...layout.children].map(
      (child) =>
        child.textContent ||
        child.querySelector('[data-testid]')?.getAttribute('data-testid')
    );
    expect(order).toEqual([
      'Setup',
      'stage',
      'Draw offeredResign',
      'Game record',
    ]);
    const controls = mustQuery('[data-component="GameControls"]');
    expect(
      controls.contains(screen.getByRole('button', { name: 'Resign' }))
    ).toBe(true);
    expect(layout.getAttribute('style')).toContain('--game-rail-rows: 3');
  });
});

describe('Game frame: layout slots', () => {
  test('without actions beside, status and actions follow the board in its column', () => {
    renderUi(() => (
      <GameSessionLayout
        aside={<p>{'Game record'}</p>}
        actions={<button type="button">{'Resign'}</button>}
      >
        <div data-testid="stage" />
      </GameSessionLayout>
    ));
    expect(
      document.querySelector('[data-component="GameControls"]')
    ).toBeNull();
    const stage = screen.getByTestId('stage').parentElement;
    expect(
      stage?.contains(screen.getByRole('button', { name: 'Resign' }))
    ).toBe(true);
  });

  test('a header with neither title nor trailing draws nothing', () => {
    renderUi(() => (
      <GameSessionLayout header={<GameSessionHeader />}>
        <div data-testid="stage" />
      </GameSessionLayout>
    ));
    expect(
      document.querySelector('[data-component="GameSessionHeader"]')
    ).toBeNull();
    expect(
      mustQuery('[data-component="GameSessionLayout"]').children
    ).toHaveLength(1);
  });
});

const BOARDS = [
  { value: '7', label: '7 × 7', testId: 'board-7' },
  { value: '9', label: '9 × 9', testId: 'board-9' },
];

describe('Game frame: options', () => {
  test('a choice is a single-select group of chips', () => {
    const [board, setBoard] = createSignal('7');
    renderUi(() => (
      <GameOptionField
        kind="choice"
        label="Board"
        options={BOARDS}
        value={board()}
        onChange={setBoard}
        testId="board"
      />
    ));
    const group = screen.getByRole('radiogroup', { name: 'Board' });
    expect(within(group).getByRole('radio', { name: '7 × 7' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    fireEvent.click(screen.getByTestId('board-9'));
    expect(within(group).getByRole('radio', { name: '9 × 9' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  test('a count is a stepper described by its range message', () => {
    const [points, setPoints] = createSignal(11);
    renderUi(() => (
      <GameOptionField
        kind="count"
        label="Points to win"
        value={points()}
        min={1}
        max={99}
        onChange={setPoints}
        message={{ text: 'From 1 to 99' }}
        testId="points"
      />
    ));
    const spin = screen.getByRole('spinbutton', { name: 'Points to win' });
    expect(spin).toHaveAttribute('aria-valuenow', '11');
    const message = screen.getByText('From 1 to 99');
    expect(spin.getAttribute('aria-describedby')).toContain(message.id);
    fireEvent.click(screen.getByTestId('points-increase'));
    expect(spin).toHaveAttribute('aria-valuenow', '12');
  });
});

describe('Game frame: options', () => {
  test('an invalid count says why in the error tone', () => {
    renderUi(() => (
      <GameOptionField
        kind="count"
        label="Rounds"
        value={0}
        min={0}
        max={9}
        onChange={() => undefined}
        message={{ text: 'Play at least one round.', tone: 'error' }}
      />
    ));
    expect(screen.getByText('Play at least one round.')).toHaveAttribute(
      'data-tone',
      'error'
    );
  });

  test('read-only shows each chosen value as text, with no control', () => {
    renderUi(() => (
      <>
        <GameOptionField
          kind="choice"
          label="Board"
          options={BOARDS}
          value="9"
          onChange={() => undefined}
          readOnly
        />
        <GameOptionField
          kind="count"
          label="Points to win"
          value={11}
          min={1}
          max={99}
          onChange={() => undefined}
          readOnly
        />
      </>
    ));
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    const fields = document.querySelectorAll(
      '[data-component="GameOptionField"]'
    );
    expect(fields[0]).toHaveAttribute('data-readonly', 'true');
    expect(fields[0]).toHaveTextContent('Board9 × 9');
    expect(fields[1]).toHaveTextContent('Points to win11');
  });
});
