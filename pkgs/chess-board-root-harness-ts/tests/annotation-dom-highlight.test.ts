import { expect, test } from 'bun:test';
import { readAnnotationDom } from '@pkgs/chess-board-root-harness-ts/annotation-dom';

function hostWithHighlight(token: string, color: string) {
  const host = document.createElement('div');
  const squares = document.createElement('div');
  squares.setAttribute('data-testid', 'example-board-layer-squares');
  const cell = document.createElement('div');
  cell.style.setProperty('--cell-highlight', color);
  cell.textContent = `⟦${token}⟧`;
  squares.append(cell);
  host.append(squares);
  return host;
}

// regression: annotation-reader-highlight-custom-property
test('a square highlight reports the color the board hands its stylesheet', () => {
  const fill = readAnnotationDom(hostWithHighlight('highlight@d5', 'blue'));
  expect(fill.highlights).toEqual([
    { token: 'highlight@d5', color: 'blue', ring: '' },
  ]);
});

test('a ringed highlight reports its ring color', () => {
  const ring = readAnnotationDom(
    hostWithHighlight('highlight:ring@e4', 'gold')
  );
  expect(ring.highlights).toEqual([
    { token: 'highlight:ring@e4', color: 'gold', ring: 'gold' },
  ]);
});
