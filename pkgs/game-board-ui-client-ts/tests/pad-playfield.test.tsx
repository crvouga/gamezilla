import { afterEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PadPlayfield } from '@pkgs/game-board-ui-client-ts/direction-pad';
import { cleanup, render } from '@solidjs/testing-library';

afterEach(cleanup);

const read = (path: string) =>
  readFileSync(join(import.meta.dir, '../src', path), 'utf8');

test('the board takes the first slot and the controls the second', () => {
  const view = render(() => (
    <PadPlayfield
      testId="playfield"
      board={<div data-testid="board" />}
      controls={<div data-testid="controls" />}
    />
  ));
  const root = view.getByTestId('playfield');
  expect(root.dataset['component']).toBe('PadPlayfield');
  const slots = [...root.querySelectorAll('[data-playfield-slot]')];
  expect(slots.map((slot) => slot.getAttribute('data-playfield-slot'))).toEqual(
    ['board', 'controls']
  );
  expect(slots[0]?.contains(view.getByTestId('board'))).toBe(true);
  expect(slots[1]?.contains(view.getByTestId('controls'))).toBe(true);
});

test('the board slot gives its board the whole box and the wide room puts the pad beside it', () => {
  const sheet = read('direction-pad/direction-pad.module.css');
  expect(sheet).toMatch(/\.board \{[^}]*container-type: size;/);
  expect(sheet).toMatch(/\.board \{[^}]*\n  height: 100%;/);
  expect(sheet).not.toMatch(/\.board \{[^}]*\n  min-height:/);
  expect(sheet).toMatch(
    /\.board > \* \{\s*--board-fit-block-size: 100cqh;\s*\}/
  );
  expect(sheet).toMatch(
    /@container playfield \(min-width: 44rem\) \{[^@]*grid-template-columns: minmax\(0, 1fr\) 15rem;/
  );
});

test('a filled tile board is sized by the room it is given, not by a tile cap', () => {
  const sheet = read('tile-board/tile-board.module.css');
  const fill = /\.board\[data-size="fill"\] \{([^}]*)\}/.exec(sheet)?.[1] ?? '';
  expect(fill).toContain('var(--board-fit-block-size');
  expect(fill).not.toMatch(/\d+rem\s*\)?\s*\*?\s*var\(--tile-board-columns\)/);
});
