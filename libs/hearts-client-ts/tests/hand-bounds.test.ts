import { expect, test } from 'bun:test';
import {
  assertHeartsContextBounds,
  assertHeartsHandBounds,
  assertHeartsPassingBounds,
  assertHeartsSeatBounds,
  assertHeartsSeatRow,
} from '@libs/hearts-client-ts/hearts-hand-bounds.checks';

// regression: hearts-phone-hand-below-viewport
test('the 390x844 hand cannot put its lower row below the viewport', () => {
  const lowerCard = {
    left: 146,
    top: 801,
    right: 192,
    bottom: 865,
    width: 46,
    height: 64,
  };
  expect(() =>
    assertHeartsHandBounds([lowerCard], { width: 390, height: 844 })
  ).toThrow('outside');
  const hand = Array.from({ length: 13 }, (_, index) => ({
    left: 20 + (index % 7) * 50,
    right: 66 + (index % 7) * 50,
    top: 650 + Math.floor(index / 7) * 76,
    bottom: 714 + Math.floor(index / 7) * 76,
    width: 46,
    height: 64,
  }));
  expect(() =>
    assertHeartsHandBounds(hand, { width: 390, height: 844 })
  ).not.toThrow();
});

// regression: hearts-initial-deal-action-outside-viewport
test('390x844 initial passing checks the action and table as well as all 13 cards', () => {
  const cards = Array.from({ length: 13 }, (_, index) => ({
    left: 20 + (index % 7) * 50,
    right: 66 + (index % 7) * 50,
    top: 650 + Math.floor(index / 7) * 76,
    bottom: 714 + Math.floor(index / 7) * 76,
    width: 46,
    height: 64,
  }));
  const context = {
    left: 16,
    right: 374,
    top: 165,
    bottom: 405,
    width: 358,
    height: 240,
  };
  const action = {
    left: 270,
    right: 374,
    top: 820,
    bottom: 864,
    width: 104,
    height: 44,
  };
  const phone = { width: 390, height: 844 };
  expect(() => assertHeartsHandBounds(cards, phone)).not.toThrow();
  expect(() =>
    assertHeartsPassingBounds(cards, context, action, phone)
  ).toThrow('outside');
  const visibleAction = { ...action, top: 800, bottom: 844 };
  expect(() =>
    assertHeartsPassingBounds(cards, context, visibleAction, phone)
  ).not.toThrow();
  expect(() =>
    assertHeartsPassingBounds(cards.slice(1), context, visibleAction, phone)
  ).toThrow('13-card');
});

// regression: hearts-phone-trick-seat-mismatch
test('a phone trick card belongs beside its player, not a separate compass', () => {
  const seat = {
    left: 24,
    right: 192,
    top: 174,
    bottom: 294,
    width: 168,
    height: 120,
  };
  const compass = {
    left: 175,
    right: 215,
    top: 325,
    bottom: 381,
    width: 40,
    height: 56,
  };
  expect(() => assertHeartsSeatRow(seat, compass, 'left')).toThrow(
    'named player'
  );
  expect(() =>
    assertHeartsSeatRow(
      seat,
      {
        ...compass,
        left: 200,
        right: 240,
        top: 180,
        bottom: 236,
      },
      'left'
    )
  ).not.toThrow();
});

// regression: hearts-phone-player-stack-crowds-hand
test('the literal round-4 390px passing context cannot consume 342px above the hand', () => {
  const context = {
    left: 16,
    right: 374,
    top: 165,
    bottom: 507,
    width: 358,
    height: 342,
  };
  expect(() => assertHeartsContextBounds(context)).toThrow('crowds the hand');
  expect(() =>
    assertHeartsContextBounds({ ...context, bottom: 421, height: 256 })
  ).not.toThrow();
});

const box = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
  width: right - left,
  height: bottom - top,
});

// regression: hearts-phone-table-seats-overlap
test('the literal 390x844 bot table cannot lay a seat over another seat or the trick', () => {
  const felt = box(4, 179, 386, 435);
  // As drawn in a game against three bots, the first trick under way: the
  // felt was pinned at 256px and its middle row squeezed to 66px.
  const trick = [
    box(177, 289, 213, 339.4),
    box(129, 259.8, 165, 310.2),
    box(177, 230.6, 213, 281),
    box(225, 259.8, 261, 310.2),
  ];
  const south = {
    position: 'bottom',
    plate: box(67, 324, 323, 430),
    // The name broke over three lines inside a word.
    parts: [box(81, 330, 156, 396), box(109, 400, 161, 424)],
  };
  const west = {
    position: 'left',
    plate: box(13, 254, 121, 320),
    // The name stood over North's plate, `Deal points 0` over South's.
    parts: [box(19.5, 233, 114.5, 255), box(31.5, 323, 102.5, 341)],
  };
  const north = {
    position: 'top',
    plate: box(67, 184, 323, 250),
    parts: [box(87.5, 192, 182.5, 214), box(201, 226, 272, 244)],
  };
  const east = {
    position: 'right',
    plate: box(269, 254, 377, 320),
    parts: [box(275.5, 233, 370.5, 255), box(287.5, 323, 358.5, 341)],
  };
  expect(() => assertHeartsSeatBounds(felt, [south], [])).not.toThrow();
  expect(() => assertHeartsSeatBounds(felt, [west], [])).toThrow(
    'left seat draws outside its plate'
  );
  expect(() => assertHeartsSeatBounds(felt, [north], trick)).toThrow(
    'top seat covers the trick'
  );
  expect(() => assertHeartsSeatBounds(felt, [east], trick)).toThrow(
    'right seat draws outside its plate'
  );
  // South took a trick: `Took it` hung under its card, over its own name.
  const taken = box(13, 362, 377, 430);
  expect(() =>
    assertHeartsSeatBounds(
      felt,
      [{ position: 'bottom', plate: taken, parts: [] }],
      [box(173, 360.4, 217, 377.2)]
    )
  ).toThrow('bottom seat covers the trick');
  // The same table once every row holds what it draws.
  const fitted = [
    {
      position: 'bottom',
      plate: box(13, 378, 377, 430),
      parts: [box(63.5, 380, 210.5, 400), box(292, 412, 363, 428)],
    },
    {
      position: 'left',
      plate: box(13, 240, 121, 374),
      parts: [box(19.5, 257, 114.5, 277), box(31.5, 341, 102.5, 357)],
    },
    {
      position: 'top',
      plate: box(13, 184, 377, 236),
      parts: [box(106, 186, 201, 206), box(292, 218, 363, 234)],
    },
    {
      position: 'right',
      plate: box(269, 240, 377, 374),
      parts: [box(275.5, 257, 370.5, 277), box(287.5, 341, 358.5, 357)],
    },
  ];
  const played = [
    box(177, 309, 213, 359.4),
    box(129, 279.8, 165, 330.2),
    box(177, 250.6, 213, 301),
    box(225, 279.8, 261, 330.2),
  ];
  expect(() => assertHeartsSeatBounds(felt, fitted, played)).not.toThrow();
  expect(() =>
    assertHeartsSeatBounds(
      felt,
      [{ position: 'bottom', plate: taken, parts: [] }],
      [box(222, 334.6, 266, 351.4)]
    )
  ).not.toThrow();
  // Two plates that share ground are refused by name.
  expect(() =>
    assertHeartsSeatBounds(
      felt,
      [
        { position: 'top', plate: box(13, 184, 377, 250), parts: [] },
        { position: 'left', plate: box(13, 240, 121, 374), parts: [] },
      ],
      []
    )
  ).toThrow('top and left seats overlap');
});
