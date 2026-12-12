import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Card, distinctCards, parseCards } from './hearts-cards';
import { RememberedReads } from './hearts-read-cache';

export const HEARTS_SIDES = ['white', 'black', 'red', 'blue'] as const;
export type HeartsSide = (typeof HEARTS_SIDES)[number];
export type Seat = 0 | 1 | 2 | 3;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export type HeartsPhase = 'pass' | 'play' | 'done';
export const MATCH_TARGET = 100;

export type HeartsFormat = 'classic' | 'single' | 'spot';
export function isHeartsFormat(value: string): value is HeartsFormat {
  return value === 'classic' || value === 'single' || value === 'spot';
}

export function targetScore(format: HeartsFormat = 'classic'): number {
  return format === 'spot' ? 500 : MATCH_TARGET;
}

export type HeartsPosition = {
  readonly format?: HeartsFormat | undefined;
  readonly deal: number;
  readonly phase: HeartsPhase;
  readonly scores: readonly number[];
  readonly lead: Seat | null;
  readonly plays: readonly Card[];
  readonly last: readonly number[] | null;
};

const PREFIX = 'hearts';
const SCORE = /^(0|[1-9][0-9]{0,3})$/;
const DEAL = /^[1-9][0-9]*$/;
const PHASES: readonly HeartsPhase[] = ['pass', 'play', 'done'];

export function seatAt(index: number): Seat | undefined {
  return SEATS[index];
}

export function isHeartsSide(text: string): text is HeartsSide {
  return HEARTS_SIDES.some((side) => side === text);
}

export function sideOfSeat(seat: Seat): HeartsSide {
  return HEARTS_SIDES[seat];
}

export function seatOfSide(side: GameSide): Seat {
  return present(seatAt(HEARTS_SIDES.indexOf(side)), `the seat of ${side}`);
}

export function seatAfter(seat: Seat, steps: number): Seat {
  return present(
    seatAt((((seat + steps) % 4) + 4) % 4),
    'the seat after a seat'
  );
}

function parseScores(text: string): number[] | null {
  const parts = text.split(',');
  if (parts.length !== 4 || !parts.every((part) => SCORE.test(part)))
    return null;
  return parts.map(Number);
}

function parseLead(text: string): Seat | null | undefined {
  if (text === '-') return null;
  return /^[0-3]$/.test(text) ? seatAt(Number(text)) : undefined;
}

function inPlay(position: HeartsPosition): boolean {
  return (
    position.lead !== null &&
    position.plays.length < 52 &&
    (position.plays.length === 0 || position.plays[0] === '2C')
  );
}

function validSingle(position: HeartsPosition): boolean {
  if (position.deal !== 1) return false;
  if (position.phase === 'done') return completeSingle(position);
  if (position.scores.some((score) => score !== 0) || position.last !== null)
    return false;
  if (position.phase === 'play') return inPlay(position);
  return position.lead === null && position.plays.length === 0;
}

function completeSingle(position: HeartsPosition): boolean {
  const sum = position.scores.reduce((a, b) => a + b, 0);
  const validScore =
    sum === 26 ||
    (sum === 78 &&
      position.scores.every((score) => score === 0 || score === 26));
  return (
    validScore &&
    position.lead !== null &&
    position.plays.length === 52 &&
    position.plays[0] === '2C' &&
    position.last !== null &&
    position.scores.every((score, i) => score === position.last?.[i])
  );
}

function consistent(position: HeartsPosition): boolean {
  if (position.deal < 1 || position.deal > 9999) return false;
  if (position.format === 'single') return validSingle(position);
  const over = position.scores.some(
    (score) => score >= targetScore(position.format)
  );
  if (over !== (position.phase === 'done')) return false;
  if (position.phase === 'play') return inPlay(position);
  const idle = position.lead === null && position.plays.length === 0;
  return position.phase === 'pass'
    ? idle && (position.deal - 1) % 4 !== 3
    : idle;
}

function fieldsOf(text: string): readonly string[] | null {
  const parts = text.split(':');
  if (parts[0] !== PREFIX) return null;
  if (parts.length === 7) return parts;
  return parts.length === 8 && (parts[7] === 'single' || parts[7] === 'spot')
    ? parts
    : null;
}

