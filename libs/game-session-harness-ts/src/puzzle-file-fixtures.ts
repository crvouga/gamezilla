/**
 * A game's puzzle file as its author writes examples of it, for a game
 * offering one (`PuzzlesCapability.source`): the shared features about
 * adding puzzles from a file (`specs/games/puzzle-*`) build every file they
 * choose, save or add from these lines, so the numbers they report (three
 * puzzles added, two broken) are the same for every game.
 */

import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';

/** Lines of the game's puzzle file, written from the game's own laws. */
export type PuzzleFileFixtures = {
  /** The file's first line, naming its columns as the game's file does. */
  readonly header: string;
  /**
   * Three good puzzles of the game for the `sequence`th file a scenario
   * uses (0, 1 or 2), one line each: well-formed and playable, each with
   * its own id and position, none shared with another sequence's.
   */
  readonly puzzles: (sequence: number) => readonly [string, string, string];
  /** The same three puzzles of `sequence`, under their own ids, each broken. */
  readonly brokenUpdates: (
    sequence: number
  ) => readonly [string, string, string];
  /** A broken puzzle the game refuses, with an id of its own for each `index`. */
  readonly broken: (index: number) => string;
  /** `line`'s puzzle under another id, distinct for each `copy`: the same position and line. */
  readonly copy: (line: string, copy: number) => string;
  /** A whole file that is not the game's puzzle file. */
  readonly notAPuzzleFile: string;
};

/** Records of a file's first upload part, beside its header. */
const FIRST_PART_RECORDS = 250;
/** The good and broken puzzles that lead a two-part file. */
const LEADING_RECORDS = 5;

function file(fixtures: PuzzleFileFixtures, lines: readonly string[]): string {
  return `${fixtures.header}\n${lines.join('\n')}\n`;
}

/**
 * The `sequence`th file a scenario adds from, in two upload parts: the
 * first adds three puzzles and finds two broken ones; the rest only
 * repeats the first puzzle under other ids, which adds nothing.
 */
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

/** The `sequence`th file's three puzzles again, each broken. */
export function brokenUpdatesFile(
  fixtures: PuzzleFileFixtures,
  sequence: number
): string {
  return file(fixtures, fixtures.brokenUpdates(sequence));
}

/** A file of `good` good puzzles and `broken` broken ones, and their lines. */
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

/** Fail fast on examples the game's own puzzle file refuses or misreads. */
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

/** The id `source` reads from `line`, or `null` when it reads no puzzle. */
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
