import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  PuzzleChange,
  PuzzleIssue,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { PlacedLetter } from './word-tiles-action';
import { parseCell } from './word-tiles-board';
import { loadedLexicon } from './word-tiles-lexicon';
import {
  evaluatePlacement,
  type PlacementScore,
  unknownWords,
} from './word-tiles-placement';
import type { WordTilesPuzzle } from './word-tiles-puzzle';
import { BLANK } from './word-tiles-tiles';

type Decoded<T> =
  | { readonly valid: true; readonly value: T }
  | { readonly valid: false; readonly issues: readonly PuzzleIssue[] };

function issue(code: string, message: string): Decoded<never> {
  return { valid: false, issues: [{ code, message }] };
}

type RelayMove = {
  readonly board: string;
  readonly score: PlacementScore;
  readonly placed: readonly PlacedLetter[];
};

type RackPlacement = {
  readonly index: number;
  readonly placed: PlacedLetter;
};

function rackPlacement(
  puzzle: Pick<WordTilesPuzzle, 'rack'>,
  entry: string
): RackPlacement | null {
  const match = /^([a-o](?:[1-9]|1[0-5]))=([0-6])([A-Z]?)$/.exec(entry);
  if (match === null) return null;
  const cell = parseCell(present(match[1], 'match[1]'));
  const index = Number(match[2]);
  const tile = puzzle.rack[index];
  if (cell === null || tile === undefined) return null;
  const isBlank = tile === BLANK;
  if (isBlank !== (match[3] !== '')) return null;
  return {
    index,
    placed: {
      cell,
      letter: isBlank ? present(match[3], 'match[3]') : tile,
      blank: isBlank,
    },
  };
}

export function placementOf(
  puzzle: Pick<WordTilesPuzzle, 'rack'>,
  action: string
): readonly PlacedLetter[] | null {
  if (!action.startsWith('play:')) return null;
  const placements: RackPlacement[] = [];
  for (const entry of action.slice(5).split('.')) {
    const placement = rackPlacement(puzzle, entry);
    if (
      placement === null ||
      placements.some((p) => p.index === placement.index)
    )
      return null;
    placements.push(placement);
  }
  const placed = placements.map((p) => p.placed);
  return new Set(placed.map((p) => p.cell)).size === placed.length
    ? placed
    : null;
}

function evaluateMove(
  puzzle: WordTilesPuzzle,
  action: string
): Decoded<RelayMove> {
  const placed = placementOf(puzzle, action);
  if (placed === null)
    return issue('action', 'Place tiles from the rack on empty squares.');
  const evaluation = evaluatePlacement(puzzle.board, placed);
  if (!evaluation.ok)
    return issue(
      'placement',
      `That placement is not allowed: ${evaluation.refusal}.`
    );
  const lexicon = loadedLexicon(puzzle.lexicon);
  if (lexicon === null)
    return issue(
      'lexicon-unavailable',
      'The word list is still loading. Try again in a moment.'
    );
  const unknown = unknownWords(evaluation.score, lexicon.has);
  return unknown.length > 0
    ? issue('words', `Not in the word list: ${unknown.join(', ')}.`)
    : {
        valid: true,
        value: { board: evaluation.board, score: evaluation.score, placed },
      };
}

export function scorePlacement(
  puzzle: WordTilesPuzzle,
  action: string
): Decoded<number> {
  const result = evaluateMove(puzzle, action);
  return result.valid
    ? { valid: true, value: result.value.score.total }
    : result;
}

export type Relay = {
  readonly racks: readonly string[];
  readonly moves: readonly RelayMove[];
  readonly board: string;
  readonly total: number;
  readonly finished: boolean;
};

export function relayPlays(state: string): readonly string[] | null {
  try {
    const data: unknown = JSON.parse(state);
    if (
      !data ||
      typeof data !== 'object' ||
      !('v' in data) ||
      data.v !== 2 ||
      !('plays' in data) ||
      !Array.isArray(data.plays)
    )
      return null;
    return data.plays.length <= 3 &&
      data.plays.every(
        (play: unknown): play is string =>
          typeof play === 'string' && play.length <= 54
      )
      ? data.plays
      : null;
  } catch {
    return null;
  }
}

function relayState(plays: readonly string[]): string {
  return JSON.stringify({ v: 2, plays });
}

export const INITIAL_RELAY = relayState([]);

export function replayRelay(
  puzzle: WordTilesPuzzle,
  state: string
): Decoded<Relay> {
  const plays = relayPlays(state);
  if (!plays || !puzzle.nextRacks)
    return issue('state', 'This relay cannot be read. Retry the puzzle.');
  const racks = [puzzle.rack, ...puzzle.nextRacks];
  const moves: RelayMove[] = [];
  let board = puzzle.board;
  let total = 0;
  for (const play of plays) {
    const rack = present(racks[moves.length], 'relay rack');
    const move = evaluateMove({ ...puzzle, board, rack }, play);
    if (!move.valid) return move;
    moves.push(move.value);
    board = move.value.board;
    total += move.value.score.total;
  }
  return {
    valid: true,
    value: {
      racks,
      moves,
      board,
      total,
      finished: moves.length === racks.length,
    },
  };
}

export function playRelay(
  puzzle: WordTilesPuzzle,
  state: string,
  action: string
): PuzzleChange {
  const plays = relayPlays(state);
  if (!plays || !replayRelay(puzzle, state).valid)
    return {
      accepted: false,
      issues: [
        { code: 'state', message: 'Retry this relay to restore the racks.' },
      ],
    };
  if (action === 'rewind' && plays.length > 0)
    return { accepted: true, state: relayState(plays.slice(0, -1)) };
  if (plays.length === 3)
    return {
      accepted: false,
      issues: [
        {
          code: 'finished',
          message: 'All three racks are played. Undo a move to try again.',
        },
      ],
    };
  const next = relayState([...plays, action]);
  const checked = replayRelay(puzzle, next);
  return checked.valid
    ? { accepted: true, state: next }
    : { accepted: false, issues: checked.issues };
}
