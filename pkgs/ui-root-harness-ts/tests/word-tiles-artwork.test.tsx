import { afterEach, expect, test } from 'bun:test';
import WordTileBoardExample from '@pkgs/game-board-ui-client-ts/word-tile-board/word-tile-board.example';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import paint from '@pkgs/game-ui-client-ts/game-tile/game-tile.module.css';
import { cleanup } from '@solidjs/testing-library';
import { renderUi } from './render';

afterEach(cleanup);

test('Word Tiles artwork stays decorative and resolves its own materials beside another icon', () => {
  const { container } = renderUi(() => (
    <>
      <GameTile motif="letters" size="md" />
      <GameTile motif="letters" size="hero" />
    </>
  ));
  const icons = container.querySelectorAll('[data-component="GameTile"]');
  expect(icons).toHaveLength(2);
  const ids = new Set<string>();
  for (const icon of icons) {
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon.querySelector('svg')?.textContent).toBe('C3A1T1');
    for (const gradient of icon.querySelectorAll('linearGradient')) {
      expect(ids.has(gradient.id)).toBe(false);
      ids.add(gradient.id);
    }
    for (const piece of icon.querySelectorAll('[fill^="url(#"]')) {
      const id = piece.getAttribute('fill')?.slice(5, -1);
      expect(icon.querySelector(`[id="${id}"]`)).not.toBeNull();
    }
  }
});

test('Word Tiles artwork, board and rack share their palette and square geometry', () => {
  const { container } = renderUi(() => (
    <>
      <WordTileBoardExample />
      <GameTile motif="letters" />
    </>
  ));
  for (const selector of [
    '[data-component="WordTileBoard"]',
    '[data-component="TileRack"]',
    '[data-motif="letters"] svg > g',
  ]) {
    expect(container.querySelector(selector)).toHaveClass(
      paint['wordSurface'] ?? ''
    );
  }
  const art = container.querySelector('[data-motif="letters"]');
  expect(art?.querySelectorAll('rect[data-state]')).toHaveLength(9);
  for (const kind of [
    '[data-state="committed"]',
    ...['DL', 'DW', 'TL', 'TW'].map((bonus) => `[data-square="${bonus}"]`),
  ]) {
    expect(art?.querySelector(kind)).toHaveClass(paint['wordSquare'] ?? '');
    expect(container.querySelector(`[data-cell]${kind}`)).toHaveClass(
      paint['wordSquare'] ?? ''
    );
  }
});
