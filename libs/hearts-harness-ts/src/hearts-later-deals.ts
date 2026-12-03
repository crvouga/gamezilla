import { parseCards } from '@libs/hearts-shared-ts/hearts-cards';
import { KNOWN_DRAWS, KNOWN_HIDDEN, SOUTH_VICTORY } from './hearts-known-match';
import { type HeartsLine, heartsLineUntil } from './hearts-lines';
import { PASSING_DEAL } from './hearts-tables';

const AWAITING_SEEDS: Readonly<Record<number, readonly number[]>> = {
  2: [0.736718, 0.017232, 0.406755, 0.023157],
  3: [0.971851, 0.292196, 0.336897, 0.990067],
  5: [0.138066, 0.279375, 0.960036, 0.395905],
};

const FOURTH_DEAL_SEED = [0.136016, 0.065186, 0.810539, 0.65466];

const THIRD_DEAL_LAST_CARD_SEED = [0.712689, 0.426458, 0.986679, 0.131968];

export function awaitingPassesIn(deal: number): HeartsLine {
  if (deal === 1) return { hands: PASSING_DEAL, history: [] };
  const seed = AWAITING_SEEDS[deal];
  if (seed === undefined) throw new Error(`no known seed for deal ${deal}`);
  return heartsLineUntil(
    { hands: PASSING_DEAL, seed, history: [] },
    (at) => at.position.deal === deal
  );
}

export function fourthDealStarted(): HeartsLine {
  return heartsLineUntil(
    { hands: PASSING_DEAL, seed: FOURTH_DEAL_SEED, history: [] },
    (at) => at.position.deal === 4
  );
}

export function thirdDealLastCard(): HeartsLine {
  return heartsLineUntil(
    { hands: PASSING_DEAL, seed: THIRD_DEAL_LAST_CARD_SEED, history: [] },
    (at) => at.position.deal === 3 && at.position.plays.length === 51
  );
}

export function secondDealFirstTrick(): HeartsLine {
  return heartsLineUntil(
    { hands: PASSING_DEAL, history: [] },
    (at) => at.position.deal === 2 && at.position.plays.length === 4
  );
}

function knownDeal(): Pick<HeartsLine, 'hands' | 'seed'> {
  const [, white = '', black = '', red = '', blue = ''] =
    KNOWN_HIDDEN.split('|');
  for (const hand of [white, black, red, blue])
    if (parseCards(hand)?.length !== 13)
      throw new Error('the known deal gives every seat thirteen cards');
  return { hands: { white, black, red, blue }, seed: KNOWN_DRAWS.slice(51) };
}

export function southVictory(): HeartsLine {
  return { ...knownDeal(), history: SOUTH_VICTORY };
}
