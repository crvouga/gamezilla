import { describe, test } from 'bun:test';
import { heartsBots } from '@libs/hearts-shared-ts/hearts-bot';
import {
  type Card,
  DECK,
  isCard,
  parseCards,
} from '@libs/hearts-shared-ts/hearts-cards';
import {
  decodeHearts,
  seatOfSide,
} from '@libs/hearts-shared-ts/hearts-position';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import {
  cardRefusal,
  legalCards,
  takenPoints,
  tricksOf,
} from '@libs/hearts-shared-ts/hearts-tricks';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import fc from 'fast-check';
import {
  dealtTable,
  finished,
  HEARTS_SIDES,
  handOf,
  pass,
  pendingPasses,
  play,
  type Table,
  turn,
} from './hearts-table';

const must = (holds: boolean, problem: string): void => {
  if (!holds) throw new Error(problem);
};
const seeds = fc.integer({ min: 1, max: 2 ** 31 - 1 });

function cardOf(action: string): Card {
  const card = action.slice(0, 2);
  if (!isCard(card)) throw new Error(`${action} is not a card`);
  return card;
}

function isProposed(
  table: Table,
  side: GameSide,
  choice: string | null
): boolean {
  if (choice === null) return false;
  return present(heartsRules.hands, 'heartsRules.hands')
    .proposals(table.position, handOf(table, side))
    .includes(choice);
}

function strangersRefused(before: Table, strangers: readonly string[]): void {
  const mover = turn(before);
  for (const stranger of strangers) {
    const probe = snapshot(before);
    const legal = present(heartsRules.hands, 'heartsRules.hands').proposals(
      probe.position,
      handOf(probe, mover)
    );
    const accepted = play(probe, stranger);
    must(
      accepted === legal.includes(stranger),
      `${stranger} accepted against its legality`
    );
    if (!accepted)
      must(
        probe.position === before.position &&
          probe.hidden === before.hidden &&
          probe.actions.length === before.actions.length,
        'a refused card changed the table'
      );
  }
}

function conserved(table: Table): void {
  const position = present(
    decodeHearts(table.position),
    'decodeHearts(table.position)'
  );
  if (position.phase === 'done') return;
  const held = HEARTS_SIDES.flatMap((side) =>
    present(parseCards(handOf(table, side)), 'parseCards(handOf(table, side))')
  );
  const all = [...held, ...position.plays];
  const distinct = new Set(all);
  must(all.length === 52, `${all.length} cards at ${table.position}`);
  must(distinct.size === 52, `a card is duplicated at ${table.position}`);
  must(
    DECK.every((card) => distinct.has(card)),
    'a card is missing'
  );
}

function decide(table: Table, random: () => number): void {
  const passing = pendingPasses(table);
  const side = passing[0] ?? turn(table);
  const choice = heartsBots.choose(
    table.position,
    'medium',
    random,
    handOf(table, side)
  );
  if (choice === null) throw new Error(`${side} had nothing to decide`);
  must(
    passing.length > 0 ? pass(table, side, choice) : play(table, choice),
    `${side}'s ${choice} was refused`
  );
}

function snapshot(table: Table): Table {
  return {
    ...table,
    actions: [...table.actions],
    commitments: { ...table.commitments },
    steps: table.steps.slice(-1),
  };
}

function match(
  seed: number,
  each?: (table: Table, before: Table) => void
): Table {
  const rng = createSeededRng(seed);
  const table = dealtTable(rng.random);
  for (let decision = 0; decision < 6000 && !finished(table); decision += 1) {
    const before = each === undefined ? null : snapshot(table);
    decide(table, rng.random);
    if (each !== undefined && before !== null) each(table, before);
  }
  must(finished(table), 'the match did not finish');
  return table;
}

function checkPassedSide(
  table: Table,
  before: Table,
  seat: number,
  offset: number
): void {
  const side = present(HEARTS_SIDES[seat], 'HEARTS_SIDES[seat]');
  const hand = present(
    parseCards(handOf(table, side)),
    'parseCards(handOf(table, side))'
  );
  must(hand.length === 13, `${side} holds ${hand.length} after passing`);
  const given = parseCards(before.commitments[side] ?? '') ?? [];
  const target = present(
    HEARTS_SIDES[(seat + offset) % 4],
    'HEARTS_SIDES[(seat + offset) % 4]'
  );
  const reached = present(
    parseCards(handOf(table, target)),
    'parseCards(handOf(table, target))'
  );
  must(
    given.every((card) => reached.includes(card)),
    `${side}'s passed cards did not all reach ${target}`
  );
}

function checkPassing(table: Table, before: Table): void {
  const action = table.actions.at(-1);
  if (
    action === undefined ||
    !action.startsWith('pass:') ||
    before.actions.length === table.actions.length
  )
    return;
  const deal = present(
    decodeHearts(before.position),
    'decodeHearts(before.position)'
  ).deal;
  const offset = present(
    [1, 3, 2][(deal - 1) % 4],
    '[1, 3, 2][(deal - 1) % 4]'
  );
  for (const seat of HEARTS_SIDES.keys())
    checkPassedSide(table, before, seat, offset);
}

