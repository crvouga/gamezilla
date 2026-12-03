import { afterEach, expect, test } from 'bun:test';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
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
    expect(icon.querySelector('svg')?.textContent).toContain('A');
    expect(icon.querySelector('svg')?.textContent).toContain('Z');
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
