import { describe, expect, test } from 'bun:test';
import {
  assignBlank,
  candidateProposal,
  moveDraftTile,
  newCandidate,
  pressCell,
  pressChangesCandidate,
  pressTile,
  rebase,
  recallAll,
  redoEdit,
  shuffleRack,
  swapRackTiles,
  toggleExchange,
  undoEdit,
} from '@libs/word-tiles-client-ts/word-tiles-candidate';
import { parseCell } from '@libs/word-tiles-shared-ts/word-tiles-board';
import {
  encodePosition,
  newPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import { present } from '@pkgs/assert-root-shared-ts/present';

const START = encodePosition(newPosition(2, 'enable1.90ef7a729517'));
const HAND = '11,0,82,98,25,77,69';
const h8 = present(parseCell('h8'), 'h8 cell');
const i8 = present(parseCell('i8'), 'i8 cell');

function placeOn(cells: readonly number[], tiles: readonly number[]) {
  let c = newCandidate(START, HAND);
  cells.forEach((cell, n) => {
    c = pressCell(pressTile(c, present(tiles[n], 'tile')), cell);
  });
  return c;
}

describe('a press that changes nothing', () => {
  test('on an empty square with no tile chosen is not a change', () => {
    expect(pressChangesCandidate(newCandidate(START, HAND), h8)).toBe(false);
  });

  test('with a tile chosen, or on a tentative tile, is a change', () => {
    const chosen = pressTile(newCandidate(START, HAND), 11);
    expect(pressChangesCandidate(chosen, h8)).toBe(true);
    expect(pressChangesCandidate(placeOn([h8], [11]), h8)).toBe(true);
  });
});

describe('the candidate', () => {
  test('placing tiles makes one atomic proposal, in cell order', () => {
    const c = placeOn([i8, h8], [0, 11]);
    expect(candidateProposal(c)).toBe('play:h8=11.i8=0');
  });
  test('a tentative tile pressed again goes back to the rack', () => {
    const c = pressCell(placeOn([h8], [11]), h8);
    expect(c.placed).toEqual([]);
    expect(candidateProposal(c)).toBeNull();
  });
  test('two rack tiles pressed in turn swap places, without placing anything', () => {
    const c = pressTile(pressTile(newCandidate(START, HAND), 11), 69);
    expect(c.order.slice(0, 1)).toEqual([69]);
    expect(c.order.at(-1)).toBe(11);
    expect(c.placed).toEqual([]);
  });
  test('shuffling only reorders the rack', () => {
    const c = shuffleRack(placeOn([h8], [11]), () => 0);
    expect([...c.order].sort((a, b) => a - b)).toEqual(
      HAND.split(',')
        .map(Number)
        .sort((a, b) => a - b)
    );
    expect(c.placed).toHaveLength(1);
  });
  test('undo and redo change only the uncommitted candidate', () => {
    const placed = placeOn([h8, i8], [11, 0]);
    const undone = undoEdit(placed);
    expect(undone.placed).toHaveLength(1);
    expect(redoEdit(undone).placed).toHaveLength(2);
    expect(recallAll(placed).placed).toEqual([]);
  });
  test('an exchange chooses rack tiles instead of placing them', () => {
    let c = toggleExchange(placeOn([h8], [11]));
    expect(c.placed).toEqual([]);
    c = pressTile(pressTile(c, 69), 25);
    expect(candidateProposal(c)).toBe('swap:69.25');
  });
  test('a candidate never carries stale tiles into a later position', () => {
    const c = placeOn([h8, i8], [11, 0]);
    const later = START.replace('|0|0|-', '|1|0|-');
    const board = '.'.repeat(112) + 'X' + '.'.repeat(112);
    const moved = later.replace('.'.repeat(225), board);
    const next = rebase(c, moved, '11,82,98,25,77,69,3');
    expect(next.placed).toEqual([]);
    expect(next.order).toContain(3);
    expect(next.order).not.toContain(0);
  });
});

describe('the blank chooser', () => {
  test('a blank waits for its letter, which can change before submitting', () => {
    let c = placeOn([h8], [98]);
    expect(c.blankAt).toBe(h8);
    expect(candidateProposal(c)).toBeNull();
    c = assignBlank(c, 'E');
    expect(candidateProposal(c)).toBe('play:h8=98E');
    c = pressCell(c, h8);
    c = assignBlank(pressCell(pressTile(c, 98), h8), 'O');
    expect(candidateProposal(c)).toBe('play:h8=98O');
  });
  test('undoing a blank assignment reopens the chooser and blocks submission', () => {
    const assigned = assignBlank(placeOn([h8], [98]), 'O');
    const pending = undoEdit(assigned);
    expect(pending.blankAt).toBe(h8);
    expect(candidateProposal(pending)).toBeNull();

    const cancelled = pressCell(pending, h8);
    expect(cancelled.blankAt).toBeNull();
    expect(cancelled.placed).toEqual([]);
    expect(pressTile(cancelled, 98).selected).toBe(98);

    const restoredPending = redoEdit(undoEdit(pending));
    expect(restoredPending.blankAt).toBe(h8);
    expect(candidateProposal(restoredPending)).toBeNull();
    const restoredAssignment = redoEdit(restoredPending);
    expect(restoredAssignment.blankAt).toBeNull();
    expect(candidateProposal(restoredAssignment)).toBe('play:h8=98O');
  });
  test('undoing a blank assignment during an exchange blocks confirmation', () => {
    const assigned = assignBlank(placeOn([h8], [98]), 'O');
    const exchanging = pressTile(toggleExchange(assigned), 11);
    expect(candidateProposal(exchanging)).toBe('swap:11');

    const pending = undoEdit(undoEdit(exchanging));
    expect(pending.blankAt).toBe(h8);
    expect(pending.exchange).toEqual([11]);
    expect(candidateProposal(pending)).toBeNull();
  });
});

test('a rack drop swaps only held tiles and leaves the draft and its history intact', () => {
  const c = pressTile(placeOn([h8], [11]), 25);
  const swapped = swapRackTiles(c, 0, 69);
  expect(swapped.order).toEqual([11, 69, 82, 98, 25, 77, 0]);
  expect(swapped.selected).toBeNull();
  expect(swapped.placed).toBe(c.placed);
  expect(swapped.undo).toBe(c.undo);
  expect(swapRackTiles(c, 11, 69)).toBe(c);
  expect(swapRackTiles(c, 69, 11)).toBe(c);
  expect(swapRackTiles(c, 69, 69)).toBe(c);
  expect(swapRackTiles(c, 69, 999)).toBe(c);
  const exchange = toggleExchange(c);
  expect(swapRackTiles(exchange, 0, 69)).toBe(exchange);
  const blank = placeOn([h8], [98]);
  expect(swapRackTiles(blank, 0, 69)).toBe(blank);
});

test('a drag moves a blank in one edit, preserving its assignment and restoring the original square on undo', () => {
  const initial = assignBlank(placeOn([h8], [98]), 'Q');
  const moved = moveDraftTile(initial, 'h8', 'i8');
  expect(moved.placed).toEqual([{ cell: i8, tile: 98, assigned: 'Q' }]);
  const restored = undoEdit(moved);
  expect(restored.placed).toEqual(initial.placed);
  expect(restored.blankAt).toBeNull();
  expect(moveDraftTile(moved, 'i8', null).placed).toEqual([]);
  expect(pressTile(moved, 98).placed).toEqual([]);
});

test('dragging off board, over another tile or from a stale source leaves the draft alone', () => {
  const initial = placeOn([h8, i8], [11, 0]);
  for (const [from, to] of [
    ['h8', 'i8'],
    ['h8', 'o16'],
    ['h8', 'h8'],
    ['j8', 'k8'],
  ] as const)
    expect(moveDraftTile(initial, from, to)).toBe(initial);
});
