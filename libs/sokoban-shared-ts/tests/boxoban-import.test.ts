import { expect, test } from 'bun:test';
import {
  boxobanNotation,
  byDifficulty,
  parseBoxobanFile,
  scanBoxobanLevels,
  sokobanSolutionWins,
  spreadEvenly,
} from '@libs/sokoban-shared-ts/boxoban-import';
import {
  BOXOBAN_PACK_SIZE,
  BOXOBAN_SETS,
  BOXOBAN_SOURCE,
} from '@libs/sokoban-shared-ts/boxoban-sources';
import {
  sokobanBoxobanSource as boxoban,
  sokobanBoxobanPacks,
  sokobanWarehousePacks,
} from '@libs/sokoban-shared-ts/sokoban-catalog';
import { validateSokobanDefinition } from '@libs/sokoban-shared-ts/sokoban-definition';
import {
  readSokobanNotation,
  writeSokobanNotation,
} from '@libs/sokoban-shared-ts/sokoban-notation';
import { solveSokobanByPushes } from '@libs/sokoban-shared-ts/sokoban-push-solver';
import { sokobanSeedPacks } from '@libs/sokoban-shared-ts/sokoban-seed-packs';
import { present } from '@pkgs/assert-root-shared-ts/present';

const FILE = `; 0
##########
######## #
#######  #
#######$ #
#######  #
######. .#
###### $.#
#####  #$#
#####. $@#
##########

; 1
##########
#   ######
# $ .#####
#   ######
#  ..#####
#  $ #####
#  $ #####
#   ######
#@  ######
##########
`;

function level(index: number) {
  const found = parseBoxobanFile(FILE)[index];
  if (found === undefined) throw new Error(`No level ${index}`);
  return found;
}

test('a Boxoban file reads as numbered ten-row levels', () => {
  const levels = parseBoxobanFile(FILE);
  expect(levels.map((entry) => entry.number)).toEqual([0, 1]);
  expect(levels.every((entry) => entry.rows.length === 10)).toBe(true);
  expect(() => parseBoxobanFile('; 0\n##########\n')).toThrow();
  expect(() => parseBoxobanFile('; 0\nnot a row\n')).toThrow();
});

test('a level becomes the one canonical SK1 spelling the game reads back', () => {
  const notation = boxobanNotation(level(0));
  expect(notation).toBe(
    'SK1:10#/8#-#/7#--#/7#$-#/7#--#/6#.-.#/6#-$.#/5#--#$#/5#.-$@#/10#'
  );
  const parsed = readSokobanNotation(present(notation, 'notation'));
  if (!parsed.valid) throw new Error('refused');
  expect(writeSokobanNotation(parsed.value)).toBe(
    present(notation, 'notation')
  );
  expect(validateSokobanDefinition(present(notation, 'notation')).valid).toBe(
    true
  );
});

test('the push solver wins a real level and the game replays its moves', () => {
  const notation = present(
    boxobanNotation(level(0)),
    'boxobanNotation(level(0))'
  );
  const board = validateSokobanDefinition(notation);
  if (!board.valid) throw new Error('refused');
  const maxExpandedPushStates = 228;
  const solved = solveSokobanByPushes(board.value, {
    // The budget also includes popping the solved state, which has no successors.
    maxExpansions: maxExpandedPushStates + 1,
  });
  if (solved.status !== 'solved') throw new Error('unsolved');
  expect(solved.pushes).toBe(18);
  expect(solved.moves).toBe(
    'udllrruulrddlluuruuruulddrddllddrruuuuluurdlddrdddlluuruuurd'
  );
  expect(sokobanSolutionWins(notation, solved.moves)).toBe(true);
  expect(sokobanSolutionWins(notation, solved.moves.slice(0, -1))).toBe(false);
  expect(sokobanSolutionWins(notation, `${solved.moves}x`)).toBe(false);
});

test('a level the search cannot finish is never claimed solved', () => {
  const board = validateSokobanDefinition(
    present(boxobanNotation(level(1)), 'boxobanNotation(level(1))')
  );
  if (!board.valid) throw new Error('refused');
  expect(solveSokobanByPushes(board.value, { maxExpansions: 1 })).toEqual({
    status: 'unsolved',
  });
  const trapped = validateSokobanDefinition('SK1:5#/#$-.#/#-@-#/5#');
  if (!trapped.valid) throw new Error('refused');
  expect(
    solveSokobanByPushes(trapped.value, { maxExpansions: 1000 }).status
  ).toBe('unsolved');
});

