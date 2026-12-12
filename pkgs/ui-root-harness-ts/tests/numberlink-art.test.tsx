import { expect, test } from 'bun:test';
import { PathGridBoard } from '@pkgs/game-board-ui-client-ts/path-grid-board';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import { cssOf, mustQuery, renderUi } from './render';

test('the paths tile is a solved miniature of the live path grid', () => {
  const lines = [
    { id: '1', cells: [0, 3, 6, 7], tone: 'orange', connected: true },
    { id: '2', cells: [2, 1, 4, 5, 8], tone: 'purple', connected: true },
  ] as const;
  const endpoints = lines.flatMap(({ id, cells, tone }) =>
    [cells[0], ...cells.slice(-1)].map((cell) => ({
      cell,
      label: id,
      tone,
      connected: true,
    }))
  );
  const view = renderUi(() => (
    <>
      <GameTile motif="paths" />
      <PathGridBoard
        columns={3}
        rows={3}
        label="Miniature"
        testId="board"
        cellLabel={String}
        endpoints={endpoints}
        lines={lines}
      />
    </>
  ));
  try {
    const tile = '[data-motif="paths"]';
    const board = view.getByTestId('board');
    const canvas = mustQuery(`${tile} rect`).getAttribute('fill');
    expect(cssOf(board)).toContain(`--path-canvas:${canvas}`);
    const radius = Number(mustQuery(`${tile} circle`).getAttribute('r'));
    expect(cssOf(board)).toContain(`--path-diameter:${radius * 2}%`);
    const routes = mustQuery(tile).querySelectorAll('polyline');
    expect(routes.length).toBe(lines.length);
    for (const [index, route] of [...routes].entries()) {
      const live = mustQuery(`[data-path="${index + 1}"]`);
      for (const attr of ['stroke-width', 'points']) {
        expect(route.getAttribute(attr)).toBe(live.getAttribute(attr));
      }
      const color = route.getAttribute('stroke');
      expect(cssOf(mustQuery(`[data-tone="${lines[index]?.tone}"]`))).toContain(
        `--path-color:${color}`
      );
      expect(route.parentElement?.textContent).toBe('');
      expect(
        route.parentElement?.querySelectorAll(`path[data-digit="${index + 1}"]`)
      ).toHaveLength(2);
    }
  } finally {
    view.unmount();
  }
});
