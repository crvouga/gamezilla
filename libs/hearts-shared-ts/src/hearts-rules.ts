import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  CommitmentAcceptance,
  DealtHandsRules,
  GameCommitments,
  GameRules,
  GameSide,
  HandsResolution,
  PlayedPosition,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { plainWinner } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  replayHearts,
  replayStart,
  stepHearts,
  writeHeartsAction,
} from './hearts-actions';
import {
  type Card,
  DECK,
  isCard,
  parseCards,
  writeCards,
} from './hearts-cards';
import {
  dealFrom,
  type HeartsHidden,
  handsOf,
  readHidden,
  shuffleDeck,
  shufflerFrom,
  twoOfClubsSeat,
  writeHidden,
} from './hearts-hidden';
import {
  configureHearts,
  decodeHearts,
  encodeHearts,
  HEARTS_SIDES,
  type HeartsPosition,
  INITIAL_HEARTS,
  initialHearts,
  passDirection,
  passTarget,
  SEATS,
  type Seat,
  seatOfSide,
  sideOfSeat,
} from './hearts-position';
import {
  cardRefusal,
  dealScores,
  legalCards,
  matchOver,
  seatToPlay,
  takenPoints,
} from './hearts-tricks';

export const HEARTS_ID = 'hearts';
export const HEARTS_REASON = 'lowest score';

export function dealHearts(_position: string, random: () => number): string {
  const hands = handsOf(shuffleDeck(random));
  const words = [0, 1, 2, 3].map(() =>
    Math.min(0xffffffff, Math.floor(random() * 0x100000000))
  );
  return writeHidden({ shuffler: shufflerFrom(words), hands });
}

const WRITTEN_HANDS = new WeakMap<HeartsHidden, (string | undefined)[]>();

function writtenHand(hidden: HeartsHidden, seat: Seat): string {
  const written = WRITTEN_HANDS.get(hidden) ?? [];
  WRITTEN_HANDS.set(hidden, written);
  const hand = written[seat] ?? writeCards(hidden.hands[seat] ?? []);
  written[seat] = hand;
  return hand;
}

export function heartsHand(hidden: string, side: GameSide): string {
  const read = readHidden(hidden);
  return read === null ? '' : writtenHand(read, seatOfSide(side));
}

function dealsAgain(position: HeartsPosition, card: Card): boolean {
  if (position.plays.length !== 51) return false;
  const finished = { ...position, plays: [...position.plays, card] };
  const added = dealScores(takenPoints(finished), position.format);
  return !matchOver(
    position.scores.map(
      (score, seat) => score + present(added[seat], 'added[seat]')
    ),
    position.format
  );
}

function withoutCard(
  hidden: HeartsHidden,
  seat: Seat,
  card: Card
): HeartsHidden {
  return {
    ...hidden,
    hands: hidden.hands.map((hand, at) =>
      at === seat ? hand.filter((held) => held !== card) : hand
    ),
  };
}

function resolveHeartsCard(
  text: string,
  proposal: string,
  hiddenText: string
): HandsResolution {
  const position = decodeHearts(text);
  const hidden = readHidden(hiddenText);
  const seat = position === null ? null : seatToPlay(position);
  if (position === null || hidden === null || seat === null)
    return { refusal: 'no card is played now' };
  if (!isCard(proposal)) return { refusal: 'not your card' };
  const refusal = cardRefusal(
    position,
    seat,
    present(hidden.hands[seat], 'hidden.hands[seat]'),
    proposal
  );
  if (refusal !== null) return { refusal };
  const after = withoutCard(hidden, seat, proposal);
  if (!dealsAgain(position, proposal))
    return { action: proposal, hidden: writeHidden(after) };
  const dealt = dealFrom(after.shuffler);
  const hold = passDirection(position.deal + 1) === 'hold';
  return {
    action: writeHeartsAction({
      kind: 'card',
      card: proposal,
      next: { lead: hold ? twoOfClubsSeat(dealt) : null },
    }),
    hidden: writeHidden(dealt),
  };
}

function somePasses(held: readonly Card[]): readonly string[] {
  if (held.length < 3) return [];
  const passes = new Set<string>();
  for (let at = 0; at <= held.length - 3; at += 3)
    passes.add(writeCards(held.slice(at, at + 3)));
  passes.add(writeCards(held.slice(-3)));
  return [...passes];
}

