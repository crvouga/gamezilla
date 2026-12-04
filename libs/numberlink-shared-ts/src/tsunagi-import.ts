import { present } from '@pkgs/assert-root-shared-ts/present';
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
    layout: present(match[1], 'match[1]'),
    answer: present(match[2], 'match[2]'),
  }));
}

function letterMapOf(layout: string): Map<string, string> {
  const letters = new Map<string, string>();
  for (const cell of layout)
    if (cell !== '.' && !letters.has(cell))
      letters.set(cell, PAIR_LETTERS[letters.size] ?? '');
  return letters;
}

function relabel(
  text: string,
  letters: ReadonlyMap<string, string>
): string | null {
  let out = '';
  for (const cell of text) {
    const next = cell === '.' ? '.' : letters.get(cell);
    if (next === undefined || next === '') return null;
    out += next;
  }
  return out;
}

function rowsOf(text: string, size: number): string[] {
  return Array.from({ length: size }, (_, y) =>
    text.slice(y * size, (y + 1) * size)
  );
}

function notationOfLayout(board: string, size: number): string | null {
  const runs = rowsOf(board, size).map((row) =>
    row.replace(/\.+/gu, (run) => String(run.length))
  );
  const notation = `NL1:${runs.join('/')}`;
  const parsed = parseNumberlinkNotation(notation);
  return parsed.valid && formatNumberlinkNotation(parsed.value) === notation
    ? notation
    : null;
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
  const letters = letterMapOf(layout);
  const board = relabel(layout, letters);
  const solved = relabel(answer, letters);
  if (board === null || solved === null) return null;
  const notation = notationOfLayout(board, size);
  if (notation === null) return null;
  return { board: notation, solution: rowsOf(solved, size).join('/') };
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
  return Array.from({ length: count }, (_, index) =>
    present(
      ranked[Math.floor((index * ranked.length) / count)],
      'ranked[Math.floor((index * ranked.length) / count)]'
    )
  );
}

const BANNED_SPELLING =
  /(?<![0-9A-Za-z])[eE]2[eE](?![0-9a-f])|(?<=[a-z])E2[Ee](?![0-9a-z])/u;

export function spellsBannedWord(level: ImportedLevel): boolean {
  return (
    BANNED_SPELLING.test(level.board) || BANNED_SPELLING.test(level.solution)
  );
}
