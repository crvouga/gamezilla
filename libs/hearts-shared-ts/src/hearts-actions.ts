import { present } from '@pkgs/assert-root-shared-ts/present';
import { type Card, cardLabel, isCard } from './hearts-cards';
import {
  decodeHearts,
  encodeHearts,
  HEARTS_SIDES,
  type HeartsFormat,
  type HeartsPosition,
  initialHearts,
  isHeartsSide,
  passDirection,
  type Seat,
  seatOfSide,
  sideOfSeat,
} from './hearts-position';
import {
  dealScores,
  lowestSeats,
  matchOver,
  seatToPlay,
  takenPoints,
} from './hearts-tricks';

export type HeartsAction =
  | {
      readonly kind: 'pass';
      readonly lead: Seat;
      readonly format?: HeartsFormat | undefined;
    }
  | {
      readonly kind: 'card';
      readonly card: Card;
      readonly next?: { readonly lead: Seat | null };
    };

const SIDE = '(white|black|red|blue)';
const PASS = new RegExp(`^pass:${SIDE}(?::(single|spot))?$`);
const CARD = new RegExp(`^([2-9TJQKA][CDSH])(\\+deal(?::${SIDE})?)?$`);

function leadOf(side: string | undefined): Seat | null {
  return side !== undefined && isHeartsSide(side) ? seatOfSide(side) : null;
}

function passAction(match: RegExpExecArray): HeartsAction | null {
  const lead = leadOf(match[1]);
  if (lead === null) return null;
  const format = match[2];
  return format === 'single' || format === 'spot'
    ? { kind: 'pass', lead, format }
    : { kind: 'pass', lead };
}

function cardAction(match: RegExpExecArray): HeartsAction | null {
  const [, text = '', deal, side] = match;
  if (!isCard(text)) return null;
  if (deal === undefined) return { kind: 'card', card: text };
  return { kind: 'card', card: text, next: { lead: leadOf(side) } };
}

export function parseHeartsAction(text: string): HeartsAction | null {
  const pass = PASS.exec(text);
  if (pass !== null) return passAction(pass);
  const card = CARD.exec(text);
  return card === null ? null : cardAction(card);
}

export function writeHeartsAction(action: HeartsAction): string {
  if (action.kind === 'pass') {
    const suffix =
      action.format && action.format !== 'classic' ? ':' + action.format : '';
    return `pass:${sideOfSeat(action.lead)}${suffix}`;
  }
  if (action.next === undefined) return action.card;
  return action.next.lead === null
    ? `${action.card}+deal`
    : `${action.card}+deal:${sideOfSeat(action.next.lead)}`;
}

export type HeartsStep = {
  readonly position: HeartsPosition;
  readonly label: string;
  readonly winners: readonly Seat[] | null;
};

function passed(position: HeartsPosition, lead: Seat): HeartsStep | null {
  if (position.phase !== 'pass') return null;
  return {
    position: { ...position, phase: 'play', lead },
    label: `Cards passed ${passDirection(position.deal)}`,
    winners: null,
  };
}

function dealEnded(
  position: HeartsPosition,
  next: { readonly lead: Seat | null } | undefined
): HeartsPosition | null {
  const added = dealScores(takenPoints(position), position.format);
  const scores = position.scores.map(
    (score, seat) => score + present(added[seat], 'added[seat]')
  );
  if (matchOver(scores, position.format))
    return next === undefined
      ? {
          ...position,
          phase: 'done',
          scores,
          lead: position.format === 'single' ? position.lead : null,
          plays: position.format === 'single' ? position.plays : [],
          last: added,
        }
      : null;
  const deal = position.deal + 1;
  const hold = passDirection(deal) === 'hold';
  if (next === undefined || (next.lead !== null) !== hold) return null;
  return {
    ...position,
    deal,
    phase: hold ? 'play' : 'pass',
    scores,
    lead: next.lead,
    plays: [],
    last: added,
  };
}

function played(
  position: HeartsPosition,
  action: Extract<HeartsAction, { kind: 'card' }>
): HeartsStep | null {
  if (seatToPlay(position) === null || position.plays.includes(action.card))
    return null;
  if (position.plays.length === 0 && action.card !== '2C') return null;
  const plays = [...position.plays, action.card];
  const label = cardLabel(action.card);
  if (plays.length < 52)
    return action.next === undefined
      ? { position: { ...position, plays }, label, winners: null }
      : null;
  const ended = dealEnded({ ...position, plays }, action.next);
  if (ended === null) return null;
  return {
    position: ended,
    label,
    winners: ended.phase === 'done' ? lowestSeats(ended.scores) : null,
  };
}

export function stepHearts(
  position: HeartsPosition,
  text: string
): HeartsStep | null {
  const action = parseHeartsAction(text);
  if (action === null) return null;
  if (action.kind === 'pass' && action.format !== position.format) return null;
  return action.kind === 'pass'
    ? passed(position, action.lead)
    : played(position, action);
}

export function replayStart(actions: readonly string[]): HeartsPosition {
  const first = parseHeartsAction(actions[0] ?? '');
  return initialHearts(first?.kind === 'pass' ? first.format : undefined);
}

export function replayHearts(actions: readonly string[]): HeartsStep[] {
  const steps: HeartsStep[] = [];
  let position = replayStart(actions);
  for (const action of actions) {
    const step = stepHearts(position, action);
    if (step === null) break;
    steps.push(step);
    position = step.position;
  }
  return steps;
}

export { decodeHearts, encodeHearts, HEARTS_SIDES };