test('a scan keeps proven levels once and skips boards another pack holds', () => {
  const levels = parseBoxobanFile(`${FILE}\n${FILE.replace('; 0', '; 7')}`);
  const scan = { pool: 10, examine: 10, maxExpansions: 100_000 };
  const first = scanBoxobanLevels(levels, new Set(), scan);
  expect(first.solved.map((entry) => entry.number)).toEqual([0, 1]);
  const held = new Set([present(first.solved[0], 'first.solved[0]').board]);
  expect(
    scanBoxobanLevels(levels, held, scan).solved.map((entry) => entry.number)
  ).toEqual([1]);
});

test('ranking is total and spreading never repeats an entry', () => {
  const ranked = [
    { number: 3, board: 'a', solution: 'rr', pushes: 2 },
    { number: 1, board: 'b', solution: 'rr', pushes: 2 },
    { number: 2, board: 'c', solution: 'r', pushes: 2 },
    { number: 9, board: 'd', solution: 'r', pushes: 1 },
  ].toSorted(byDifficulty);
  expect(ranked.map((entry) => entry.number)).toEqual([9, 2, 1, 3]);
  const spread = spreadEvenly(
    Array.from({ length: 1000 }, (_, i) => i),
    192
  );
  expect(new Set(spread).size).toBe(192);
  expect(spread[0]).toBe(0);
  expect(spreadEvenly([1, 2], 5)).toEqual([1, 2]);
});

test('the imported catalog names its pinned source and every file it read', () => {
  expect(boxoban.source).toMatchObject({
    repository: BOXOBAN_SOURCE.repository,
    commit: BOXOBAN_SOURCE.commit,
    license: 'Apache-2.0',
  });
  expect(boxoban.source.commit).toMatch(/^[0-9a-f]{40}$/u);
  expect(boxoban.source.files.map((file) => [file.path, file.sha256])).toEqual(
    BOXOBAN_SETS.map((set) => [set.path, set.sha256])
  );
  for (const file of boxoban.source.files) {
    expect(file.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(file.proven).toBeGreaterThanOrEqual(file.kept);
    expect(file.examined).toBeGreaterThanOrEqual(file.proven);
  }
});

test('imported packs are full, ordered by difficulty and have stable ids', () => {
  const sets = BOXOBAN_SETS.flatMap((set) =>
    set.difficulties.map((difficulty, index) => ({
      id: `sokoban-boxoban-${set.key}-${index + 1}`,
      difficulty,
    }))
  );
  expect(sokobanBoxobanPacks.map((pack) => pack.id)).toEqual(
    sets.map((set) => set.id)
  );
  for (const pack of sokobanBoxobanPacks) {
    expect(pack.puzzles).toHaveLength(BOXOBAN_PACK_SIZE);
    expect(pack.puzzles.map((puzzle) => puzzle.id)).toEqual(
      pack.puzzles.map(
        (_, index) => `${pack.id}-${String(index + 1).padStart(2, '0')}`
      )
    );
  }
  expect(sokobanSeedPacks.slice(-sets.length)).toEqual([
    ...sokobanBoxobanPacks,
  ]);
});

test('every imported board is canonical, new to the catalog and won by its shipped moves', () => {
  const shipped = [...sokobanWarehousePacks, ...sokobanBoxobanPacks].flatMap(
    (pack) => pack.puzzles.map((puzzle) => puzzle.definition)
  );
  expect(new Set(shipped).size).toBe(shipped.length);
  const unplayable = sokobanBoxobanPacks.flatMap((pack) =>
    pack.puzzles
      .filter((puzzle) => {
        const parsed = readSokobanNotation(puzzle.definition);
        return (
          !parsed.valid ||
          writeSokobanNotation(parsed.value) !== puzzle.definition ||
          !sokobanSolutionWins(puzzle.definition, puzzle.witness.join(''))
        );
      })
      .map((puzzle) => puzzle.id)
  );
  expect(unplayable).toEqual([]);
});