function phaseNamed(text: string): HeartsPhase | undefined {
  return PHASES.find((phase) => phase === text);
}

function formatField(
  format: string | undefined
): Pick<HeartsPosition, 'format'> {
  return format === 'single' || format === 'spot' ? { format } : {};
}

function positionFrom(parts: readonly string[]): HeartsPosition | null {
  const [
    ,
    deal = '',
    phaseText = '',
    scores = '',
    lead = '',
    plays = '',
    last = '',
  ] = parts;

  const phase = phaseNamed(phaseText);
  const cumulative = parseScores(scores);
  const leader = parseLead(lead);
  const played = parseCards(plays);
  const previous = last === '-' ? null : parseScores(last);
  if (!DEAL.test(deal) || phase === undefined || cumulative === null)
    return null;
  if (leader === undefined || played === null) return null;
  if (last !== '-' && previous === null) return null;
  const position: HeartsPosition = {
    ...formatField(parts[7]),
    deal: Number(deal),
    phase,
    scores: cumulative,
    lead: leader,
    plays: played,
    last: previous,
  };
  return consistent(position) ? position : null;
}

const READS = new RememberedReads((text) => {
  const parts = fieldsOf(text);
  return parts === null ? null : positionFrom(parts);
});

export function decodeHearts(text: string): HeartsPosition | null {
  return READS.read(text);
}

function writableScores(scores: readonly number[]): boolean {
  return (
    scores.length === 4 &&
    scores.every(
      (score) => Number.isInteger(score) && score >= 0 && score < 1e4
    )
  );
}

function readsBack(position: HeartsPosition): boolean {
  return (
    PHASES.includes(position.phase) &&
    Number.isInteger(position.deal) &&
    writableScores(position.scores) &&
    (position.last === null || writableScores(position.last)) &&
    distinctCards(position.plays) &&
    consistent(position)
  );
}

export function encodeHearts(position: HeartsPosition): string {
  const text = [
    PREFIX,
    String(position.deal),
    position.phase,
    position.scores.join(','),
    position.lead === null ? '-' : String(position.lead),
    position.plays.join(''),
    position.last === null ? '-' : position.last.join(','),
    ...(position.format && position.format !== 'classic'
      ? [position.format]
      : []),
  ].join(':');
  if (readsBack(position))
    READS.remember(text, {
      ...(position.format && position.format !== 'classic'
        ? { format: position.format }
        : {}),
      deal: position.deal,
      phase: position.phase,
      scores: [...position.scores],
      lead: position.lead,
      plays: [...position.plays],
      last: position.last === null ? null : [...position.last],
    });
  return text;
}

export const INITIAL_HEARTS: HeartsPosition = {
  deal: 1,
  phase: 'pass',
  scores: [0, 0, 0, 0],
  lead: null,
  plays: [],
  last: null,
};

export type PassDirection = 'left' | 'right' | 'across' | 'hold';
const DIRECTIONS: readonly PassDirection[] = [
  'left',
  'right',
  'across',
  'hold',
];

export function passDirection(deal: number): PassDirection {
  return present(DIRECTIONS[(deal - 1) % 4], 'DIRECTIONS[(deal - 1) % 4]');
}

export function passTarget(seat: Seat, deal: number): Seat {
  const direction = passDirection(deal);
  return seatAfter(
    seat,
    direction === 'left'
      ? 1
      : direction === 'right'
        ? 3
        : direction === 'across'
          ? 2
          : 0
  );
}

export function initialHearts(
  format: HeartsFormat = 'classic'
): HeartsPosition {
  return format === 'classic' ? INITIAL_HEARTS : { ...INITIAL_HEARTS, format };
}

export function configureHearts(text: string, choice: string): string | null {
  const position = decodeHearts(text);
  if (
    !position ||
    !isHeartsFormat(choice) ||
    text !== encodeHearts(initialHearts(position.format))
  )
    return null;
  return encodeHearts(initialHearts(choice));
}
