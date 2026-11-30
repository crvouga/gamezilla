import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Card, parseCards } from './hearts-cards';

export const HEARTS_SIDES = ['white', 'black', 'red', 'blue'] as const;
export type HeartsSide = (typeof HEARTS_SIDES)[number];
export type Seat = 0 | 1 | 2 | 3;

export type HeartsPhase = 'pass' | 'play' | 'done';
export const MATCH_TARGET = 100;

export type HeartsPosition = {
  readonly deal: number;
  readonly phase: HeartsPhase;
  readonly scores: readonly number[];
  readonly lead: Seat | null;
  readonly plays: readonly Card[];
  readonly last: readonly number[] | null;
};

const PREFIX = 'hearts';
const SCORE = /^(0|[1-9][0-9]{0,3})$/;

export function sideOfSeat(seat: Seat): HeartsSide {
  return HEARTS_SIDES[seat];
}

export function seatOfSide(side: GameSide): Seat {
  return HEARTS_SIDES.indexOf(side as HeartsSide) as Seat;
}

export function seatAfter(seat: Seat, steps: number): Seat {
  return ((((seat + steps) % 4) + 4) % 4) as Seat;
}

function parseScores(text: string): number[] | null {
  const parts = text.split(',');
  if (parts.length !== 4 || !parts.every((part) => SCORE.test(part)))
    return null;
  return parts.map(Number);
}

function parseLead(text: string): Seat | null | undefined {
  if (text === '-') return null;
  return /^[0-3]$/.test(text) ? (Number(text) as Seat) : undefined;
}

function consistent(position: HeartsPosition): boolean {
  if (position.deal < 1 || position.deal > 9999) return false;
  const over = position.scores.some((score) => score >= MATCH_TARGET);
  if (over !== (position.phase === 'done')) return false;
  if (position.phase === 'pass' && (position.deal - 1) % 4 === 3) return false;
  if (position.phase === 'play')
    return (
      position.lead !== null &&
      position.plays.length < 52 &&
      (position.plays.length === 0 || position.plays[0] === '2C')
    );
  return position.lead === null && position.plays.length === 0;
}

export function decodeHearts(text: string): HeartsPosition | null {
  const parts = text.split(':');
  if (parts.length !== 7 || parts[0] !== PREFIX) return null;
  const [, deal, phase, scores, lead, plays, last] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  if (!/^[1-9][0-9]*$/.test(deal)) return null;
  if (phase !== 'pass' && phase !== 'play' && phase !== 'done') return null;
  const cumulative = parseScores(scores);
  const leader = parseLead(lead);
  const played = parseCards(plays);
  const previous = last === '-' ? null : parseScores(last);
  if (cumulative === null || leader === undefined || played === null)
    return null;
  if (last !== '-' && previous === null) return null;
  const position: HeartsPosition = {
    deal: Number(deal),
    phase,
    scores: cumulative,
    lead: leader,
    plays: played,
    last: previous,
  };
  return consistent(position) ? position : null;
}

export function encodeHearts(position: HeartsPosition): string {
  return [
    PREFIX,
    String(position.deal),
    position.phase,
    position.scores.join(','),
    position.lead === null ? '-' : String(position.lead),
    position.plays.join(''),
    position.last === null ? '-' : position.last.join(','),
  ].join(':');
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
  return DIRECTIONS[(deal - 1) % 4]!;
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
