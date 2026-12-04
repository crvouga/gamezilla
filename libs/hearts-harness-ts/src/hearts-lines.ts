import { parseCards } from '@libs/hearts-shared-ts/hearts-cards';
import {
  decodeHearts,
  HEARTS_SIDES,
  type HeartsPosition,
  sideOfSeat,
} from '@libs/hearts-shared-ts/hearts-position';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import { seatToPlay } from '@libs/hearts-shared-ts/hearts-tricks';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { heartsDealDraws } from './hearts-deal-draws';

const COMMITMENTS = 'commit:';

export function committedProposal(passes: readonly string[]): string {
  return `${COMMITMENTS}${passes.join('|')}`;
}

export function splitCommittedProposal(
  proposal: string
): readonly string[] | null {
  return proposal.startsWith(COMMITMENTS)
    ? proposal.slice(COMMITMENTS.length).split('|')
    : null;
}

function scriptedRandom(draws: readonly number[]): () => number {
  let next = 0;
  return () => draws[Math.min(next++, draws.length - 1)] ?? 0;
}

export type HeartsHands = Readonly<Record<GameSide, string>>;

export type HeartsLine = {
  readonly hands: HeartsHands;
  readonly seed?: readonly number[];
  readonly history: readonly string[];
};

export type HeartsReached = {
  readonly position: HeartsPosition;
  readonly text: string;
  readonly hidden: string;
  readonly history: string;
  readonly actions: readonly string[];
};

const RULES = heartsRules;
const HANDS = present(RULES.hands, 'RULES.hands');
const COMMIT = present(HANDS.commit, 'HANDS.commit');

export function heartsLineDraws(line: HeartsLine): readonly number[] {
  return heartsDealDraws(line.hands, line.seed);
}

function decoded(text: string): HeartsPosition {
  const position = decodeHearts(text);
  if (position === null) throw new Error(`${text} is not a Hearts position`);
  return position;
}

function resolved(at: HeartsReached, proposal: string) {
  const commitments = splitCommittedProposal(proposal);
  if (commitments === null) {
    const resolution = HANDS.resolve(at.text, proposal, at.hidden);
    if ('refusal' in resolution)
      throw new Error(`${proposal} refused: ${resolution.refusal}`);
    return resolution;
  }
  const chosen: Partial<Record<GameSide, string>> = {};
  for (const [index, side] of COMMIT.sides(at.text).entries()) {
    const accepted = COMMIT.accept(
      at.text,
      side,
      HANDS.hand(at.hidden, side),
      commitments[index] ?? ''
    );
    if ('refusal' in accepted)
      throw new Error(`${side} cannot pass ${proposal}: ${accepted.refusal}`);
    chosen[side] = accepted.commitment;
  }
  return COMMIT.resolve(at.text, chosen, at.hidden);
}

function step(at: HeartsReached, proposal: string): HeartsReached {
  const resolution = resolved(at, proposal);
  const played = RULES.play(at.text, resolution.action, at.history, [
    ...at.actions,
  ]);
  if (played === null) throw new Error(`${proposal} is not a Hearts move`);
  return {
    position: decoded(played.position),
    text: played.position,
    hidden: resolution.hidden,
    history: played.history,
    actions: [...at.actions, resolution.action],
  };
}

function dealt(line: HeartsLine): HeartsReached {
  const text = RULES.initial();
  return {
    position: decoded(text),
    text,
    hidden: HANDS.deal(text, scriptedRandom(heartsLineDraws(line))),
    history: '',
    actions: [],
  };
}

export function heartsReached(line: HeartsLine): HeartsReached {
  return line.history.reduce(step, dealt(line));
}

export function heartsHandAfter(line: HeartsLine, side: GameSide): string {
  return HANDS.hand(heartsReached(line).hidden, side);
}

function policyProposal(at: HeartsReached): string {
  if (at.position.phase === 'pass')
    return committedProposal(
      HEARTS_SIDES.map((side) => {
        const held = parseCards(HANDS.hand(at.hidden, side)) ?? [];
        return held.slice(-3).join('');
      })
    );
  const seat = seatToPlay(at.position);
  if (seat === null) throw new Error('nobody plays once the game is over');
  const hand = HANDS.hand(at.hidden, sideOfSeat(seat));
  const card = HANDS.proposals(at.text, hand)[0];
  if (card === undefined) throw new Error('the side to play has no card');
  return card;
}

function unreachedLine(): Error {
  return new Error('the line never reaches what it is continued to');
}

export function heartsLineUntil(
  line: HeartsLine,
  done: (at: HeartsReached) => boolean
): HeartsLine {
  const history = [...line.history];
  let at = heartsReached(line);
  for (let turn = 0; turn <= 2000; turn += 1) {
    if (done(at)) return { ...line, history };
    if (at.position.phase === 'done') throw unreachedLine();
    const proposal = policyProposal(at);
    history.push(proposal);
    at = step(at, proposal);
  }
  if (done(at)) return { ...line, history };
  throw unreachedLine();
}
