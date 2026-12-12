import { describe, expect, test } from 'bun:test';
import {
  type Card,
  cardPoints,
  DEAL_POINTS,
  suitOf,
} from '@libs/hearts-shared-ts/hearts-cards';
import {
  readHidden,
  twoOfClubsSeat,
} from '@libs/hearts-shared-ts/hearts-hidden';
import {
  decodeHearts,
  encodeHearts,
  type HeartsPosition,
} from '@libs/hearts-shared-ts/hearts-position';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import {
  seatToPlay,
  takenPoints,
  tricksOf,
} from '@libs/hearts-shared-ts/hearts-tricks';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { DealtHandsRules } from '@pkgs/turn-game-shared-ts/game-rules';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import fc from 'fast-check';

type Play = DealtHandsRules['resolve'];
type Table = { readonly position: string; readonly hidden: string };

const hands = present(heartsRules.hands, 'heartsRules.hands');
const seeds = fc.integer({ min: 1, max: 2 ** 31 - 1 });
const must = (holds: boolean, problem: string): void => {
  if (!holds) throw new Error(problem);
};

function singleDeal(random: () => number): Table {
  const hidden = hands.deal(heartsRules.initial(), random);
  const position = encodeHearts({
    format: 'single',
    deal: 1,
    phase: 'play',
    scores: [0, 0, 0, 0],
    lead: twoOfClubsSeat(present(readHidden(hidden), 'the deal')),
    plays: [],
    last: null,
  });
  return { position, hidden };
}

function checkFollowing(
  position: HeartsPosition,
  held: readonly Card[],
  accepted: readonly Card[]
): boolean {
  const inTrick = position.plays.length % 4;
  if (inTrick === 0) return false;
  const led = suitOf(present(position.plays.at(-inTrick), 'the led card'));
  const following = held.filter((card) => suitOf(card) === led);
  if (following.length === 0) return false;
  must(
    accepted.join() === following.join(),
    `accepted ${accepted.join()} while holding ${following.join()}`
  );
  return following.length < held.length;
}

function checkPlayedPointsRefused(
  play: Play,
  table: Table,
  position: HeartsPosition
): void {
  for (const card of position.plays.filter((played) => cardPoints(played) > 0))
    must(
      'refusal' in play(table.position, card, table.hidden),
      `${card} was accepted a second time`
    );
}

function checkScoredOnce(finished: HeartsPosition): void {
  const scored = tricksOf(finished)
    .flatMap((trick) => trick.cards)
    .filter((card) => cardPoints(card) > 0);
  must(new Set(scored).size === scored.length, 'a penalty card scored twice');
  const taken = takenPoints(finished).reduce((a, b) => a + b, 0);
  must(taken === DEAL_POINTS, `the tricks held ${taken} points`);
  const total = finished.scores.reduce((a, b) => a + b, 0);
  must(
    total === DEAL_POINTS || total === 3 * DEAL_POINTS,
    `the deal scored ${total} points`
  );
}

function playCard(
  play: Play,
  table: Table,
  random: () => number
): { readonly table: Table; readonly hadToFollow: boolean } {
  const position = present(decodeHearts(table.position), 'the position');
  const seat = present(seatToPlay(position), 'the seat to play');
  const held = present(readHidden(table.hidden)?.hands[seat], 'the hand');
  const accepted = held.filter(
    (card) => !('refusal' in play(table.position, card, table.hidden))
  );
  const hadToFollow = checkFollowing(position, held, accepted);
  checkPlayedPointsRefused(play, table, position);
  const card = present(
    accepted[Math.floor(random() * accepted.length)],
    'a card that may be played'
  );
  const resolved = play(table.position, card, table.hidden);
  if ('refusal' in resolved) throw new Error(`${card}: ${resolved.refusal}`);
  const next = present(
    heartsRules.play(table.position, resolved.action, '', []),
    'the next position'
  );
  return {
    table: { position: next.position, hidden: resolved.hidden },
    hadToFollow,
  };
}

function checkDeal(play: Play, seed: number): void {
  const rng = createSeededRng(seed);
  let table = singleDeal(rng.random);
  let followed = 0;
  for (let n = 0; n < 52; n += 1) {
    const step = playCard(play, table, rng.random);
    table = step.table;
    if (step.hadToFollow) followed += 1;
  }
  const finished = present(decodeHearts(table.position), 'the finished deal');
  must(finished.phase === 'done', 'the deal did not finish');
  must(followed > 0, 'no off-suit card was ever tried against a led suit');
  checkScoredOnce(finished);
}

function checkFollowSuit(play: Play): void {
  assertProperty(
    'follow suit and score each penalty card once',
    fc.property(seeds, (seed) => checkDeal(play, seed)),
    { numRuns: 100, endOnFailure: true, includeErrorInReport: true }
  );
}

const acceptsOffSuit: Play = (position, card, hidden) => {
  const real = hands.resolve(position, card, hidden);
  return 'refusal' in real && real.refusal === 'follow suit'
    ? { action: card, hidden }
    : real;
};

describe('Hearts follow suit', () => {
  test('generated deals make a player follow the led suit and score each penalty card once', () => {
    checkFollowSuit(hands.resolve);
  }, 15_000);

  test('the same check rejects rules that accept an off-suit card from a hand holding the led suit', () => {
    expect(() => checkFollowSuit(acceptsOffSuit)).toThrow('while holding');
  });
});