function checkTricksAndPoints(table: Table, before: Table): void {
  const was = present(
    decodeHearts(before.position),
    'decodeHearts(before.position)'
  );
  if (was.phase !== 'play' || was.plays.length !== 51) return;
  const last = present(table.actions.at(-1), 'table.actions.at(-1)');
  const complete = { ...was, plays: [...was.plays, cardOf(last)] };
  const tricks = tricksOf(complete);
  must(
    tricks.length === 13 && tricks.every((t) => t.cards.length === 4),
    'not thirteen full tricks'
  );
  const points = takenPoints(complete);
  must(
    points.reduce((a, b) => a + b, 0) === 26,
    `the deal held ${points.join('+')} points`
  );
}

function checkPlay(
  table: Table,
  before: Table,
  strangers: readonly string[]
): void {
  const position = present(
    decodeHearts(before.position),
    'decodeHearts(before.position)'
  );
  if (position.phase !== 'play' || pendingPasses(before).length > 0) return;
  const mover = turn(before);
  const was = present(
    parseCards(handOf(before, mover)),
    'parseCards(handOf(before, mover))'
  );
  const last = present(table.actions.at(-1), 'table.actions.at(-1)');
  if (last.includes('+deal')) return;
  const card = cardOf(last);
  const now = present(
    parseCards(handOf(table, mover)),
    'parseCards(handOf(table, mover))'
  );
  must(
    was.length - now.length === 1 && !now.includes(card),
    'a card did not leave its hand'
  );
  for (const side of HEARTS_SIDES.filter((s) => s !== mover))
    must(
      handOf(before, side) === handOf(table, side),
      `${side}'s hand changed on another's play`
    );
  strangersRefused(before, strangers);
}

function checkDeterminism(seed: number): void {
  const first = match(seed);
  const second = match(seed);
  must(
    JSON.stringify(first) === JSON.stringify(second),
    'the same seed played differently'
  );
  must(
    heartsRules.replay(first.actions, first.actions.length) === first.position,
    'replaying the public actions reached another position'
  );
}

function checkRefusals(seed: number, at: number): void {
  const rng = createSeededRng(seed);
  const table = dealtTable(rng.random);
  for (let n = 0; n < at && !finished(table); n += 1) decide(table, rng.random);
  const position = present(
    decodeHearts(table.position),
    'decodeHearts(table.position)'
  );
  if (position.phase !== 'play') return;
  const seat = seatOfSide(turn(table));
  const hand = present(
    parseCards(handOf(table, turn(table))),
    'parseCards(handOf(table, turn(table)))'
  );
  const legal = legalCards(position, seat, hand);
  for (const card of DECK)
    must(
      (cardRefusal(position, seat, hand, card) === null) ===
        legal.includes(card),
      `${card} is explained against the rules at ${table.position}`
    );
}

function botsFinish(seed: number, difficulty: 'easy' | 'medium'): void {
  const rng = createSeededRng(seed);
  const table = dealtTable(rng.random);
  for (let decision = 0; decision < 6000 && !finished(table); decision += 1) {
    const passing = pendingPasses(table);
    const side = passing[0] ?? turn(table);
    const choice = heartsBots.choose(
      table.position,
      difficulty,
      rng.random,
      handOf(table, side)
    );
    if (passing.length === 0)
      must(
        isProposed(table, side, choice),
        `${side}'s bot chose ${String(choice)}, which it may not play`
      );
    must(
      passing.length > 0
        ? pass(table, side, present(choice, 'choice'))
        : play(table, present(choice, 'choice')),
      `${side}'s ${String(choice)} was refused`
    );
  }
  must(finished(table), 'the bots did not finish the match');
}

function registerMatchProperties(): void {
  test('card conservation holds after every decision of a match', () => {
    assertProperty(
      'card conservation',
      fc.property(seeds, (seed) => {
        match(seed, (table) => conserved(table));
      }),
      { numRuns: 6 }
    );
  }, 15_000);

  test('passing keeps the deck and every hand at thirteen, each card moving once to its target', () => {
    assertProperty(
      'passing',
      fc.property(seeds, (seed) => {
        match(seed, checkPassing);
      }),
      { numRuns: 4 }
    );
  }, 15_000);

  test('a deal is exactly thirteen tricks of four cards, each won by one seat, and holds twenty-six penalty points', () => {
    assertProperty(
      'tricks and points',
      fc.property(seeds, (seed) => {
        match(seed, checkTricksAndPoints);
      }),
      { numRuns: 8 }
    );
  });

  test("a legal card leaves exactly its player's hand; a refused card changes nothing", () => {
    assertProperty(
      'plays and refusals',
      fc.property(
        seeds,
        fc.array(fc.constantFrom(...DECK), { minLength: 1, maxLength: 6 }),
        (seed, strangers) => {
          match(seed, (table, before) => checkPlay(table, before, strangers));
        }
      ),
      { numRuns: 4 }
    );
  }, 15_000);
}

function registerRuleProperties(): void {
  test('the same seed and decisions give the same match, public and hidden', () => {
    assertProperty('determinism', fc.property(seeds, checkDeterminism), {
      numRuns: 4,
    });
  }, 15_000);

  test('a refusal is explained exactly when the rules refuse a card, and only then', () => {
    assertProperty(
      'refusals',
      fc.property(seeds, fc.integer({ min: 0, max: 300 }), checkRefusals),
      { numRuns: 20 }
    );
  });

  test('every bot decision is one its seat may make', () => {
    assertProperty(
      'bots decide legally',
      fc.property(
        seeds,
        fc.constantFrom('easy' as const, 'medium' as const),
        botsFinish
      ),
      { numRuns: 6 }
    );
  });
}

describe('Hearts properties', () => {
  registerMatchProperties();
  registerRuleProperties();
});
