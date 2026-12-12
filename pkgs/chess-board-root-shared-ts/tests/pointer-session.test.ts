import { describe, expect, it, mock } from 'bun:test';
import { chessGameRules } from '@pkgs/chess-board-core-shared-ts/board-rules';
import { ChessGame } from '@pkgs/chess-board-core-shared-ts/game';
import {
  BoardInteraction,
  type BoardInteractionSnapshot,
} from '@pkgs/chess-board-core-shared-ts/interaction';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';
import {
  createPointerSession,
  MOUSE_DRAG_THRESHOLD_PX,
  type PointerSessionInteraction,
  TOUCH_DRAG_THRESHOLD_PX,
} from '@pkgs/chess-board-root-shared-ts/pointer-session';

function fakeInteraction(owns = true): PointerSessionInteraction {
  let selected: Square | null = null;
  let dragFrom: Square | null = null;
  return {
    getSnapshot: (): BoardInteractionSnapshot => ({
      interactive: true,
      selected,
      dragFrom,
      pendingPromotion: null,
      premove: null,
      premves: [],
      legalTargets: [],
    }),
    beginDrag: (sq: Square) => {
      if (!owns) return false;
      dragFrom = sq;
      selected = null;
      return true;
    },
    canDrag: () => owns,
    cancelDrag: () => {
      dragFrom = null;
    },
    drop: mock((_from: Square, _to: Square) => {
      dragFrom = null;
      return { kind: 'illegal' as const };
    }),
    tap: mock((sq: Square) => {
      selected = selected === sq ? null : sq;
    }),
  };
}

describe('createPointerSession', () => {
  it('picks an owned piece up on press, before any movement', () => {
    const interaction = fakeInteraction();
    const session = createPointerSession(interaction);
    session.down('e2', 100, 100, 'mouse');
    expect(session.state().kind).toBe('drag');
    expect(interaction.getSnapshot().dragFrom).toBe('e2');
  });

  it('a release before the threshold is a tap on the pressed square, wherever it lands', () => {
    const interaction = fakeInteraction();
    const session = createPointerSession(interaction);
    session.down('e2', 100, 100, 'mouse');
    expect(session.move(100 + MOUSE_DRAG_THRESHOLD_PX - 1, 100)).toBe(false);
    session.up('f2');
    expect(interaction.drop).not.toHaveBeenCalled();
    expect(interaction.tap).toHaveBeenCalledWith('e2');
    expect(session.state().kind).toBe('idle');
  });

  it('past the mouse threshold a release drops', () => {
    const interaction = fakeInteraction();
    const session = createPointerSession(interaction);
    session.down('e2', 100, 100, 'mouse');
    expect(session.move(100 + MOUSE_DRAG_THRESHOLD_PX + 1, 100)).toBe(true);
    expect(session.move(100 + MOUSE_DRAG_THRESHOLD_PX + 9, 100)).toBe(false);
    session.up('e4');
    expect(interaction.drop).toHaveBeenCalledWith('e2', 'e4');
  });

  it('uses a larger threshold for touch pointers', () => {
    const interaction = fakeInteraction();
    const session = createPointerSession(interaction);
    session.down('e2', 100, 100, 'touch');
    expect(session.move(100 + MOUSE_DRAG_THRESHOLD_PX + 1, 100)).toBe(false);
    session.up('e3');
    expect(interaction.drop).not.toHaveBeenCalled();
    session.down('e2', 100, 100, 'touch');
    expect(session.move(100 + TOUCH_DRAG_THRESHOLD_PX + 1, 100)).toBe(true);
    session.up('e3');
    expect(interaction.drop).toHaveBeenCalledWith('e2', 'e3');
  });

  it('a traveled drag released on its own square abandons the move', () => {
    // regression: chessboard-abandoned-drop-selection
    const interaction = fakeInteraction();
    const session = createPointerSession(interaction);
    session.down('e2', 10, 10, 'mouse');
    session.move(10 + MOUSE_DRAG_THRESHOLD_PX + 1, 10);
    session.up('e2');
    expect(interaction.tap).not.toHaveBeenCalled();
    expect(interaction.getSnapshot().selected).toBeNull();
    expect(session.state().kind).toBe('idle');
  });

  it('taps non-owned presses on release', () => {
    const interaction = fakeInteraction(false);
    const session = createPointerSession(interaction);
    session.down('e7', 0, 0, 'mouse');
    expect(session.state().kind).toBe('press');
    session.up('e7');
    expect(interaction.tap).toHaveBeenCalledWith('e7');
  });
});

describe('createPointerSession castling', () => {
  const fen = '4k3/8/8/8/8/8/7R/4K2R w K - 0 1';

  it('requires the participating rook when castling by a rook drop', () => {
    const game = new ChessGame(fen);
    const onApplied = mock();
    const interaction = new BoardInteraction(chessGameRules(game), {
      onApplied,
    });
    const session = createPointerSession(interaction);

    session.down('e1');
    session.move(MOUSE_DRAG_THRESHOLD_PX + 1, 0);
    session.up('h2');
    expect(onApplied).not.toHaveBeenCalled();
    expect(game.getSnapshot().fen).toBe(fen);

    session.down('e1');
    session.move(MOUSE_DRAG_THRESHOLD_PX + 1, 0);
    session.up('h1');
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(game.getSnapshot().lastMove).toEqual({
      from: 'e1',
      to: 'g1',
      san: 'O-O',
      castle: { rookFrom: 'h1', rookTo: 'f1' },
    });
  });

  it('castles when clicking the king and then its destination', () => {
    const game = new ChessGame(fen);
    const onApplied = mock();
    const interaction = new BoardInteraction(chessGameRules(game), {
      onApplied,
    });
    const session = createPointerSession(interaction);

    session.down('e1');
    session.up('e1');
    session.down('g1');
    session.up('g1');
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(game.getSnapshot().lastMove?.san).toBe('O-O');
  });
});
