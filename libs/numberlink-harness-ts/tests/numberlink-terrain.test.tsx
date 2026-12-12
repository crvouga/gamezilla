import { expect, test } from 'bun:test';
import { NumberlinkPlayer } from '@libs/numberlink-client-ts/numberlink-player';
import { crossroads } from '@libs/numberlink-shared-ts/numberlink-crossroads';
import { numberlinkPuzzleContent } from '@libs/numberlink-shared-ts/numberlink-puzzle-content';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderNumberlink } from './numberlink-client-fixture';

test('Grand junction exposes all special cells', () => {
  const view = renderNumberlink(() => (
    <NumberlinkPlayer
      definition={crossroads.puzzles[7]?.definition ?? ''}
      state='{"paths":[]}'
      disabled={false}
      onAction={() => undefined}
    />
  ));
  try {
    const board = view.getByTestId('numberlink-board');
    expect(board.querySelectorAll('[data-portal]').length).toBe(2);
    expect(board.querySelectorAll('[data-bridge]').length).toBe(1);
  } finally {
    view.unmount();
  }
});

function play(index: number) {
  const definition = crossroads.puzzles[index]?.definition ?? '';
  const [state, setState] = createSignal('{"paths":[]}');
  const act = (action: string) => {
    const result = numberlinkPuzzleContent.rules.apply(
      definition,
      state(),
      action
    );
    if (!result.accepted) throw new Error('Player sent an illegal path');
    setState(result.state);
  };
  const view = renderNumberlink(() => (
    <NumberlinkPlayer
      definition={definition}
      state={state()}
      disabled={false}
      onAction={act}
    />
  ));
  const board = view.getByTestId('numberlink-board');
  const cell = (n: number) => view.getByTestId(`numberlink-board-cell-${n}`);
  const key = (n: number, key: string) => {
    fireEvent.keyDown(cell(n), { key });
    flush();
  };
  return {
    view,
    board,
    state,
    key,
    cell,
    solved: () => numberlinkPuzzleContent.rules.complete(definition, state()),
  };
}

test('fast diagonals reverse through a hex bridge without removing a different lane', () => {
  const f = play(5);
  try {
    f.board.getBoundingClientRect = () =>
      new DOMRect(0, 0, 350, (1000 * Math.sqrt(3)) / 6);
    const send = (type: string, x: number, row: number) => {
      fireEvent(
        f.board,
        new PointerEvent(type, {
          pointerId: 3,
          button: 0,
          isPrimary: true,
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: (row + 2 / 3) * 50 * Math.sqrt(3),
        })
      );
      flush();
    };
    send('pointerdown', 100, 1);
    send('pointerup', 300, 1);
    const before = f.state();
    send('pointerdown', 150, 0);
    send('pointermove', 250, 2);
    send('pointermove', 150, 0);
    send('pointerup', 150, 0);
    expect(f.state()).toBe(before);
    send('pointerdown', 150, 0);
    send('pointerup', 250, 2);
    send('pointerdown', 250, 0);
    send('pointerup', 150, 2);
    expect(f.solved()).toBe(true);
  } finally {
    f.view.unmount();
  }
});

test('keyboard focus follows a portal and cancellation restores both halves', () => {
  const f = play(4);
  try {
    fireEvent.click(f.cell(3), { detail: 0 });
    flush();
    f.key(3, 'ArrowLeft');
    f.key(2, 'ArrowLeft');
    expect(document.activeElement).toBe(f.cell(10));
    expect(f.board.querySelectorAll('[data-path="B"]').length).toBe(2);
    f.key(10, 'Escape');
    expect(f.board.querySelector('[data-path]')).toBeNull();
  } finally {
    f.view.unmount();
  }
});
