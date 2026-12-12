import { expect, test } from 'bun:test';
import { parseNumberlinkAction } from '@libs/numberlink-shared-ts/numberlink-action';
import {
  numberlinkImportedPacks,
  numberlinkShippedPacks,
  numberlinkImportedSource as tsunagiCatalog,
} from '@libs/numberlink-shared-ts/numberlink-catalog';
import { witnessOf } from '@libs/numberlink-shared-ts/numberlink-catalog-puzzle';
import { decodeNumberlinkDefinition } from '@libs/numberlink-shared-ts/numberlink-definition';
import { solveNumberlink } from '@libs/numberlink-shared-ts/numberlink-solver';
import {
  importedLevelSolves,
  importTsunagiLevel,
  parseTsunagiLevels,
  spellsBannedWord,
  spreadEvenly,
} from '@libs/numberlink-shared-ts/tsunagi-import';
import {
  TSUNAGI_PACK_SIZE,
  TSUNAGI_SIZES,
  TSUNAGI_SOURCE,
} from '@libs/numberlink-shared-ts/tsunagi-sources';
import { present } from '@pkgs/assert-root-shared-ts/present';

const SAMPLE = `export const TSUNAGI_4: readonly (readonly [string, string])[] = [
  ["AB..B.CDEF.....A..E.C..DF", "ABBBBACDEFACDEFACDEFCCDDF"],
  ["ZY..Y.XWVU.....Z..V.X..WU", "ZYYYYZXWVUZXWVUZXWVUXXWWU"],
];`;

test('a Tsunagi file reads as its layouts and answers in file order', () => {
  expect(parseTsunagiLevels(SAMPLE)).toEqual([
    {
      layout: 'AB..B.CDEF.....A..E.C..DF',
      answer: 'ABBBBACDEFACDEFACDEFCCDDF',
    },
    {
      layout: 'ZY..Y.XWVU.....Z..V.X..WU',
      answer: 'ZYYYYZXWVUZXWVUZXWVUXXWWU',
    },
  ]);
});

test('a plain level becomes NL1 with letters in reading order and still solves', () => {
  const [first, second] = parseTsunagiLevels(SAMPLE);
  const imported = importTsunagiLevel(5, present(first, 'first'));
  expect(imported).toEqual({
    board: 'NL1:AB2B/1CDEF/5/A2E1/C2DF',
    solution: 'ABBBB/ACDEF/ACDEF/ACDEF/CCDDF',
  });
  expect(importedLevelSolves(present(imported, 'imported'))).toBe(true);

  expect(importTsunagiLevel(5, present(second, 'second'))).toEqual(imported);
});

test('levels that are not plain full-coverage boards of the size are refused', () => {
  const [level] = parseTsunagiLevels(SAMPLE);
  expect(importTsunagiLevel(4, present(level, 'level'))).toBeNull();
  expect(
    importTsunagiLevel(5, {
      ...present(level, 'level'),
      layout: present(level, 'level').layout.replace('A', '+'),
    })
  ).toBeNull();
  expect(
    importTsunagiLevel(5, {
      ...present(level, 'level'),
      answer: present(level, 'level').answer.replace('A', '.'),
    })
  ).toBeNull();

  const wrong = {
    ...present(level, 'level'),
    answer: `${present(level, 'level').answer.slice(0, 2)}A${present(level, 'level').answer.slice(3)}`,
  };
  expect(
    importedLevelSolves(
      present(importTsunagiLevel(5, wrong), 'importTsunagiLevel(5, wrong)')
    )
  ).toBe(false);
});

test('a spread keeps first and last-ish ranks and never repeats an entry', () => {
  const ranked = Array.from({ length: 100 }, (_, index) => index);
  const spread = spreadEvenly(ranked, 32);
  expect(spread).toHaveLength(32);
  expect(spread[0]).toBe(0);
  expect(new Set(spread).size).toBe(32);
  expect(spread).toEqual(spread.toSorted((a, b) => a - b));
  expect(spreadEvenly([1, 2], 5)).toEqual([1, 2]);
});

