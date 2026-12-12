import { expect, test } from 'bun:test';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { defaultBoardTheme } from '@pkgs/chess-board-root-shared-ts/board-theme';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import { mountBoard } from './board-fixture';

test('the picker prints the live board inks, silhouettes and cuts on the same squares', () => {
  const board = mountBoard();
  const tile = renderWithI18n(() => <GameTile motif="checkered" />);
  try {
    const svg = tile.container.querySelector('svg');
    const theme = defaultBoardTheme();
    for (const color of [theme.darkSquare, theme.lightSquare]) {
      expect(svg?.querySelector(`rect[fill="${color}"]`)).toBeTruthy();
    }
    for (const square of ['e1', 'b8'] as const) {
      const image = decodeURIComponent(
        board.piece(square).style.backgroundImage
      );
      const paths = [...(svg?.querySelectorAll('g path') ?? [])].filter(
        (path) => image.includes(`d="${path.getAttribute('d')}"`)
      );
      expect(paths).toHaveLength(2);
      const body = paths[0];
      expect(image).toContain(`fill="${body?.getAttribute('fill')}"`);
      expect(image).toContain(
        `stroke="${body?.parentElement?.getAttribute('stroke')}"`
      );
    }
  } finally {
    tile.unmount();
    board.unmount();
  }
});

test('touch drag carries the same figure and only emphasizes visible legal targets', () => {
  for (const highlightLegalMoves of [true, false]) {
    const board = mountBoard({ highlightLegalMoves });
    try {
      board.down({ square: 'g1', pointerType: 'touch' });
      expect(board.avatar().style.backgroundImage).toBe(
        board.piece('g1').style.backgroundImage
      );
      board.move({ square: 'g3', pointerType: 'touch' });
      expect(board.host.querySelector('[data-legal-drop]')).toBeNull();
      board.move({ square: 'f3', pointerType: 'touch' });
      expect(board.host.querySelectorAll('[data-legal-drop]')).toHaveLength(
        highlightLegalMoves ? 1 : 0
      );
      board.up({ square: 'f3', pointerType: 'touch' });
      expect(board.moves).toEqual(['g1f3']);
      expect(board.host.querySelector('[data-legal-drop]')).toBeNull();
    } finally {
      board.unmount();
    }
  }
});
