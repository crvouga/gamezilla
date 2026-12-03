import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';

export type PuzzleFileFixtures = {
  readonly header: string;
  readonly puzzles: (sequence: number) => readonly [string, string, string];
  readonly brokenUpdates: (
    sequence: number
  ) => readonly [string, string, string];
  readonly broken: (index: number) => string;
  readonly copy: (line: string, copy: number) => string;
  readonly notAPuzzleFile: string;
};

const FIRST_PART_RECORDS = 250;
const LEADING_RECORDS = 5;

function file(fixtures: PuzzleFileFixtures, lines: readonly string[]): string {
  return `${fixtures.header}\n${lines.join('\n')}\n`;
}

export function twoPartPuzzleFile(
  fixtures: PuzzleFileFixtures,
  sequence: number
): string {
  const puzzles = fixtures.puzzles(sequence);
  const copies = Array.from(
    { length: FIRST_PART_RECORDS - LEADING_RECORDS + 1 },
    (_, index) => fixtures.copy(puzzles[0], index)
  );
  return file(fixtures, [
    ...puzzles,
    fixtures.broken(0),
    fixtures.broken(1),
    ...copies,
  ]);
}

export function brokenUpdatesFile(
  fixtures: PuzzleFileFixtures,
  sequence: number
): string {
  return file(fixtures, fixtures.brokenUpdates(sequence));
}

export function mixedPuzzleFile(
  fixtures: PuzzleFileFixtures,
  good: number,
  broken: number
): { readonly text: string; readonly good: readonly string[] } {
  const puzzles = fixtures.puzzles(0).slice(0, good);
  if (puzzles.length !== good)
    throw new Error(`a puzzle file names at most three good puzzles`);
  return {
    text: file(fixtures, [
      ...puzzles,
      ...Array.from({ length: broken }, (_, index) => fixtures.broken(index)),
    ]),
    good: puzzles,
  };
}

export function assertPuzzleFileFixtures(
  source: PuzzleCatalogueSource,
  fixtures: PuzzleFileFixtures,
  fail: (problem: string) => void
): void {
  const columns = fixtures.header.split(',');
  if (!source.acceptsHeader(columns))
    fail(`its puzzle file's header is not the ${source.name}'s`);
  const other = fixtures.notAPuzzleFile.split('\n')[0] ?? '';
  if (source.acceptsHeader(other.split(',')))
    fail(`the file that is not a ${source.name} has its header`);
  const ids = new Set<string>();
  for (const sequence of [0, 1, 2])
    for (const line of fixtures.puzzles(sequence)) {
      const id = readId(source, columns, line);
      if (id === null) fail(`the good puzzle ${line} is broken`);
      else if (ids.has(id)) fail(`the good puzzle id ${id} is not its own`);
      else ids.add(id);
    }
}

export function readId(
  source: PuzzleCatalogueSource,
  columns: readonly string[],
  line: string
): string | null {
  const cells = line.split(',');
  const record = Object.fromEntries(
    columns.map((column, index) => [column, cells[index] ?? ''])
  );
  return source.read(record)?.record.id ?? null;
}
