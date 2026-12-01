import { afterEach, expect, test } from 'bun:test';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import { cleanup, render } from '@solidjs/testing-library';

afterEach(cleanup);

test('Pong row and menu artwork retain their own material references together', () => {
  const view = render(() => (
    <>
      <GameTile motif="court" size="md" />
      <GameTile motif="court" size="hero" />
    </>
  ));
  const ids = Array.from(
    view.container.querySelectorAll('[id]'),
    (node) => node.id
  );
  expect(new Set(ids).size).toBe(ids.length);
  const tiles = view.container.querySelectorAll('[data-component="GameTile"]');
  expect(tiles).toHaveLength(2);
  for (const tile of tiles) {
    expect(tile).toHaveAttribute('aria-hidden', 'true');
    for (const paint of tile.querySelectorAll('[fill^="url(#"]')) {
      const reference = paint.getAttribute('fill')?.slice(5, -1) ?? '';
      expect(reference).not.toBe('');
      expect(
        Array.from(tile.querySelectorAll('[id]'), (node) => node.id)
      ).toContain(reference);
    }
  }
});
