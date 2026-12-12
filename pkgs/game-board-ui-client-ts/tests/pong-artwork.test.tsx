import { afterEach, expect, test } from 'bun:test';
import { PaddleCourt } from '@pkgs/game-board-ui-client-ts/paddle-court';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import { cleanup, render } from '@solidjs/testing-library';

afterEach(cleanup);

function markings(root: Element) {
  return Array.from(root.querySelectorAll('svg svg path'), (path) => [
    path.getAttribute('d'),
    path.getAttribute('fill'),
    path.getAttribute('stroke'),
    path.getAttribute('transform'),
  ]);
}

function renderCourtArt() {
  return render(() => (
    <>
      <PaddleCourt
        width={1200}
        height={800}
        label="Court"
        instructionsId="help"
        testId="live"
        controlled={[]}
        enabled={false}
        onDirection={() => {}}
        onTarget={() => {}}
        onRelease={() => {}}
        paddles={[
          {
            side: 'first',
            x: 64,
            y: 400,
            width: 18,
            height: 144,
            color: 'player1',
          },
          {
            side: 'second',
            x: 1136,
            y: 400,
            width: 18,
            height: 144,
            color: 'player2',
          },
        ]}
        ball={{ x: 600, y: 400, size: 20 }}
      />
      <GameTile motif="court" size="md" />
      <GameTile motif="court" size="hero" />
    </>
  ));
}

test('Pong miniatures share the live rails, service mark, seat colours and ball', () => {
  const view = renderCourtArt();
  const live = view.getByTestId('live-drawing');
  const tiles = view.container.querySelectorAll('[data-component="GameTile"]');
  expect(tiles).toHaveLength(2);
  expect(markings(live).length).toBeGreaterThan(0);
  for (const tile of tiles) {
    expect(tile).toHaveAttribute('aria-hidden', 'true');
    expect(
      tile.querySelector('defs,filter,linearGradient,radialGradient')
    ).toBeNull();
    expect(tile.querySelector('[data-game-surface]')).toHaveAttribute(
      'data-game-surface',
      view.getByRole('application').getAttribute('data-game-surface')
    );
    expect(markings(tile)).toEqual(markings(live));
    for (const [side, color] of [
      ['first', 'player1'],
      ['second', 'player2'],
    ] as const) {
      const paddle = tile.querySelector(`rect[data-color="${color}"]`);
      const actual = view.getByTestId(`live-${side}-paddle`);
      expect(paddle?.getAttribute('fill')).toBe(actual.getAttribute('fill'));
      for (const piece of [actual, paddle]) {
        expect(Number(piece?.getAttribute('rx')) * 2).toBe(
          Number(piece?.getAttribute('width'))
        );
      }
    }
    const ball = tile.querySelector('circle[data-ball-x]');
    for (const attr of ['fill', 'stroke']) {
      expect(ball?.getAttribute(attr)).toBe(
        view.getByTestId('live-ball').getAttribute(attr)
      );
    }
  }
});