test('the imported catalog names its pinned source and every file it read', () => {
  expect(tsunagiCatalog.source).toMatchObject({
    repository: TSUNAGI_SOURCE.repository,
    commit: TSUNAGI_SOURCE.commit,
    license: 'MIT',
  });
  expect(tsunagiCatalog.source.commit).toMatch(/^[0-9a-f]{40}$/u);
  expect(
    tsunagiCatalog.source.files.map((file) => [file.path, file.sha256])
  ).toEqual(TSUNAGI_SIZES.map((file) => [file.path, file.sha256]));
  for (const file of tsunagiCatalog.source.files) {
    expect(file.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(file.kept).toBe(TSUNAGI_PACK_SIZE);
    expect(file.plain).toBeGreaterThanOrEqual(file.kept);
    expect(file.levels).toBeGreaterThanOrEqual(file.plain);
  }
});

test('imported packs are one per size, ordered by size, with stable ids', () => {
  expect(numberlinkImportedPacks.map((pack) => pack.id)).toEqual(
    TSUNAGI_SIZES.map((file) => `numberlink-tsunagi-${file.size}x${file.size}`)
  );
  expect(
    numberlinkImportedPacks.map(
      (pack) => present(pack.puzzles[0], 'pack.puzzles[0]').difficulty
    )
  ).toEqual(TSUNAGI_SIZES.map((file) => file.difficulty));
  for (const pack of numberlinkImportedPacks) {
    expect(pack.puzzles).toHaveLength(TSUNAGI_PACK_SIZE);
    expect(pack.puzzles.map((puzzle) => puzzle.id)).toEqual(
      pack.puzzles.map(
        (_, index) => `${pack.id}-${String(index + 1).padStart(2, '0')}`
      )
    );
  }
  const ids = numberlinkShippedPacks.flatMap((pack) =>
    pack.puzzles.map((puzzle) => puzzle.id)
  );
  expect(new Set(ids).size).toBe(ids.length);
});

test('every imported board is solved by its shipped answer under the game rules', () => {
  const unsolved = tsunagiCatalog.packs.flatMap((pack) =>
    pack.puzzles
      .filter((puzzle) => !importedLevelSolves(puzzle))
      .map((puzzle) => `${pack.id}-${puzzle.id}`)
  );
  expect(unsolved).toEqual([]);
});

test('small imported boards have exactly one answer, as upstream proves', () => {
  const small = tsunagiCatalog.packs
    .slice(0, 3)
    .flatMap((pack) => pack.puzzles.slice(0, 8));
  for (const puzzle of small) {
    const board = decodeNumberlinkDefinition(puzzle.board);
    if (!board.valid) throw new Error(puzzle.board);
    const result = solveNumberlink(board.value, {
      maxNodes: 200_000,
      checkUniqueness: true,
    });
    expect(result).toMatchObject({ status: 'solved', uniqueness: 'unique' });
  }
});

test('the 6x6 Tsunagi fixture proves its shipped answer unique within 2220 nodes', () => {
  const notation = 'NL1:4AB/4C1/2DB2/5D/5C/5A';
  const puzzle = present(
    tsunagiCatalog.packs
      .find((pack) => pack.id === 'numberlink-tsunagi-6x6')
      ?.puzzles.find((entry) => entry.board === notation),
    notation
  );
  const board = decodeNumberlinkDefinition(notation);
  if (!board.valid) throw new Error(notation);
  const result = solveNumberlink(board.value, {
    maxNodes: 200_000,
    checkUniqueness: true,
  });
  if (result.status !== 'solved') throw new Error(result.status);
  expect(result.uniqueness).toBe('unique');
  expect(result.nodes).toBeLessThanOrEqual(2220);
  const expected = witnessOf(notation, puzzle.solution).map(
    parseNumberlinkAction
  );
  expect(result.solution.paths).toHaveLength(expected.length);
  for (const path of expected)
    expect(result.solution.paths).toContainEqual(present(path, 'shipped path'));
});

test('a board that spells a word the repository bans is left out', () => {
  const solution = 'AAAB/CDDB/CDBB/CDDD';
  const banned = `NL1:ABC1/2BC/AD1D/E${'2E'}`;
  expect(spellsBannedWord({ board: banned, solution })).toBe(true);
  expect(spellsBannedWord({ board: 'NL1:A1AB/C1D1/2B1/C2D', solution })).toBe(
    false
  );

  expect(spellsBannedWord({ board: 'NL1:A1/e2e4', solution })).toBe(false);
});

test('no shipped imported board spells a banned word', () => {
  expect(
    tsunagiCatalog.packs.flatMap((pack) =>
      pack.puzzles.filter((puzzle) => spellsBannedWord(puzzle))
    )
  ).toEqual([]);
});