function acceptPass(
  text: string,
  _side: GameSide,
  hand: string,
  commitment: string
): CommitmentAcceptance {
  const held = parseCards(hand);
  const cards = parseCards(commitment);
  if (decodeHearts(text)?.phase !== 'pass' || held === null)
    return { refusal: 'no passing now' };
  if (cards === null || cards.length !== 3)
    return { refusal: 'pass three different cards' };
  if (!cards.every((card) => held.includes(card)))
    return { refusal: 'not your card' };
  return { commitment: writeCards(cards) };
}

function resolvePasses(
  text: string,
  commitments: GameCommitments,
  hiddenText: string
): { readonly action: string; readonly hidden: string } {
  const position = decodeHearts(text);
  const hidden = readHidden(hiddenText);
  if (position?.phase !== 'pass' || hidden === null)
    throw new Error('passing needs a Hearts position and its hands');
  const given = HEARTS_SIDES.map((side) => {
    const cards = parseCards(commitments[side] ?? '');
    if (cards === null || cards.length !== 3)
      throw new Error(`${side} has no pass to resolve`);
    return cards;
  });
  const hands = hidden.hands.map((hand, seat) =>
    hand.filter((card) => !present(given[seat], 'given[seat]').includes(card))
  );
  for (const seat of SEATS)
    present(
      hands[passTarget(seat, position.deal)],
      'the hand a pass reaches'
    ).push(...present(given[seat], 'the cards a seat passes'));
  const after = {
    ...hidden,
    hands: hands.map((hand) => DECK.filter((card) => hand.includes(card))),
  };
  return {
    action: writeHeartsAction({
      kind: 'pass',
      lead: twoOfClubsSeat(after),
      format: position.format,
    }),
    hidden: writeHidden(after),
  };
}

export const heartsHands: DealtHandsRules = {
  deal: dealHearts,
  hand: heartsHand,
  resolve: resolveHeartsCard,
  proposals: (text, hand) => {
    const position = decodeHearts(text);
    const held = parseCards(hand);
    if (position === null || held === null) return [];
    if (position.phase === 'pass') return somePasses(held);
    const seat = seatToPlay(position);
    return seat === null ? [] : legalCards(position, seat, held);
  },
  commit: {
    sides: (text) => (decodeHearts(text)?.phase === 'pass' ? HEARTS_SIDES : []),
    accept: acceptPass,
    resolve: resolvePasses,
  },
};

function playedPosition(
  step: NonNullable<ReturnType<typeof stepHearts>>,
  history: string
): PlayedPosition {
  const seat = seatToPlay(step.position);
  return {
    position: encodeHearts(step.position),
    history,
    turn: seat === null ? 'white' : sideOfSeat(seat),
    label: step.label,
    winner:
      step.winners === null
        ? null
        : plainWinner(step.winners.map(sideOfSeat), HEARTS_SIDES),
    reason:
      step.winners === null
        ? null
        : step.position.format === 'single'
          ? 'single deal'
          : step.position.format === 'spot'
            ? 'spot score'
            : HEARTS_REASON,
  };
}

export const heartsRules: GameRules = {
  id: HEARTS_ID,
  sides: HEARTS_SIDES,
  turnOrder: 'rules',
  hands: heartsHands,
  configuration: {
    apply: configureHearts,
    restart: (text) => encodeHearts(initialHearts(decodeHearts(text)?.format)),
  },
  recognizes: (position) => decodeHearts(position) !== null,
  initial: () => encodeHearts(INITIAL_HEARTS),
  play(text, action, history) {
    const position = decodeHearts(text);
    if (position === null || position.phase === 'done') return null;
    const step = stepHearts(position, action);
    if (step === null) return null;
    return playedPosition(
      step,
      history === '' ? action : `${history} ${action}`
    );
  },
  replay: (actions, ply) => {
    const accepted = actions.slice(0, ply);
    const steps = replayHearts(accepted);
    if (steps.length !== accepted.length)
      throw new Error(`hearts: ${accepted[steps.length]} is not a move here`);
    return encodeHearts(steps.at(-1)?.position ?? replayStart(actions));
  },
  legal: (text) => {
    const position = decodeHearts(text);
    if (position?.phase !== 'play') return [];
    return DECK.filter((card) => !position.plays.includes(card));
  },
  canWin: (text) => decodeHearts(text)?.phase !== 'done',
  moves: (_position, _history, actions) => {
    const steps = replayHearts(actions);
    return steps.map((step, index) => ({
      label: step.label,
      before: encodeHearts(steps[index - 1]?.position ?? replayStart(actions)),
      after: encodeHearts(step.position),
    }));
  },
};
