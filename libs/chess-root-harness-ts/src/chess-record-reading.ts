import { chessHistoryBoard } from '@libs/chess-rules-shared-ts/chess-harness';
import { copiedMultiplayerText } from '@libs/game-matchmaking-harness-ts/multiplayer-game-record';
import type { ReadGameRecord } from '@libs/game-session-harness-ts/harness-game';
import type { ProductHarness } from '@libs/harness-ts/harness';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const DAY_SECONDS = 86_400;

export type CopiedGameRecord = {
  readonly white: string | null;
  readonly black: string | null;
  readonly result: string | null;
  readonly timeControl: string | null;
  readonly moves: string;
  readonly opens: boolean;
};

function namedTimeControl(tag: string | undefined): string | null {
  if (tag === undefined) return null;
  const timed = /^(\d+)\+(\d+)$/.exec(tag);
  if (timed !== null)
    return `${String(Number(timed[1]) / 60)}+${String(Number(timed[2]))}`;
  const daily = /^1\/(\d+)$/.exec(tag);
  return daily === null ? tag : `${String(Number(daily[1]) / DAY_SECONDS)}d`;
}

function opens(record: string, moves: string): boolean {
  try {
    const played = chessHistoryBoard({ fen: START, pgn: record }).history();
    return played.length > 0 && played.every((move) => moves.includes(move));
  } catch {
    return false;
  }
}

function readTags(lines: readonly string[]): Map<string, string> {
  const tags = new Map<string, string>();
  for (const line of lines) {
    const tag = /^\[(\w+) "(.*)"\]$/.exec(line);
    if (tag !== null) tags.set(tag[1] ?? '', tag[2] ?? '');
  }
  return tags;
}

function movesText(text: string, result: string | null): string {
  const trimmed = text.trim();
  if (result === null || !trimmed.endsWith(result)) return trimmed;
  return trimmed.slice(0, -result.length).trim();
}

export function readGameRecord(record: string): CopiedGameRecord | null {
  if (!record.startsWith('[')) return null;
  const lines = record.split('\n').map((line) => line.trim());
  const tags = readTags(lines);
  const result = tags.get('Result') ?? null;
  const text = lines.filter((line) => !line.startsWith('[')).join(' ');
  const moves = movesText(text, result);
  return {
    white: tags.get('White') ?? null,
    black: tags.get('Black') ?? null,
    result,
    timeControl: namedTimeControl(tags.get('TimeControl')),
    moves,
    opens: moves !== text.trim() && opens(record, moves),
  };
}

export async function copiedGameRecord(
  s: ProductHarness,
  actor: string
): Promise<CopiedGameRecord | null> {
  const record = await copiedMultiplayerText(s, actor);
  return record === null ? null : readGameRecord(record);
}

const RESULTS: Readonly<Record<string, ReadGameRecord['result']>> = {
  '1-0': 'white',
  '0-1': 'black',
  '1/2-1/2': 'draw',
};

const MOVE_NUMBER = /^\d+\.+$/;

export function readChessRecord(record: string): ReadGameRecord {
  const read = readGameRecord(record);
  if (read === null) throw new Error('The chess game record is not PGN');
  return {
    firstSide: read.white,
    secondSide: read.black,
    result: RESULTS[read.result ?? ''] ?? null,
    clockChoice: read.timeControl,
    moves: read.moves
      .split(/\s+/)
      .filter((token) => token !== '' && !MOVE_NUMBER.test(token)),
  };
}
