import { replayPuzzleEvidence } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { witnessOf } from './numberlink-catalog-puzzle';
import {
  formatNumberlinkNotation,
  PAIR_LETTERS,
  parseNumberlinkNotation,
} from './numberlink-notation';
import { numberlinkPuzzleContent } from './numberlink-puzzle-content';
import { numberlinkSymmetryKey } from './numberlink-symmetry';

export type TsunagiLevel = {
  readonly layout: string;
  readonly answer: string;
};

export type ImportedLevel = {
  readonly board: string;
  readonly solution: string;
};

const LEVEL_ROW = /\[\s*"([^"]*)"\s*,\s*"([^"]*)"\s*\]/gu;

export function parseTsunagiLevels(source: string): TsunagiLevel[] {
  return [...source.matchAll(LEVEL_ROW)].map((match) => ({
    layout: match[1]!,
    answer: match[2]!,
  }));
}

export function importTsunagiLevel(
  size: number,
  level: TsunagiLevel
): ImportedLevel | null {
  const { layout, answer } = level;
  const cells = size * size;
  if (layout.length !== cells || answer.length !== cells) return null;
  if (!/^[A-Za-z.]+$/u.test(layout) || !/^[A-Za-z]+$/u.test(answer))
    return null;
  const letters = new Map<string, string>();
  for (const cell of layout)
    if (cell !== '.' && !letters.has(cell))
      letters.set(cell, PAIR_LETTERS[letters.size] ?? '');
  const relettered = (text: string): string | null => {
    let out = '';
    for (const cell of text) {
      const next = cell === '.' ? '.' : letters.get(cell);
      if (next === undefined || next === '') return null;
      out += next;
    }
    return out;
  };
  const board = relettered(layout);
  const solved = relettered(answer);
  if (board === null || solved === null) return null;
  const rows = (text: string): string[] =>
    Array.from({ length: size }, (_, y) =>
      text.slice(y * size, (y + 1) * size)
    );
  const notation = `NL1:${rows(board)
    .map((row) => row.replace(/\.+/gu, (run) => String(run.length)))
    .join('/')}`;
  const parsed = parseNumberlinkNotation(notation);
  if (!parsed.valid || formatNumberlinkNotation(parsed.value) !== notation)
    return null;
  return { board: notation, solution: rows(solved).join('/') };
}

export function importedLevelSolves(level: ImportedLevel): boolean {
  const rules = numberlinkPuzzleContent.rules;
  if (!rules.validateDefinition(level.board).valid) return false;
  const replay = replayPuzzleEvidence(
    rules,
    level.board,
    witnessOf(level.board, level.solution)
  );
  return replay.valid && rules.complete(level.board, replay.evidence.state);
}

export function boardSymmetryKey(board: string): string | null {
  const parsed = parseNumberlinkNotation(board);
  return parsed.valid ? numberlinkSymmetryKey(parsed.value) : null;
}

export function spreadEvenly<T>(ranked: readonly T[], count: number): T[] {
  if (count >= ranked.length) return [...ranked];
  return Array.from(
    { length: count },
    (_, index) => ranked[Math.floor((index * ranked.length) / count)]!
  );
}

const BANNED_SPELLING =
  /(?<![0-9A-Za-z])[eE]2[eE](?![0-9a-f])|(?<=[a-z])E2[Ee](?![0-9a-z])/u;

export function spellsBannedWord(level: ImportedLevel): boolean {
  return (
    BANNED_SPELLING.test(level.board) || BANNED_SPELLING.test(level.solution)
  );
}
